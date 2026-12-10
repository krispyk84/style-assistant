import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';

import { useUploadedImage } from '@/hooks/use-uploaded-image';
import { useAppSession } from '@/hooks/use-app-session';
import { cameraCaptureResult } from '@/lib/camera-capture-result';
import { recordError } from '@/lib/crashlytics';
import { loadWeatherContext } from '@/lib/weather-storage';
import { haircutService } from '@/services/haircut';
import { haircutTrendsService } from '@/services/haircut-trends';
import type { Hemisphere } from '@/types/weather';
import type {
  HaircutAngleShots,
  HaircutGuideResponse,
  HaircutOption,
  HaircutSessionResponse,
  SavedHaircutSession,
} from '@/types/api';

export type HaircutPlannerStage =
  | 'upload'
  | 'generating'
  | 'swipe'
  | 'swipe-choice'
  | 'more-loading'
  | 'narrowed'
  | 'guide-loading'
  | 'guide'
  | 'error';

const POLL_INTERVAL_MS = 3000;

export function useHaircutPlanner() {
  const router = useRouter();
  const { profile } = useAppSession();
  const {
    image, uploadedImage, isPicking, isUploading, error: uploadError,
    pickFromLibrary, removeImage, setImage, uploadImage,
  } = useUploadedImage('selfie');

  const [stage, setStage] = useState<HaircutPlannerStage>('upload');
  const [session, setSession] = useState<HaircutSessionResponse | null>(null);
  const [likedOptions, setLikedOptions] = useState<HaircutOption[]>([]);
  // The cards actively being swiped through right now. This is real state, set
  // ONCE per batch (not derived by filtering on every render) — the swipe deck
  // relies on card index staying stable for the life of a batch; a derived array
  // that shrinks as each card is swiped desyncs the deck's internal index from
  // this array, causing wrong cards to disappear and eventually an out-of-bounds
  // (undefined) card crash.
  const [currentBatch, setCurrentBatch] = useState<HaircutOption[]>([]);
  // Every option id already dealt into a batch so far (any batch, this session) —
  // used only to compute which ready options belong in the NEXT fresh batch.
  const [swipedIds, setSwipedIds] = useState<Set<string>>(new Set());
  // Bumped every time a fresh batch of cards is ready to show — used as the
  // swipe deck's `key` so it remounts cleanly instead of reusing stale internal state.
  const [batchIndex, setBatchIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<HaircutOption | null>(null);
  const [guide, setGuide] = useState<HaircutGuideResponse | null>(null);
  const [angleShots, setAngleShots] = useState<HaircutAngleShots | null>(null);
  // Distinct from angleShots === null so the guide screen can show a visible
  // "generating..." state instead of silently showing nothing while in flight,
  // and can tell "still loading" apart from "failed with no data" if the
  // request rejects outright instead of resolving to {success:false}.
  const [angleShotsError, setAngleShotsError] = useState<string | null>(null);
  const [isLoadingAngleShots, setIsLoadingAngleShots] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set once when a session is created and held constant across poll ticks — unlike
  // `session` (replaced on every poll response), this only changes on a NEW session,
  // so it's safe as an effect dependency without recreating the interval every tick.
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  const [savedSessions, setSavedSessions] = useState<SavedHaircutSession[]>([]);
  const [isLoadingSavedSessions, setIsLoadingSavedSessions] = useState(true);
  const [isSavingSession, setIsSavingSession] = useState(false);
  const [isCurrentSessionSaved, setIsCurrentSessionSaved] = useState(false);
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);
  // True when the guide stage is showing a previously-saved session opened
  // directly from the upload screen, rather than one just reached by swiping —
  // there's no swipe/favorites context to step back into, so goBack() treats
  // it as its own flow and returns to the upload screen instead of 'narrowed'.
  const [viewingSaved, setViewingSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void haircutService.listSavedSessions().then((response) => {
      if (cancelled) return;
      if (response.success && response.data) setSavedSessions(response.data.sessions);
      setIsLoadingSavedSessions(false);
    }).catch((error) => {
      if (cancelled) return;
      recordError(error instanceof Error ? error : new Error(String(error)), 'haircut_list_saved_sessions');
      setIsLoadingSavedSessions(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fires once per Haircut Planner visit — idempotent no-op if this season's
  // trend list already exists. Never blocks the UI; failures are swallowed
  // since the swipe deck falls back to the fixed curated list either way.
  useEffect(() => {
    void (async () => {
      const weatherContext = await loadWeatherContext();
      const hemisphere: Hemisphere = weatherContext?.hemisphere ?? 'northern';
      const fashionGender = profile.gender === 'woman' ? 'womenswear' : 'menswear';
      await haircutTrendsService.ensure({ fashionGender, hemisphere, region: weatherContext?.countryCode ?? undefined });
    })().catch((error) => {
      recordError(error instanceof Error ? error : new Error(String(error)), 'haircut_trends_ensure');
    });
    // profile is stable for the life of this screen; re-running this on every
    // profile object identity change would refire the ensure() network call
    // needlessly — intentional mount-only effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleOpenCamera() {
    cameraCaptureResult.setListener(async (captured) => {
      setImage(captured);
      try {
        await uploadImage(captured);
      } catch (uploadErr) {
        recordError(uploadErr instanceof Error ? uploadErr : new Error(String(uploadErr)), 'haircut_camera_upload');
      }
    });
    router.push('/camera-capture');
  }

  async function startSession() {
    if (!uploadedImage || stage === 'generating') return;
    setError(null);
    setLikedOptions([]);
    setSwipedIds(new Set());
    setCurrentBatch([]);
    setBatchIndex(0);
    setStage('generating');
    try {
      const weatherContext = await loadWeatherContext();
      const response = await haircutService.createSession({
        headshotImageUrl: uploadedImage.publicUrl,
        hemisphere: weatherContext?.hemisphere ?? undefined,
        region: weatherContext?.countryCode ?? undefined,
      });
      if (!response.success || !response.data) {
        setError(response.error?.message ?? 'Could not start the haircut planner. Please try again.');
        setStage('error');
        return;
      }
      setSession(response.data);
      setActiveSessionId(response.data.sessionId);
    } catch (error) {
      recordError(error instanceof Error ? error : new Error(String(error)), 'haircut_start_session');
      setError('Could not start the haircut planner. Please try again.');
      setStage('error');
    }
  }

  // Poll while generating (initial batch or a "see more" batch) — stop once every
  // option in the session has resolved to ready/failed. Depends on `activeSessionId`
  // (set once per session), not `session` (replaced on every tick), so the interval
  // isn't torn down and recreated on every poll response.
  useEffect(() => {
    if ((stage !== 'generating' && stage !== 'more-loading') || !activeSessionId) return;
    const sessionId = activeSessionId;

    const interval = setInterval(async () => {
      try {
        const response = await haircutService.getSession(sessionId);
        if (!response.success || !response.data) return;
        setSession(response.data);
        if (response.data.status === 'ready') {
          clearInterval(interval);

          setSwipedIds((currentSwipedIds) => {
            const freshBatch = response.data!.options.filter(
              (option) => option.status === 'ready' && !currentSwipedIds.has(option.id),
            );

            if (freshBatch.length === 0) {
              // First-ever batch fully failed — a hard dead end. A "more" batch that
              // fully failed just returns to the choice screen with existing favorites intact.
              if (currentSwipedIds.size === 0) {
                // Surface the real per-option failure reason when every option in the
                // batch recorded the same one (a content-policy block, an invalid
                // param, a timeout) -- a generic "try a different photo" message hides
                // the actual cause, which this specific photo's failure mode needs.
                const failedOptions = response.data!.options.filter((option) => option.status === 'failed');
                const distinctReasons = new Set(failedOptions.map((option) => option.errorMessage).filter(Boolean));
                const realReason = distinctReasons.size === 1 ? [...distinctReasons][0] : null;
                setError(
                  realReason
                    ? `None of the haircuts could be generated: ${realReason}`
                    : 'None of the haircuts could be generated. Please try a different photo.',
                );
                setStage('error');
              } else {
                setError('Those didn\'t come through. Try again, or review your favorites.');
                setStage('swipe-choice');
              }
            } else {
              setCurrentBatch(freshBatch);
              setBatchIndex((i) => i + 1);
              setStage('swipe');
            }

            // Unchanged here — swipedIds only grows as the user actually swipes
            // (see markSwiped), not when a batch is merely dealt.
            return currentSwipedIds;
          });
        }
      } catch (error) {
        // Logged only — a transient blip on one tick shouldn't stop polling,
        // the next tick tries again on its own.
        recordError(error instanceof Error ? error : new Error(String(error)), 'haircut_poll_session');
      }
    }, POLL_INTERVAL_MS);

    return () => clearInterval(interval);
    // setSession/setStage/setError/setBatchIndex/setSwipedIds are stable dispatchers — omitted intentionally.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, activeSessionId]);

  function markSwiped(cardIndex: number) {
    const swiped = currentBatch[cardIndex];
    if (swiped) setSwipedIds((prev) => new Set(prev).add(swiped.id));
    return swiped;
  }

  function handleSwipedRight(cardIndex: number) {
    const swiped = markSwiped(cardIndex);
    if (swiped) setLikedOptions((prev) => [...prev, swiped]);
  }

  function handleSwipedLeft(cardIndex: number) {
    markSwiped(cardIndex);
  }

  function handleSwipedAll() {
    setStage('swipe-choice');
  }

  function reviewFavorites() {
    if (likedOptions.length === 0) {
      setError('You haven\'t liked any yet. Swipe right on the ones you like, or start over with a different photo.');
      setStage('error');
      return;
    }
    setStage('narrowed');
  }

  async function requestMoreHaircuts() {
    if (!activeSessionId || stage === 'more-loading') return;
    setError(null);
    setStage('more-loading');
    try {
      const response = await haircutService.addMoreOptions(activeSessionId);
      if (!response.success || !response.data) {
        setError(response.error?.message ?? 'No more haircut styles to try for this photo.');
        setStage('swipe-choice');
        return;
      }
      setSession(response.data);
    } catch (error) {
      recordError(error instanceof Error ? error : new Error(String(error)), 'haircut_request_more');
      setError('No more haircut styles to try for this photo.');
      setStage('swipe-choice');
    }
  }

  async function selectFinal(option: HaircutOption) {
    setSelectedOption(option);
    setStage('guide-loading');
    setError(null);
    setAngleShots(null);
    setAngleShotsError(null);
    setIsCurrentSessionSaved(false);
    setViewingSaved(false);

    // Kick off the angle shots (top/side/back) alongside the text guide —
    // they take longer (3 more image generations), so don't block entering the
    // guide stage on them; they fill in progressively via the poll effect below.
    // isLoadingAngleShots is tracked separately from angleShots so the guide
    // screen can show a visible "generating..." state instead of silently
    // showing nothing while this is in flight (or if it fails outright).
    if (activeSessionId) {
      setIsLoadingAngleShots(true);
      void haircutService.generateAngleShots(activeSessionId, { optionId: option.id })
        .then((angleResponse) => {
          if (angleResponse.success && angleResponse.data) {
            setAngleShots({
              top: angleResponse.data.top,
              side: angleResponse.data.side,
              back: angleResponse.data.back,
            });
          } else {
            setAngleShotsError(angleResponse.error?.message ?? 'Could not generate the other angles.');
          }
        })
        .catch(() => {
          setAngleShotsError('Could not generate the other angles.');
        })
        .finally(() => {
          setIsLoadingAngleShots(false);
        });
    }

    try {
      const response = await haircutService.generateGuide({
        styleLabel: option.styleLabel,
        styleSummary: option.styleSummary,
      });
      if (!response.success || !response.data) {
        setError(response.error?.message ?? 'Could not generate the guide. Please try again.');
        setStage('narrowed');
        return;
      }
      setGuide(response.data);
      setStage('guide');
    } catch (error) {
      recordError(error instanceof Error ? error : new Error(String(error)), 'haircut_generate_guide');
      setError('Could not generate the guide. Please try again.');
      setStage('narrowed');
    }
  }

  // Derived scalar (not the angleShots object itself) so the effect below only
  // re-runs when a status actually flips — setAngleShots creates a new object
  // reference every poll tick even when the underlying statuses haven't
  // changed, which previously tore down and recreated this interval on every
  // single tick instead of only when there was a real reason to.
  const angleShotsStatusKey = angleShots
    ? `${angleShots.top.status}|${angleShots.side.status}|${angleShots.back.status}`
    : null;

  // Poll the angle shots (top/side/back) while any are still pending —
  // reuses the same session-status endpoint since they're just more HaircutOption
  // rows on the same session.
  useEffect(() => {
    if (stage !== 'guide' || !activeSessionId || !angleShots) return;
    const anyPending = [angleShots.top, angleShots.side, angleShots.back].some((o) => o.status === 'pending');
    if (!anyPending) return;
    const sessionId = activeSessionId;

    const interval = setInterval(async () => {
      try {
        const response = await haircutService.getSession(sessionId);
        if (!response.success || !response.data) return;
        const byId = new Map(response.data.options.map((o) => [o.id, o]));
        setAngleShots((prev) => {
          if (!prev) return prev;
          return {
            top: byId.get(prev.top.id) ?? prev.top,
            side: byId.get(prev.side.id) ?? prev.side,
            back: byId.get(prev.back.id) ?? prev.back,
          };
        });
      } catch (error) {
        recordError(error instanceof Error ? error : new Error(String(error)), 'haircut_poll_angle_shots');
      }
    }, POLL_INTERVAL_MS);

    return () => clearInterval(interval);
    // angleShotsStatusKey stands in for angleShots — see its comment above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, activeSessionId, angleShotsStatusKey]);

  // Only 'narrowed' (the liked-options list) and 'guide' have a meaningful
  // prior stage to step back to. Every other stage is either the entry point
  // or mid-flight work with nothing useful to resume — back from there exits
  // the whole flow via the navigator instead.
  function goBack() {
    if (stage === 'guide') {
      if (viewingSaved) {
        reset();
        return;
      }
      setGuide(null);
      setSelectedOption(null);
      setAngleShots(null);
      setAngleShotsError(null);
      setIsLoadingAngleShots(false);
      setStage('narrowed');
      return;
    }
    if (stage === 'narrowed') {
      setStage('swipe-choice');
      return;
    }
    router.back();
  }

  function reset() {
    removeImage();
    setActiveSessionId(null);
    setSession(null);
    setLikedOptions([]);
    setSwipedIds(new Set());
    setCurrentBatch([]);
    setBatchIndex(0);
    setSelectedOption(null);
    setGuide(null);
    setAngleShots(null);
    setAngleShotsError(null);
    setIsLoadingAngleShots(false);
    setIsCurrentSessionSaved(false);
    setViewingSaved(false);
    setError(null);
    setStage('upload');
  }

  async function saveHaircut() {
    if (!activeSessionId || !selectedOption || !guide || isSavingSession) return;
    setIsSavingSession(true);
    try {
      const response = await haircutService.saveSession(activeSessionId, { optionId: selectedOption.id, guide });
      if (!response.success) {
        setError(response.error?.message ?? 'Could not save this haircut. Please try again.');
        return;
      }
      setIsCurrentSessionSaved(true);
      setSavedSessions((prev) => [
        {
          sessionId: activeSessionId,
          styleLabel: selectedOption.styleLabel,
          savedAt: new Date().toISOString(),
          option: selectedOption,
          angleShots,
          guide,
        },
        ...prev.filter((saved) => saved.sessionId !== activeSessionId),
      ]);
    } catch (error) {
      recordError(error instanceof Error ? error : new Error(String(error)), 'haircut_save_session');
      setError('Could not save this haircut. Please try again.');
    } finally {
      setIsSavingSession(false);
    }
  }

  async function unsaveHaircut() {
    if (!activeSessionId || isSavingSession) return;
    setIsSavingSession(true);
    try {
      const response = await haircutService.unsaveSession(activeSessionId);
      if (!response.success) {
        setError(response.error?.message ?? 'Could not remove this saved haircut. Please try again.');
        return;
      }
      setIsCurrentSessionSaved(false);
      setSavedSessions((prev) => prev.filter((saved) => saved.sessionId !== activeSessionId));
    } catch (error) {
      recordError(error instanceof Error ? error : new Error(String(error)), 'haircut_unsave_session');
      setError('Could not remove this saved haircut. Please try again.');
    } finally {
      setIsSavingSession(false);
    }
  }

  async function deleteSavedSession(sessionId: string) {
    if (deletingSessionId) return;
    setDeletingSessionId(sessionId);
    try {
      const response = await haircutService.unsaveSession(sessionId);
      if (!response.success) {
        setError(response.error?.message ?? 'Could not remove this saved haircut. Please try again.');
        return;
      }
      setSavedSessions((prev) => prev.filter((saved) => saved.sessionId !== sessionId));
      if (activeSessionId === sessionId) {
        setIsCurrentSessionSaved(false);
      }
    } catch (error) {
      recordError(error instanceof Error ? error : new Error(String(error)), 'haircut_delete_saved_session');
      setError('Could not remove this saved haircut. Please try again.');
    } finally {
      setDeletingSessionId(null);
    }
  }

  function openSavedSession(saved: SavedHaircutSession) {
    setActiveSessionId(saved.sessionId);
    setSelectedOption(saved.option);
    setGuide(saved.guide);
    setAngleShots(saved.angleShots);
    setAngleShotsError(null);
    setIsLoadingAngleShots(false);
    setIsCurrentSessionSaved(true);
    setViewingSaved(true);
    setError(null);
    setStage('guide');
  }

  return {
    image, isPicking, isUploading, uploadError,
    pickFromLibrary, handleOpenCamera,
    stage, session, error,
    currentBatch, batchIndex, likedOptions,
    selectedOption, guide, angleShots, angleShotsError, isLoadingAngleShots,
    savedSessions, isLoadingSavedSessions, isSavingSession, isCurrentSessionSaved,
    deletingSessionId,
    startSession, handleSwipedRight, handleSwipedLeft, handleSwipedAll,
    reviewFavorites, requestMoreHaircuts, selectFinal, reset, goBack,
    saveHaircut, unsaveHaircut, openSavedSession, deleteSavedSession,
  };
}

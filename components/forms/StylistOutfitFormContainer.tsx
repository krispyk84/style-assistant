import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { GenerationConfirmSheet } from '@/components/generation/GenerationConfirmSheet';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { PrimaryButton } from '@/components/ui/primary-button';
import { ScreenHeader } from '@/components/ui/screen-header';
import { spacing } from '@/constants/theme';
import { evaluateClosetReadiness } from '@/lib/closet-readiness';
import {
  GENERATION_DEFAULT_LOOK_COUNT,
  buildAskStylistLabel,
  buildGenerationSummary,
  describeMissingGenerationInput,
  evaluateGenerationTriggers,
  resolveClosetSourcing,
  type ClosetSourcingState,
} from '@/lib/generation-commitment';
import { STYLISTS } from '@/lib/stylists';
import { loadWeatherContext } from '@/lib/weather-storage';
import { outfitsService } from '@/services/outfits';
import { useAnchorItemsForm } from './useAnchorItemsForm';
import { composeStylistBrief, useStylistOutfitForm } from './useStylistOutfitForm';
import { buildSubmitRouteParams } from './createLookRequest-mappers';
import { StylistOutfitFormView } from './StylistOutfitFormView';

// D02: the conversational workflow doesn't offer a look-count picker —
// a stylist always answers with the shared default (3), which the inline
// summary states ("Alessandra styles 3 looks around your starting piece.").
const STYLIST_LOOK_COUNT = GENERATION_DEFAULT_LOOK_COUNT;

type StylistOutfitFormProps = {
  /** Set only when launched to swap a trip day's outfit — pre-seeds the brief text (editable) and the closet-only default. */
  initialBrief?: string;
  initialClosetOnly?: boolean;
  /** Carried through to the results screen so it can show a "Use for [Day]" action. */
  swapDayTitle?: string;
  swapTripId?: string;
  swapSavedTripId?: string;
};

/**
 * Ask a stylist — one name everywhere (Package 03, #46): the Create sheet
 * row, this screen's title, and the primary action ("Ask Alessandra for 3
 * looks"). Owns its own AppScreen like Style a piece does, so the primary
 * action sits in the same pinned, safe-area-aware footer (#55).
 */
export function StylistOutfitForm({ initialBrief, initialClosetOnly, swapDayTitle, swapTripId, swapSavedTripId }: StylistOutfitFormProps = {}) {
  const stylistForm = useStylistOutfitForm({ initialBrief, initialClosetOnly });
  const anchorForm = useAnchorItemsForm(
    {
      anchorItems: [],
      anchorItemDescription: '',
      anchorImage: null,
      uploadedAnchorImage: null,
      photoPending: false,
      selectedTiers: ['smart-casual'],
    },
    stylistForm.collectionId,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Synchronous double-submit guard — see CreateLookRequestFormContainer.
  // `isSubmitting` state alone can't stop two taps in the same frame, and
  // `inferStylistTier` is itself an AI call that runs before navigation.
  const submitLockRef = useRef(false);

  // A successful submit navigates away without resetting isSubmitting (see
  // the comment at the bottom of handleGenerate) — but expo-router's stack
  // keeps this screen instance mounted, so navigating back from results
  // returns to that same stuck isSubmitting=true state instead of a fresh
  // form. Resetting on focus (this codebase's established pattern — see
  // useHomeData.ts, useClosetData.ts) clears it every time this screen
  // becomes active again, matching a genuinely fresh form on back-navigation
  // without reintroducing the enabled-button flash the original comment
  // was avoiding.
  useFocusEffect(
    useCallback(() => {
      submitLockRef.current = false;
      setIsSubmitting(false);
      setSubmitError(null);
    }, [])
  );

  // D01 commitment boundary (Package 02, #47). A trip-day swap reaches this
  // form from Trips — an unreviewed surface — so it keeps its pre-Package-02
  // behaviour exactly: no inline summary, no confirmation sheet, no
  // prerequisite line, and the button disabled only for a missing piece.
  const isTripSwap = Boolean(swapDayTitle);

  // Closet sourcing (D03, #52; O-12 open). Below closet readiness there is
  // no switch and closet-only is effectively off — stated in the form, not
  // silent. A trip-day swap keeps its old behaviour (switch only when
  // ready, no note, the route's value submitted as-is).
  const closetReadiness = useMemo(() => evaluateClosetReadiness(anchorForm.closetItems), [anchorForm.closetItems]);
  const sourcing: ClosetSourcingState = isTripSwap
    ? { effectiveClosetOnly: stylistForm.closetOnly, showToggle: closetReadiness.ready, note: null }
    : resolveClosetSourcing({
        requestedClosetOnly: stylistForm.closetOnly,
        closetLoaded: anchorForm.isClosetLoaded,
        closetReady: closetReadiness.ready,
        readinessShortfall: closetReadiness.missing[0] ?? null,
      });
  const effectiveClosetOnly = sourcing.effectiveClosetOnly;

  const pendingRequest = {
    lookCount: STYLIST_LOOK_COUNT,
    closetOnly: effectiveClosetOnly,
    // No Ask a stylist submission regenerates over a saved look today.
    regeneratesSavedLook: false,
  };
  const triggers = evaluateGenerationTriggers(pendingRequest);
  const stylistName = STYLISTS.find((s) => s.id === stylistForm.stylistId)?.name ?? null;
  const summary = buildGenerationSummary({
    ...pendingRequest,
    mode: 'ask-a-stylist',
    startingPieceCount: anchorForm.populatedAnchorItems.length,
    stylistName,
  });

  const hasStartingPiece = anchorForm.populatedAnchorItems.length > 0;
  // #53b: name EXACTLY what is missing — every required input (starting
  // piece, stylist, brief), nothing optional (formality, occasion).
  const missingInput = isTripSwap
    ? null
    : describeMissingGenerationInput({
        hasStartingPiece,
        hasStylist: Boolean(stylistForm.stylistId),
        hasBrief: Boolean(stylistForm.stylistBrief.trim()),
      });

  function handlePrimaryPress() {
    if (isSubmitting || submitLockRef.current || confirmOpen) return;

    let hasError = false;
    if (!hasStartingPiece) {
      anchorForm.setAnchorError('Add an image, a description, or both before continuing.');
      hasError = true;
    }
    if (!stylistForm.stylistId) {
      stylistForm.setStylistError('Choose a stylist to continue.');
      hasError = true;
    }
    if (!stylistForm.stylistBrief.trim()) {
      stylistForm.setBriefError('Tell your stylist what you need before generating.');
      hasError = true;
    }
    if (anchorForm.isAnchorOutsideWardrobe && !anchorForm.acknowledgedOutsideWardrobe) {
      hasError = true;
    }
    if (hasError) return;

    if (!isTripSwap && triggers.length > 0) {
      setConfirmOpen(true);
      return;
    }

    void handleGenerate();
  }

  async function handleGenerate() {
    if (isSubmitting || submitLockRef.current) return;
    submitLockRef.current = true;

    setSubmitError(null);
    setIsSubmitting(true);
    const brief = composeStylistBrief(stylistForm.stylistBrief, stylistForm.occasion);
    try {
      // A formality the user chose is used as-is; only "let the stylist
      // decide" asks the model to infer it from the brief (#53d) — so a
      // chosen formality also saves that inference call.
      const chosenTier = stylistForm.formality;
      const [tierResult, weatherContext] = await Promise.all([
        chosenTier
          ? Promise.resolve({ success: true as const, data: { tier: chosenTier }, error: undefined })
          : outfitsService.inferStylistTier(brief),
        loadWeatherContext(),
      ]);

      if (!tierResult.success || !tierResult.data) {
        setSubmitError(tierResult.error?.message ?? 'Could not understand the brief. Please try rephrasing it.');
        submitLockRef.current = false;
        setIsSubmitting(false);
        return;
      }

      router.push({
        pathname: '/results/[requestId]',
        params: {
          ...buildSubmitRouteParams({
            populatedAnchorItems: anchorForm.populatedAnchorItems,
            vibeKeywords: '',
            selectedTiers: [tierResult.data.tier],
            shouldAddAnchorToCloset: anchorForm.shouldAddAnchorToCloset,
            weatherContext,
            manualSeason: null,
            includeBag: false,
            includeHat: false,
            closetOnly: effectiveClosetOnly,
            // A wardrobe scope implies closet-only; it never outlives it.
            collectionId: effectiveClosetOnly ? stylistForm.collectionId : null,
            additionalDetails: brief,
            lookCount: STYLIST_LOOK_COUNT,
            stylistId: stylistForm.stylistId!,
          }),
          ...(swapDayTitle ? { swapDayTitle, swapTripId, swapSavedTripId } : {}),
        },
      });
      stylistForm.rememberCollection();
      // Not resetting isSubmitting on success — the screen navigates away;
      // resetting it here would only risk a flash of an enabled button an
      // instant before the stack transition completes.
    } catch {
      setSubmitError('Something went wrong generating your looks. Please try again.');
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  }

  const primaryLabel = buildAskStylistLabel(stylistName, STYLIST_LOOK_COUNT);
  const isDisabled = isTripSwap ? !hasStartingPiece || isSubmitting : missingInput !== null || isSubmitting;
  const footerNote = missingInput ?? (!isTripSwap && !isDisabled ? summary : null);

  return (
    <AppScreen
      scrollable
      avoidsKeyboard
      footer={
        <View style={{ gap: spacing.sm }}>
          {/* D01 inline summary when ready; the exact missing prerequisite
              when the action is disabled for lack of input (#53b). */}
          {footerNote ? (
            <AppText variant="secondaryBody" tone="muted" testID="generation-footer-note">
              {footerNote}
            </AppText>
          ) : null}
          <PrimaryButton
            disabled={isDisabled}
            loading={isSubmitting}
            label={isSubmitting ? `Asking ${stylistName ?? 'your stylist'}` : primaryLabel}
            accessibilityHint={missingInput ?? undefined}
            onPress={handlePrimaryPress}
          />
        </View>
      }>
      <View style={{ gap: spacing.xl }}>
        <ScreenHeader showBack />
        {/* Conversational framing (DNT-R5) — one title, one line. */}
        <View style={{ gap: spacing.xs }}>
          <AppText variant="pageTitle">Ask a stylist.</AppText>
          <AppText tone="muted">Pick your pieces, choose a stylist and tell them what you need.</AppText>
        </View>
        <StylistOutfitFormView
          anchorForm={anchorForm}
          stylistForm={stylistForm}
          sourcing={sourcing}
          submitError={submitError}
        />
      </View>
      {confirmOpen ? (
        <GenerationConfirmSheet
          summary={summary}
          triggers={triggers}
          confirmLabel={primaryLabel}
          onConfirm={() => void handleGenerate()}
          onClose={() => setConfirmOpen(false)}
        />
      ) : null}
    </AppScreen>
  );
}

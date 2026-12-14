import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { GenerationConfirmSheet } from '@/components/generation/GenerationConfirmSheet';
import { buildGenerationSummary, describeMissingGenerationInput, evaluateGenerationTriggers } from '@/lib/generation-commitment';
import { STYLISTS } from '@/lib/stylists';
import { loadWeatherContext } from '@/lib/weather-storage';
import { outfitsService } from '@/services/outfits';
import { useAnchorItemsForm } from './useAnchorItemsForm';
import { useStylistOutfitForm } from './useStylistOutfitForm';
import { buildSubmitRouteParams } from './createLookRequest-mappers';
import { StylistOutfitFormView } from './StylistOutfitFormView';

const STYLIST_LOOK_COUNT = 3;

type StylistOutfitFormProps = {
  /** Set only when launched to swap a trip day's outfit — pre-seeds the brief text (editable) and the closet-only default. */
  initialBrief?: string;
  initialClosetOnly?: boolean;
  /** Carried through to the results screen so it can show a "Use for [Day]" action. */
  swapDayTitle?: string;
  swapTripId?: string;
  swapSavedTripId?: string;
};

export function StylistOutfitForm({ initialBrief, initialClosetOnly, swapDayTitle, swapTripId, swapSavedTripId }: StylistOutfitFormProps = {}) {
  const anchorForm = useAnchorItemsForm({
    anchorItems: [],
    anchorItemDescription: '',
    anchorImage: null,
    uploadedAnchorImage: null,
    photoPending: false,
    selectedTiers: ['smart-casual'],
  });
  const stylistForm = useStylistOutfitForm({ initialBrief, initialClosetOnly });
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
  // prerequisite line.
  const isTripSwap = Boolean(swapDayTitle);
  const pendingRequest = {
    lookCount: STYLIST_LOOK_COUNT,
    closetOnly: stylistForm.closetOnly,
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
  const missingInput = isTripSwap ? null : describeMissingGenerationInput({ hasStartingPiece: anchorForm.populatedAnchorItems.length > 0 });

  function handlePrimaryPress() {
    if (isSubmitting || submitLockRef.current || confirmOpen) return;

    let hasError = false;
    if (!anchorForm.populatedAnchorItems.length) {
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
    try {
      const [tierResult, weatherContext] = await Promise.all([
        outfitsService.inferStylistTier(stylistForm.stylistBrief.trim()),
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
            closetOnly: stylistForm.closetOnly,
            additionalDetails: stylistForm.stylistBrief.trim(),
            lookCount: STYLIST_LOOK_COUNT,
            stylistId: stylistForm.stylistId!,
          }),
          ...(swapDayTitle ? { swapDayTitle, swapTripId, swapSavedTripId } : {}),
        },
      });
      // Not resetting isSubmitting on success — the screen navigates away;
      // resetting it here would only risk a flash of an enabled button an
      // instant before the stack transition completes.
    } catch {
      setSubmitError('Something went wrong generating your looks. Please try again.');
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  }

  const primaryLabel = `Generate ${stylistName ? `${stylistName}'s ` : ''}Looks`;

  return (
    <>
      <StylistOutfitFormView
        anchorForm={anchorForm}
        stylistForm={stylistForm}
        isSubmitting={isSubmitting}
        submitError={submitError}
        summary={isTripSwap ? null : summary}
        missingInput={missingInput}
        onGenerate={handlePrimaryPress}
      />
      {confirmOpen ? (
        <GenerationConfirmSheet
          summary={summary}
          triggers={triggers}
          confirmLabel={primaryLabel}
          onConfirm={() => void handleGenerate()}
          onClose={() => setConfirmOpen(false)}
        />
      ) : null}
    </>
  );
}

import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { HelpMePickModal } from '@/components/closet/HelpMePickModal';
import { useHelpMePick } from '@/components/closet/useHelpMePick';
import { GenerationConfirmSheet } from '@/components/generation/GenerationConfirmSheet';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { PrimaryButton } from '@/components/ui/primary-button';
import { ScreenHeader } from '@/components/ui/screen-header';
import { spacing } from '@/constants/theme';
import { evaluateClosetReadiness } from '@/lib/closet-readiness';
import {
  buildGenerationSummary,
  describeMissingGenerationInput,
  evaluateGenerationTriggers,
  resolveClosetSourcing,
  type ClosetSourcingState,
} from '@/lib/generation-commitment';
import { loadWeatherContext } from '@/lib/weather-storage';
import type { CreateLookInput, LookTierSlug } from '@/types/look-request';
import { buildSubmitRouteParams } from './createLookRequest-mappers';
import { CreateLookRequestFormView } from './CreateLookRequestFormView';
import { useCreateLookRequestForm } from './useCreateLookRequestForm';
import { useStartingPieces } from './useStartingPieces';

type CreateLookRequestFormProps = {
  initialValue?: CreateLookInput;
  /** Set only when launched to swap a trip day's outfit — locks the tier picker and forces exactly 3 looks (see CreateLookRequestFormView). */
  lockedTier?: LookTierSlug;
  /** Set only when launched to swap a trip day's outfit — carried through to the results screen so it can show a "Use for [Day]" action instead of (or alongside) Save/Add to Week. */
  swapDayTitle?: string;
  swapTripId?: string;
  swapSavedTripId?: string;
  /** True only for a genuinely fresh brief with no route-driven overrides (not a swap, not a "build around this closet piece" deep link) — gates whether the remembered formality/closet-only choice from last time is applied. */
  rememberDefaults?: boolean;
};

const DEFAULT_INITIAL_VALUE: CreateLookInput = {
  anchorItems: [],
  anchorItemDescription: '',
  anchorImage: null,
  uploadedAnchorImage: null,
  photoPending: false,
  selectedTiers: ['smart-casual'],
  // D03: Style a piece starts closet-only (see useCreateLookRequestForm).
  closetOnly: true,
};

export function CreateLookRequestForm({
  initialValue = DEFAULT_INITIAL_VALUE,
  lockedTier,
  swapDayTitle,
  swapTripId,
  swapSavedTripId,
  rememberDefaults = false,
}: CreateLookRequestFormProps) {
  const lookForm = useCreateLookRequestForm(initialValue, { initialLookCount: lockedTier ? 3 : undefined, rememberDefaults });
  const startingPieces = useStartingPieces(initialValue.anchorItems, lookForm.collectionId);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Synchronous double-submit guard (DESIGN.md: "an in-flight guard (a ref,
  // visible synchronously before the first await)"). `isSubmitting` state
  // alone can't stop two taps landing in the same frame — both closures
  // still read the stale `false`. The service's `dedupeInFlight` can't
  // either: each submit mints a fresh requestId, so two submits would be
  // two distinct paid requests. Cleared on focus with isSubmitting.
  const submitLockRef = useRef(false);
  // A successful submit navigates away without resetting isSubmitting (see
  // the comment at the bottom of handleContinue) — but expo-router's stack
  // keeps this screen instance mounted, so navigating back from results
  // returns to that same stuck isSubmitting=true state instead of a fresh
  // form ("Creating 2 looks", disabled). Resetting on focus (this codebase's
  // established pattern — see StylistOutfitFormContainer.tsx, useHomeData.ts,
  // useClosetData.ts) clears it every time this screen becomes active again,
  // matching a genuinely fresh form on back-navigation without reintroducing
  // the enabled-button flash the original comment was avoiding. Only the
  // transient submit flag is reset — the brief itself (starting pieces,
  // tiers, look count, preferences) is deliberately left untouched.
  useFocusEffect(
    useCallback(() => {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }, [])
  );
  // Help Me Pick moved here from Closet in WP3: a stylist chooses a starting
  // piece from the closet, inside Style a piece. `stayOnCurrentScreen`
  // keeps the result on this form — no second navigation, no double
  // anchor-count recording (handleClosetItemSelected records it).
  const helpMePick = useHelpMePick();

  function handleHelpMePickUseItem(params: { closetItemId: string; closetItemTitle: string; closetItemImageUrl: string; closetItemFitStatus?: string }) {
    const closetItem = startingPieces.closetItems.find((item) => item.id === params.closetItemId);
    if (closetItem) {
      startingPieces.handleClosetItemSelected(closetItem);
      return;
    }
    // The picked piece isn't in the form's loaded closet list (e.g. it was
    // added after the form mounted) — fall back to the route-param path,
    // which buildAnchorItemsFromClosetParams already handles.
    router.push({
      pathname: '/create-look',
      params: {
        closetItemId: params.closetItemId,
        closetItemTitle: params.closetItemTitle,
        closetItemImageUrl: params.closetItemImageUrl,
        closetItemFitStatus: params.closetItemFitStatus ?? '',
      },
    });
  }

  // D01 commitment boundary (Package 02, #47). A trip-day swap reaches this
  // form from Trips — an unreviewed surface — so it keeps its pre-Package-02
  // behaviour exactly: no inline summary, no confirmation sheet, no
  // prerequisite line.
  const isTripSwap = Boolean(swapDayTitle);

  // Closet sourcing (D03, #52). Below the readiness threshold the switch
  // isn't offered and closet-only is effectively OFF — the request is sent
  // that way and the form states it (ClosetSourcingSection), instead of
  // D01's T2 confirmation firing for a setting the user never saw. A
  // trip-day swap keeps its pre-Package-03 behaviour exactly: the switch
  // appears only when the closet is ready, no note, and the route's value
  // is submitted as-is.
  const closetReadiness = useMemo(() => evaluateClosetReadiness(startingPieces.closetItems), [startingPieces.closetItems]);
  const sourcing: ClosetSourcingState = isTripSwap
    ? { effectiveClosetOnly: lookForm.closetOnly, showToggle: closetReadiness.ready, note: null }
    : resolveClosetSourcing({
        requestedClosetOnly: lookForm.closetOnly,
        closetLoaded: startingPieces.isClosetLoaded,
        closetReady: closetReadiness.ready,
        readinessShortfall: closetReadiness.missing[0] ?? null,
      });
  const effectiveClosetOnly = sourcing.effectiveClosetOnly;

  const pendingRequest = {
    lookCount: lookForm.totalLookCount,
    closetOnly: effectiveClosetOnly,
    // No Style a piece submission regenerates over a saved look today.
    regeneratesSavedLook: false,
  };
  const triggers = evaluateGenerationTriggers(pendingRequest);
  const summary = buildGenerationSummary({
    ...pendingRequest,
    mode: 'style-a-piece',
    startingPieceCount: startingPieces.items.length,
  });

  function handlePrimaryPress() {
    if (isSubmitting || submitLockRef.current || confirmOpen) return;

    if (!startingPieces.items.length) {
      startingPieces.setAnchorError('Add a photo, a description, or both before continuing.');
      return;
    }

    if (!lookForm.selectedTiers.length) {
      lookForm.setTierError('Select at least one formality.');
      return;
    }

    if (!isTripSwap && triggers.length > 0) {
      setConfirmOpen(true);
      return;
    }

    void handleContinue();
  }

  async function handleContinue() {
    if (isSubmitting || submitLockRef.current) return;
    submitLockRef.current = true;

    setIsSubmitting(true);

    const weatherContext = await loadWeatherContext();

    // Was previously a two-step flow (push to /review-request, which minted
    // its own fresh requestId and re-derived these same params just to show
    // a read-only summary before pushing again to /results/[requestId]).
    // That confirm screen added a step without adding a decision — every
    // value on it was already fixed by this form — so it's skipped now;
    // buildSubmitRouteParams already returns everything /results/[requestId]
    // needs, including the requestId itself.
    router.push({
      pathname: '/results/[requestId]',
      params: {
        ...buildSubmitRouteParams({
          populatedAnchorItems: startingPieces.items,
          vibeKeywords: lookForm.vibeKeywords,
          selectedTiers: lookForm.selectedTiers,
          shouldAddAnchorToCloset: startingPieces.shouldAddAnchorToCloset,
          weatherContext,
          manualSeason: lookForm.selectedSeason,
          includeBag: lookForm.includeBag,
          includeHat: lookForm.includeHat,
          closetOnly: effectiveClosetOnly,
          // A wardrobe scope implies closet-only; it never outlives it.
          collectionId: effectiveClosetOnly ? lookForm.collectionId : null,
          additionalDetails: lookForm.additionalDetails,
          lookCount: lookForm.lookCount,
        }),
        ...(swapDayTitle ? { swapDayTitle, swapTripId, swapSavedTripId } : {}),
      },
    });
    // Not resetting isSubmitting on success — the screen navigates away;
    // resetting it here would only risk a flash of an enabled button an
    // instant before the stack transition completes. The useFocusEffect
    // above clears it when this screen regains focus instead.
  }

  const hasAnyInput = startingPieces.items.length > 0;
  const needsConflictAck = startingPieces.isAnchorOutsideWardrobe && !startingPieces.acknowledgedOutsideWardrobe;
  const isDisabled =
    !hasAnyInput || startingPieces.isUploading || lookForm.selectedTiers.length === 0 || isSubmitting || needsConflictAck;
  const missingInput = isTripSwap
    ? null
    : describeMissingGenerationInput({ hasStartingPiece: hasAnyInput, hasFormality: lookForm.selectedTiers.length > 0 });
  const footerNote = missingInput ?? (!isTripSwap && !isDisabled ? summary : null);
  const primaryLabel = startingPieces.isUploading
    ? 'Uploading photo'
    : isSubmitting
      ? lookForm.totalLookCount === 1
        ? 'Creating look'
        : `Creating ${lookForm.totalLookCount} looks`
      : lookForm.totalLookCount === 1
        ? 'Create look'
        : `Create ${lookForm.totalLookCount} looks`;

  return (
    <AppScreen
      scrollable
      avoidsKeyboard
      footer={
        <View style={{ gap: spacing.sm }}>
          {/* D01 inline summary when the request is ready; the missing
              prerequisite when the action is disabled for lack of input. */}
          {footerNote ? (
            <AppText variant="secondaryBody" tone="muted" testID="generation-footer-note">
              {footerNote}
            </AppText>
          ) : null}
          <PrimaryButton
            disabled={isDisabled}
            loading={isSubmitting}
            label={primaryLabel}
            accessibilityHint={missingInput ?? undefined}
            onPress={handlePrimaryPress}
          />
        </View>
      }>
      <View style={{ gap: spacing.xl }}>
        <ScreenHeader showBack />
        <AppText variant="pageTitle">Style a piece.</AppText>
        <CreateLookRequestFormView
          startingPieces={startingPieces}
          lookForm={lookForm}
          lockedTier={lockedTier}
          sourcing={sourcing}
          onHelpMePick={closetReadiness.ready ? helpMePick.open : undefined}
        />
      </View>
      <HelpMePickModal hook={helpMePick} onUseItem={handleHelpMePickUseItem} stayOnCurrentScreen />
      {confirmOpen ? (
        <GenerationConfirmSheet
          summary={summary}
          triggers={triggers}
          confirmLabel={primaryLabel}
          onConfirm={() => void handleContinue()}
          onClose={() => setConfirmOpen(false)}
        />
      ) : null}
    </AppScreen>
  );
}

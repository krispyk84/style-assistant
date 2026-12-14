import { useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { router } from 'expo-router';

import { useToast } from '@/components/ui/toast-provider';
import { hapticDelete } from '@/lib/haptics';
import {
  buildRemoveFavouriteConfirmation,
  resolveLookDetailActions,
  type LookDetailContext,
} from '@/lib/look-detail-actions';
import { buildSavedOutfitId, deleteSavedOutfit, loadSavedOutfits } from '@/lib/saved-outfits-storage';
import { performSaveOutfit } from '@/app/results/result-actions';
import type { CreateLookInput, LookRecommendation, LookTierSlug } from '@/types/look-request';

// ── Hook ───────────────────────────────────────────────────────────────────────
//
// Project Swiss Package 07 (D04, #60) — the state-appropriate actions on a
// look opened from a Looks collection. `context` is null for every other
// origin (Week, Home), and then this hook exposes nothing: no Save, no
// overflow, no storage reads.
//
// - History: "Save to favourites" through the same performSaveOutfit the
//   Results screens use (generation 0 → id `${requestId}:${tier}`, the same
//   id as the History card itself), with the saved state read on mount so
//   a look that is already a favourite reads "Saved to favourites".
// - Favourite: "Remove from favourites" behind a native confirmation, then
//   back to the gallery — Looks refreshes favourites on that return and
//   keeps its tab and scroll position (LooksScreen's returning-from-detail
//   path). The delete targets the favourite's own saved id from the route,
//   never one recomputed from requestId + tier (a regenerated tier is saved
//   as `:gN`), so it is always exactly the look that was tapped.

type Params = {
  context: LookDetailContext | null;
  requestId: string | undefined;
  tier: LookTierSlug | undefined;
  input: CreateLookInput | null;
  recommendation: LookRecommendation | null;
  /** The editorial title shown on the screen — used in the confirmation copy. */
  lookTitle: string;
};

export function useTierDetailLookActions({ context, requestId, tier, input, recommendation, lookTitle }: Params) {
  const { showToast } = useToast();
  const model = useMemo(() => resolveLookDetailActions(context), [context]);
  const historySavedId = context?.source === 'history' && requestId && tier ? buildSavedOutfitId(requestId, tier) : null;

  const [isSaved, setIsSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);

  useEffect(() => {
    if (!historySavedId) return;
    let isMounted = true;
    void loadSavedOutfits()
      .then((saved) => {
        if (isMounted) setIsSaved(saved.some((item) => item.id === historySavedId));
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [historySavedId]);

  async function handleSave() {
    if (!model.showSave || !requestId || !tier || !input || !recommendation || isSaved || isSaving) return;
    await performSaveOutfit({
      requestId,
      tier,
      tierGeneration: 0,
      input,
      recommendation,
      savedOutfitIds: [],
      setSaving: setIsSaving,
      onSaved: () => setIsSaved(true),
      showToast,
      savedMessage: 'Saved to favourites.',
    });
  }

  function confirmRemoveFavourite() {
    if (context?.source !== 'favourite' || isRemoving) return;
    const savedOutfitId = context.savedOutfitId;
    const copy = buildRemoveFavouriteConfirmation(lookTitle);
    Alert.alert(copy.title, copy.message, [
      { text: copy.cancelLabel, style: 'cancel' },
      {
        text: copy.confirmLabel,
        style: 'destructive',
        onPress: () => {
          setIsRemoving(true);
          void deleteSavedOutfit(savedOutfitId)
            .then(() => {
              hapticDelete();
              showToast('Removed from favourites.');
              router.back();
            })
            .catch(() => {
              setIsRemoving(false);
              showToast('Could not remove this look.', 'error');
            });
        },
      },
    ]);
  }

  function runOverflowAction(key: (typeof model.overflow)[number]['key']) {
    if (key === 'remove-favourite') confirmRemoveFavourite();
  }

  return {
    showSave: model.showSave,
    overflow: model.overflow,
    isSaved,
    isSaving,
    handleSave,
    runOverflowAction,
  };
}

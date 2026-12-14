import { useEffect, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

import type { GenerateOutfitsResponse } from '@/types/api';
import { type LookTierSlug } from '@/types/look-request';
import { loadSavedOutfits } from '@/lib/saved-outfits-storage';
import { loadRecommendationFeedback } from '@/lib/recommendation-feedback-storage';
import { useToast } from '@/components/ui/toast-provider';
import { performSaveOutfit, performAssignToWeek, performOutfitFeedback, SAVED_TO_FAVOURITES_MESSAGE } from './result-actions';

type UseResultsActionsParams = {
  response: GenerateOutfitsResponse | null;
  setResponse: Dispatch<SetStateAction<GenerateOutfitsResponse | null>>;
  tierGenerations: Partial<Record<LookTierSlug, number>>;
  setErrorMessage: Dispatch<SetStateAction<string | null>>;
};

export function useResultsActions({
  response,
  setResponse,
  tierGenerations,
  setErrorMessage,
}: UseResultsActionsParams) {
  const [savedOutfitIds, setSavedOutfitIds] = useState<string[]>([]);
  const [savingTier, setSavingTier] = useState<LookTierSlug | null>(null);
  const [weekPickerTier, setWeekPickerTier] = useState<LookTierSlug | null>(null);
  const [secondOpinionTier, setSecondOpinionTier] = useState<LookTierSlug | null>(null);
  const [outfitFeedbackMap, setOutfitFeedbackMap] = useState<Partial<Record<LookTierSlug, 'love' | 'hate'>>>({});
  const { showToast } = useToast();

  useEffect(() => {
    let isMounted = true;
    // Reset immediately so stale state from a previous requestId is never visible.
    setOutfitFeedbackMap({});
    setSavedOutfitIds([]);

    async function loadSavedState() {
      const [savedOutfits, allFeedback] = await Promise.all([
        loadSavedOutfits(),
        loadRecommendationFeedback(),
      ]);
      if (!isMounted) return;
      setSavedOutfitIds(savedOutfits.map((item) => item.id));
      if (response?.requestId) {
        const map: Partial<Record<LookTierSlug, 'love' | 'hate'>> = {};
        for (const f of allFeedback) {
          if (f.requestId === response.requestId && (f.thumb === 'love' || f.thumb === 'hate')) {
            map[f.tier as LookTierSlug] = f.thumb;
          }
        }
        setOutfitFeedbackMap(map);
      }
    }

    void loadSavedState();

    return () => {
      isMounted = false;
    };
  }, [response?.requestId]);

  async function handleSave(tier: LookTierSlug) {
    if (!response) return;
    const recommendation = response.recommendations.find((item) => item.tier === tier);
    if (!recommendation) return;
    await performSaveOutfit({
      requestId: response.requestId,
      tier,
      tierGeneration: tierGenerations[tier] ?? 0,
      input: response.input,
      recommendation,
      savedOutfitIds,
      setSaving: (isSaving) => setSavingTier(isSaving ? tier : null),
      onSaved: (savedOutfitId) => setSavedOutfitIds((current) => [...current, savedOutfitId]),
      showToast,
      savedMessage: SAVED_TO_FAVOURITES_MESSAGE,
    });
  }

  async function handleAssignToWeek(dayKey: string, dayLabel: string) {
    if (!response || !weekPickerTier) return;
    const recommendation = response.recommendations.find((item) => item.tier === weekPickerTier);
    if (!recommendation) return;
    await performAssignToWeek({
      dayKey,
      dayLabel,
      requestId: response.requestId,
      tier: weekPickerTier,
      input: response.input,
      recommendation,
      showToast,
    });
    setWeekPickerTier(null);
  }

  async function handleOutfitFeedback(tier: LookTierSlug, thumb: 'love' | 'hate') {
    if (!response) return;
    const recommendation = response.recommendations.find((r) => r.tier === tier);
    if (!recommendation) return;
    await performOutfitFeedback({
      key: tier,
      requestId: response.requestId,
      tier,
      recommendationTitle: recommendation.title,
      thumb,
      currentFeedback: outfitFeedbackMap[tier],
      setFeedbackMap: setOutfitFeedbackMap,
      showToast,
    });
  }

  return {
    savedOutfitIds,
    savingTier,
    weekPickerTier,
    setWeekPickerTier,
    secondOpinionTier,
    setSecondOpinionTier,
    outfitFeedbackMap,
    handleSave,
    handleAssignToWeek,
    handleOutfitFeedback,
  };
}

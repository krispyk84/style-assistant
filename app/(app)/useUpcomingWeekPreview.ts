import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { loadClosetWeekPlan } from '@/lib/closet-outfit-storage';
import { getLocalDayKey, loadWeekPlan } from '@/lib/week-plan-storage';
import type { LookTierSlug } from '@/types/look-request';

export type UpcomingWeekPreviewDay = {
  dayKey: string;
  title: string;
  tierLabel: LookTierSlug;
  sketchImageUrl: string | null;
};

const MAX_PREVIEW_DAYS = 2;

// A light read-only preview for Home -- deliberately NOT useWeekPlan (which
// also fetches a 7-day forecast and refreshes every outfit's recommendation
// over the network on every focus). Home only needs to know what's planned
// for the next couple of days, from local storage alone; the full, live-
// refreshed detail is one tap away on the Week tab itself.
export function useUpcomingWeekPreview() {
  const [days, setDays] = useState<UpcomingWeekPreviewDay[]>([]);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      const todayKey = getLocalDayKey(new Date());

      void Promise.all([loadWeekPlan(), loadClosetWeekPlan()]).then(([items, closetItems]) => {
        if (!isMounted) return;
        const combined: UpcomingWeekPreviewDay[] = [
          ...items.map((item) => ({
            dayKey: item.dayKey,
            title: item.recommendation.title,
            tierLabel: item.recommendation.tier,
            sketchImageUrl: item.recommendation.sketchImageUrl ?? null,
          })),
          ...closetItems.map((item) => ({
            dayKey: item.dayKey,
            title: item.outfit.title,
            tierLabel: item.formality,
            sketchImageUrl: item.outfit.sketchImageUrl ?? null,
          })),
        ]
          .filter((day) => day.dayKey > todayKey)
          .sort((a, b) => a.dayKey.localeCompare(b.dayKey))
          .slice(0, MAX_PREVIEW_DAYS);
        setDays(combined);
      });

      return () => {
        isMounted = false;
      };
    }, []),
  );

  return days;
}

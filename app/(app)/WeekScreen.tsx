import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { ClosetWeekDayCard } from '@/components/cards/ClosetWeekDayCard';
import { WeekDayCard } from '@/components/cards/WeekDayCard';
import { AppIcon } from '@/components/ui/app-icon';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadingState } from '@/components/ui/loading-state';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { WeekPickerModal } from '@/components/week/week-picker-modal';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useAppSession } from '@/hooks/use-app-session';
import { buildSavedOutfitId } from '@/lib/saved-outfits-storage';
import { formatWeekRange, getNextSevenDays } from '@/lib/week-days';
import type { WeekPlannedOutfit } from '@/types/style';
import { useWeekPlan } from './useWeekPlan';
import { useWeekPlanActions } from './useWeekPlanActions';

// ── Screen ─────────────────────────────────────────────────────────────────────

export function WeekScreen() {
  const { theme } = useTheme();
  const { profile } = useAppSession();
  const {
    items, setItems, savedOutfitIds, setSavedOutfitIds, forecastByDay, isLoadingWeek,
    closetItems, setClosetItems, closetSavedOutfitIds, setClosetSavedOutfitIds,
  } = useWeekPlan();
  const { savingId, handleSave, handleRemove, handleMoveToDay, handleSaveClosetOutfit, handleRemoveClosetDay } = useWeekPlanActions({
    savedOutfitIds, setItems, setSavedOutfitIds,
    closetSavedOutfitIds, setClosetItems, setClosetSavedOutfitIds,
  });

  // Display-only navigation — which 7-day window is currently shown. The
  // underlying plan data is loaded once for every dayKey regardless (see
  // useWeekPlan's hydrate), so switching weeks here only changes which of
  // it is currently rendered — no refetch, no layout flash.
  const [weekOffset, setWeekOffset] = useState(0);
  const days = useMemo(() => getNextSevenDays(weekOffset), [weekOffset]);
  const weekRange = useMemo(() => formatWeekRange(days), [days]);

  const [moveCandidate, setMoveCandidate] = useState<WeekPlannedOutfit | null>(null);

  return (
    <AppScreen scrollable avoidsKeyboard={false}>
      <View style={{ gap: spacing.lg }}>
        <View style={{ gap: spacing.xs }}>
          <AppText variant="pageTitle" style={{ marginTop: spacing.sm }}>Your week.</AppText>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <AppText variant="secondaryBody" tone="muted">{weekRange}</AppText>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              {weekOffset !== 0 ? (
                <PressableScale
                  scaleOnPress={false}
                  accessibilityRole="button"
                  accessibilityLabel="Return to the current week"
                  onPress={() => setWeekOffset(0)}
                  hitSlop={8}
                  style={{ paddingHorizontal: spacing.xs, paddingVertical: 4 }}>
                  <AppText variant="label" style={{ color: theme.colors.accent }}>Today</AppText>
                </PressableScale>
              ) : null}
              <PressableScale
                scaleOnPress={false}
                accessibilityRole="button"
                accessibilityLabel="Previous week"
                onPress={() => setWeekOffset((v) => v - 1)}
                hitSlop={8}
                style={{ alignItems: 'center', height: 28, justifyContent: 'center', width: 28 }}>
                <AppIcon color={theme.colors.text} name="chevron-left" size={18} />
              </PressableScale>
              <PressableScale
                scaleOnPress={false}
                accessibilityRole="button"
                accessibilityLabel="Next week"
                onPress={() => setWeekOffset((v) => v + 1)}
                hitSlop={8}
                style={{ alignItems: 'center', height: 28, justifyContent: 'center', width: 28 }}>
                <AppIcon color={theme.colors.text} name="chevron-right" size={18} />
              </PressableScale>
            </View>
          </View>
        </View>

        {isLoadingWeek ? <LoadingState label="Planning your week." /> : null}

        <View>
        {!isLoadingWeek
          ? days.map((day) => {
              const assignment = items.find((item) => item.dayKey === day.dayKey);
              const closetAssignment = !assignment ? closetItems.find((item) => item.dayKey === day.dayKey) : undefined;

              if (closetAssignment) {
                return (
                  <ClosetWeekDayCard
                    key={day.dayKey}
                    day={day}
                    assignment={closetAssignment}
                    forecast={forecastByDay[day.dayKey]}
                    temperatureUnit={profile.temperatureUnit}
                    isSaved={closetSavedOutfitIds.includes(closetAssignment.outfit.id)}
                    isSaving={savingId === closetAssignment.outfit.id}
                    onSave={() => void handleSaveClosetOutfit(closetAssignment)}
                    onRemove={() => handleRemoveClosetDay(closetAssignment)}
                  />
                );
              }

              const savedId = assignment
                ? buildSavedOutfitId(assignment.requestId, assignment.recommendation.tier)
                : null;
              return (
                <WeekDayCard
                  key={day.dayKey}
                  day={day}
                  assignment={assignment}
                  forecast={forecastByDay[day.dayKey]}
                  temperatureUnit={profile.temperatureUnit}
                  isSaved={savedId ? savedOutfitIds.includes(savedId) : false}
                  isSaving={savedId !== null && savingId === savedId}
                  onSave={() => assignment && void handleSave(assignment)}
                  onRemove={() => assignment && handleRemove(assignment)}
                  onMove={() => assignment && setMoveCandidate(assignment)}
                />
              );
            })
          : null}
        </View>

        {!isLoadingWeek && !items.length && !closetItems.length ? (
          <EmptyState
            title="No week planned yet"
            message="Add outfits from the result page to assign them to today and the next 7 days."
            actionLabel="Create a look"
            actionHref="/create-look"
          />
        ) : null}

        {!isLoadingWeek && (items.length > 0 || closetItems.length > 0) ? (
          <PrimaryButton
            label="Plan my week"
            href={{ pathname: '/create-look', params: { fresh: String(Date.now()) } }}
          />
        ) : null}
      </View>

      <WeekPickerModal
        visible={Boolean(moveCandidate)}
        onClose={() => setMoveCandidate(null)}
        onSelectDay={(dayKey, dayLabel) => {
          if (moveCandidate) void handleMoveToDay(moveCandidate, dayKey, dayLabel);
          setMoveCandidate(null);
        }}
      />
    </AppScreen>
  );
}

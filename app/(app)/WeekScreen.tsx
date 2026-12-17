import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { ClosetWeekDayCard } from '@/components/cards/ClosetWeekDayCard';
import { WeekDayCard } from '@/components/cards/WeekDayCard';
import { WearConfirmationChecklist } from '@/components/cards/wear-confirmation-checklist';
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
import { formatWeekRange, getNextSevenDays, getLocalDayKey } from '@/lib/week-days';
import type { WeekPlannedOutfit } from '@/types/style';
import { useWeekPlan } from './useWeekPlan';
import { useWeekPlanActions } from './useWeekPlanActions';
import { useWeekWearConfirmation } from './useWeekWearConfirmation';

// ── Screen ─────────────────────────────────────────────────────────────────────

export function WeekScreen() {
  const { theme } = useTheme();
  const { profile } = useAppSession();
  const {
    items, setItems, savedOutfitIds, setSavedOutfitIds, forecastByDay, isLoadingWeek,
    closetItems, setClosetItems, closetSavedOutfitIds, setClosetSavedOutfitIds,
    availabilityConflicts, confirmedDayKeys, declinedDayKeys, refreshConfirmedDates,
  } = useWeekPlan();
  const { savingId, handleSave, handleRemove, handleMoveToDay, handleSaveClosetOutfit, handleRemoveClosetDay } = useWeekPlanActions({
    savedOutfitIds, setItems, setSavedOutfitIds,
    closetSavedOutfitIds, setClosetItems, setClosetSavedOutfitIds,
  });
  const {
    checklistTarget, confirmingDayKey,
    buildAiDayPieces, buildClosetDayPieces,
    confirmAiDayUnchanged, confirmClosetDayUnchanged, declineDay,
    openAiDayChecklist, openClosetDayChecklist,
    reopenConfirmedAiDay, reopenConfirmedClosetDay,
    submitChecklist, isDayFastPathEligible, closetPool,
    setChecklistTarget,
  } = useWeekWearConfirmation(refreshConfirmedDates);
  const todayKey = getLocalDayKey(new Date());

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

              // Project Rotation Package 5, Workstream A — "awaiting
              // confirmation" is any planned day on or before today with
              // no wear_event logged yet (ROTATION_INTERACTION_SPEC.md §1+2's
              // proposed cutoff rule — no time-of-day heuristic).
              const isAwaitingConfirmation = day.dayKey <= todayKey;
              const wearResolution = confirmedDayKeys.has(day.dayKey) ? 'confirmed' : declinedDayKeys.has(day.dayKey) ? 'declined' : 'unresolved';

              if (closetAssignment) {
                const wearConfirmation = isAwaitingConfirmation
                  ? {
                      fastPathEligible: isDayFastPathEligible(buildClosetDayPieces(closetAssignment)),
                      isConfirming: confirmingDayKey === day.dayKey,
                      onConfirmUnchanged: () => void confirmClosetDayUnchanged(closetAssignment),
                      onOpenChecklist: () => openClosetDayChecklist(closetAssignment),
                      onDecline: () => void declineDay(closetAssignment.dayKey, closetAssignment.outfit.id),
                      onReopenChecklist: () => void reopenConfirmedClosetDay(closetAssignment),
                    }
                  : undefined;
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
                    wearConfirmation={wearConfirmation}
                    wearResolution={wearResolution}
                  />
                );
              }

              const savedId = assignment
                ? buildSavedOutfitId(assignment.requestId, assignment.recommendation.tier)
                : null;
              const wearConfirmation = assignment && isAwaitingConfirmation
                ? {
                    fastPathEligible: isDayFastPathEligible(buildAiDayPieces(assignment)),
                    isConfirming: confirmingDayKey === day.dayKey,
                    onConfirmUnchanged: () => void confirmAiDayUnchanged(assignment),
                    onOpenChecklist: () => openAiDayChecklist(assignment),
                    onDecline: () => void declineDay(assignment.dayKey, assignment.requestId),
                    onReopenChecklist: () => void reopenConfirmedAiDay(assignment),
                  }
                : undefined;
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
                  wearConfirmation={wearConfirmation}
                  wearResolution={wearResolution}
                />
              );
            })
          : null}
        </View>

        {/* Project Rotation Package 5, Workstream F — a restrained, non-
            destructive notice; never auto-removes or auto-swaps a planned
            day. Shown only when there's something to say. */}
        {!isLoadingWeek && availabilityConflicts.length > 0 ? (
          <AppText variant="secondaryBody" tone="muted">
            {availabilityConflicts.length === 1
              ? 'One planned outfit uses a garment that may not be available by then.'
              : `${availabilityConflicts.length} planned outfits use a garment that may not be available by then.`}
          </AppText>
        ) : null}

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

      {checklistTarget ? (
        <WearConfirmationChecklist
          visible
          dayLabel={checklistTarget.dayLabel}
          outfitLabel={checklistTarget.outfitLabel}
          initialPieces={checklistTarget.pieces}
          closetItems={closetPool}
          onClose={() => setChecklistTarget(null)}
          onConfirm={submitChecklist}
        />
      ) : null}
    </AppScreen>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';

import { AppIcon, weatherIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { RemoteImagePanel } from '@/components/ui/remote-image-panel';
import { SectionHeader } from '@/components/ui/section-header';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useAppSession } from '@/hooks/use-app-session';
import { recordError } from '@/lib/crashlytics';
import { formatTemperatureRange } from '@/lib/temperature-format';
import { formatTierLabel } from '@/lib/outfit-utils';
import { getNextSevenDays, loadWeekPlan } from '@/lib/week-plan-storage';
import { loadNextSevenDayForecast, type WeekForecastDay } from '@/services/weather/current-weather-service';
import type { WeekPlannedOutfit } from '@/types/style';

// Short form ("Mon, Dec 7") for the day-picker list, which needs to fit a
// weekday name, date, weather, and status on one row -- the full weekday
// name used elsewhere (day.dayLabel, e.g. WeekScreen headers) doesn't fit.
function shortDayLabel(dayKey: string): string {
  const date = new Date(`${dayKey}T00:00:00`);
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

type WeekPickerModalProps = {
  visible: boolean;
  onClose: () => void;
  onSelectDay: (dayKey: string, dayLabel: string) => void;
};

export function WeekPickerModal({ visible, onClose, onSelectDay }: WeekPickerModalProps) {
  const { theme } = useTheme();
  const { height: screenHeight } = useWindowDimensions();
  // `getNextSevenDays()` builds a fresh array on every call, so calling it
  // inline would hand the hydrate effect below a new `days` identity on
  // every render — and that effect clears the replace-confirmation on each
  // run, so the confirmation vanished the instant it opened (the Phase 00
  // effect-loop defect). Memoize per open instead: the 7-day window only
  // needs recomputing when the modal opens, and while it is open the same
  // array keeps the effect (and the confirmation) stable.
  const days = useMemo(() => getNextSevenDays(), [visible]);
  const [assignedDays, setAssignedDays] = useState<WeekPlannedOutfit[]>([]);
  const [replacementCandidate, setReplacementCandidate] = useState<WeekPlannedOutfit | null>(null);
  const [forecastByDay, setForecastByDay] = useState<Record<string, WeekForecastDay>>({});
  const { profile } = useAppSession();

  useEffect(() => {
    let isMounted = true;

    async function hydrateModal() {
      const [items, forecast] = await Promise.all([
        loadWeekPlan(),
        loadNextSevenDayForecast().catch(() => [] as WeekForecastDay[]),
      ]);
      const validDayKeys = new Set(days.map((day) => day.dayKey));

      if (!isMounted) {
        return;
      }

      setAssignedDays(items.filter((item) => validDayKeys.has(item.dayKey)));
      setForecastByDay(
        Object.fromEntries(forecast.map((day) => [day.dayKey, day]))
      );
    }

    if (visible) {
      void hydrateModal().catch((error) => {
        recordError(error instanceof Error ? error : new Error(String(error)), 'week_picker_hydrate');
      });
      setReplacementCandidate(null);
    }

    return () => {
      isMounted = false;
    };
  }, [days, visible]);

  const activeAssignment = replacementCandidate
    ? assignedDays.find((item) => item.dayKey === replacementCandidate.dayKey) ?? replacementCandidate
    : null;

  function handleDayPress(dayKey: string, dayLabel: string) {
    const existingAssignment = assignedDays.find((item) => item.dayKey === dayKey);

    if (existingAssignment) {
      setReplacementCandidate(existingAssignment);
      return;
    }

    onSelectDay(dayKey, dayLabel);
  }

  // A day-picker list is a short selection, so it presents as the canonical
  // bottom sheet (02A presentation-by-purpose; the old centered dialog with
  // its hand-rolled backdrop is legacy). The list scrolls inside the sheet
  // — seven 54pt rows plus the header and Cancel exceed the sheet on small
  // screens — following the closet-picker-modal pattern.
  return (
    <BottomSheetModal visible={visible} onClose={onClose} maxHeight={screenHeight * 0.82} accessibilityLabel="Add to week">
      <ScrollView
        contentContainerStyle={{
          gap: spacing.md,
          paddingBottom: spacing.xl,
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.sm,
        }}>
        {activeAssignment ? (
          <View style={{ gap: spacing.md }}>
            <SectionHeader
              title="Replace planned outfit?"
              subtitle="There's already an outfit assigned to that day. Are you sure you want to replace it?"
            />
            <View
              style={{
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                borderRadius: radius.lg,
                borderWidth: 1,
                gap: spacing.md,
                padding: spacing.md,
              }}>
              <AppText variant="itemTitle">{activeAssignment.dayLabel}</AppText>
              {activeAssignment.recommendation.sketchImageUrl ? (
                <RemoteImagePanel
                  uri={activeAssignment.recommendation.sketchImageUrl}
                  aspectRatio={1}
                  resizeMode="contain"
                  minHeight={180}
                  fallbackTitle="Sketch unavailable"
                  fallbackMessage="The assigned illustration could not be displayed."
                />
              ) : null}
              <View style={{ gap: spacing.xs }}>
                <AppText variant="itemTitle">{activeAssignment.recommendation.title}</AppText>
                <AppText tone="muted">{formatTierLabel(activeAssignment.recommendation.tier)}</AppText>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <PrimaryButton
                label="No"
                onPress={() => setReplacementCandidate(null)}
                containerStyle={{ flex: 1 }}
                variant="secondary"
              />
              <PrimaryButton
                label="Yes"
                onPress={() => onSelectDay(activeAssignment.dayKey, activeAssignment.dayLabel)}
                containerStyle={{ flex: 1 }}
              />
            </View>
          </View>
        ) : (
          <>
            <SectionHeader title="Add to week" subtitle="Choose today or one of the next 7 days." />
            {days.map((day) => {
              const existingAssignment = assignedDays.find((item) => item.dayKey === day.dayKey);
              const isAssigned = Boolean(existingAssignment);
              const forecast = forecastByDay[day.dayKey];

              return (
                <PressableScale
                  key={day.dayKey}
                  scaleOnPress={false}
                  accessibilityRole="button"
                  accessibilityLabel={`${shortDayLabel(day.dayKey)}, ${isAssigned ? 'assigned' : 'open'}`}
                  onPress={() => handleDayPress(day.dayKey, day.dayLabel)}
                  style={{
                    alignItems: 'center',
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    borderRadius: radius.pill,
                    borderWidth: 1,
                    flexDirection: 'row',
                    gap: spacing.sm,
                    justifyContent: 'space-between',
                    minHeight: 54,
                    paddingHorizontal: spacing.lg,
                  }}>
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm, flex: 1 }}>
                    <AppIcon
                      color={isAssigned ? theme.colors.accent : theme.colors.subtleText}
                      name={isAssigned ? 'calendar' : 'circle'}
                      size={18}
                    />
                    <AppText style={{ flexShrink: 1 }}>{shortDayLabel(day.dayKey)}</AppText>
                  </View>
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm }}>
                    {forecast ? (
                      <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs }}>
                        <AppIcon color={theme.colors.subtleText} name={weatherIcon(forecast.weatherCode)} size={14} />
                        <AppText variant="metadata" tone="muted">
                          {formatTemperatureRange(forecast.highTempC, forecast.lowTempC, profile.temperatureUnit)}
                        </AppText>
                      </View>
                    ) : null}
                    <AppText tone="muted">{isAssigned ? 'Assigned' : 'Open'}</AppText>
                  </View>
                </PressableScale>
              );
            })}
            <PrimaryButton label="Cancel" onPress={onClose} variant="secondary" />
          </>
        )}
      </ScrollView>
    </BottomSheetModal>
  );
}

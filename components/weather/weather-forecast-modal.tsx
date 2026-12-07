import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { AppIcon, weatherIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { PressableScale } from '@/components/ui/pressable-scale';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { formatTemperature } from '@/lib/temperature-format';
import { loadNextSevenDayForecast, type WeekForecastDay } from '@/services/weather/current-weather-service';
import { useAppSession } from '@/hooks/use-app-session';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDayKey(dayKey: string, index: number): string {
  const date = new Date(dayKey + 'T00:00:00');
  if (index === 0) return 'Today';
  if (index === 1) return 'Tomorrow';
  return `${DAY_LABELS[date.getDay()]} ${date.getDate()} ${MONTH_LABELS[date.getMonth()]}`;
}

type WeatherForecastModalProps = {
  visible: boolean;
  onClose: () => void;
};

export function WeatherForecastModal({ visible, onClose }: WeatherForecastModalProps) {
  const { theme } = useTheme();
  const { profile } = useAppSession();
  const [forecast, setForecast] = useState<WeekForecastDay[] | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Bumped by ErrorState's retry so the load below re-runs.
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!visible) return;
    setIsLoading(true);
    setError(null);
    void loadNextSevenDayForecast()
      .then((days) => {
        setForecast(days);
        setIsLoading(false);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Could not load forecast.');
        setIsLoading(false);
      });
  }, [visible, reloadKey]);

  return (
    <BottomSheetModal visible={visible} onClose={onClose} maxHeight="75%">
      {/* Header (the drag handle comes from BottomSheetModal itself) */}
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
          paddingHorizontal: spacing.lg,
          paddingVertical: spacing.md,
        }}>
        <AppText variant="itemTitle">7-day forecast</AppText>
        <PressableScale
          scaleOnPress={false}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={11}
          onPress={onClose}>
          <AppIcon color={theme.colors.mutedText} name="close" size={22} />
        </PressableScale>
      </View>

      <View style={{ height: 1, backgroundColor: theme.colors.border }} />

      {/* Content */}
      {isLoading ? (
        <LoadingState label="Loading the forecast." />
      ) : error ? (
        <ErrorState
          title="Couldn't load the forecast."
          message="Check your connection and try again."
          onRetry={() => setReloadKey((k) => k + 1)}
          failedDetail={error}
        />
      ) : forecast ? (
        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: spacing.xl }}>
          {forecast.map((day, index) => (
            <View
              key={day.dayKey}
              style={{
                alignItems: 'center',
                borderBottomColor: theme.colors.border,
                borderBottomWidth: index < forecast.length - 1 ? 1 : 0,
                flexDirection: 'row',
                paddingHorizontal: spacing.lg,
                paddingVertical: spacing.md,
              }}>
              <AppText variant="body" style={{ flex: 1 }}>
                {formatDayKey(day.dayKey, index)}
              </AppText>

              <View style={{ alignItems: 'center', width: 36 }}>
                <AppIcon
                  color={index === 0 ? theme.colors.accent : theme.colors.mutedText}
                  name={weatherIcon(day.weatherCode)}
                  size={20}
                />
              </View>

              <View style={{ alignItems: 'flex-end', minWidth: 80 }}>
                <AppText variant="body">
                  {formatTemperature(day.highTempC, profile.temperatureUnit)}
                  {'  '}
                  <AppText variant="secondaryBody" tone="muted">
                    {formatTemperature(day.lowTempC, profile.temperatureUnit)}
                  </AppText>
                </AppText>
              </View>
            </View>
          ))}
        </ScrollView>
      ) : null}
    </BottomSheetModal>
  );
}

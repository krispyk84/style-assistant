import { View } from 'react-native';

import { AppIcon, weatherIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { formatTemperatureRange } from '@/lib/temperature-format';
import { getLocalDayKey } from '@/lib/week-plan-storage';
import type { WeekForecastDay } from '@/services/weather/current-weather-service';
import type { TemperatureUnit } from '@/types/profile';

// Shared building blocks for the Week screen's disciplined calendar-row
// layout (DESIGN.md's Week brief: "strong date typography ... subtle
// horizontal separators ... not a stack of generic cards"), used by both
// WeekDayCard (AI-recommended days) and ClosetWeekDayCard (closet-only days)
// so the two stay visually identical regardless of which produced the outfit.

const DATE_COLUMN_WIDTH = 40;

// dayKey is a plain "YYYY-MM-DD" string (lib/week-plan-storage.ts's
// getLocalDayKey) -- parsed via explicit local-time components, not
// `new Date(dayKey)`, which would parse as UTC midnight and can read back a
// day off in a negative-UTC-offset timezone.
function parseDayKey(dayKey: string): Date {
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
}

export function WeekDateColumn({ dayKey }: { dayKey: string }) {
  const { theme } = useTheme();
  const date = parseDayKey(dayKey);
  // Swiss Vermilion's one Week-screen application (DESIGN.md's "Signature
  // accent color" section) -- today's date number only, nothing else in
  // the row. A precise functional marker, not a themed day.
  const isToday = dayKey === getLocalDayKey(new Date());
  return (
    <View style={{ alignItems: 'center', width: DATE_COLUMN_WIDTH }}>
      <AppText
        style={{
          color: isToday ? theme.colors.brandAccent : theme.colors.text,
          fontFamily: theme.fonts.sansMedium,
          fontSize: 20,
          lineHeight: 24,
        }}>
        {date.getDate()}
      </AppText>
      <AppText tone="muted" style={{ fontSize: 12 }}>
        {date.toLocaleDateString(undefined, { weekday: 'short' })}
      </AppText>
    </View>
  );
}

export function WeekWeatherBadge({
  forecast,
  temperatureUnit,
}: {
  forecast: WeekForecastDay;
  temperatureUnit: TemperatureUnit;
}) {
  const { theme } = useTheme();
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs }}>
      <AppIcon color={theme.colors.subtleText} name={weatherIcon(forecast.weatherCode)} size={13} />
      <AppText style={{ color: theme.colors.mutedText, fontSize: 12 }}>
        {formatTemperatureRange(forecast.highTempC, forecast.lowTempC, temperatureUnit)}
      </AppText>
    </View>
  );
}

export function weekRowDividerStyle(borderColor: string) {
  return { borderBottomColor: borderColor, borderBottomWidth: 1 };
}

export const WEEK_THUMBNAIL_WIDTH = 52;

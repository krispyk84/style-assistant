import { View } from 'react-native';

import { AppIcon, weatherIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/contexts/theme-context';
import { formatTemperatureRangeCompact } from '@/lib/temperature-format';
import { getLocalDayKey, parseDayKey } from '@/lib/week-days';
import type { WeekForecastDay } from '@/services/weather/current-weather-service';
import type { TemperatureUnit } from '@/types/profile';

// Shared building blocks for the Week screen's disciplined calendar-row
// layout (DESIGN.md's "Week — a disciplined editorial calendar" section),
// used by both WeekDayCard (AI-recommended days) and ClosetWeekDayCard
// (closet-only days) so the two stay visually identical regardless of which
// produced the outfit. Three fixed regions, always: a fixed-width date
// column, a flexible center content column, a fixed-width imagery/action
// column — every row is built from exactly these three, never improvised.
//
// The row/column flex style constants (WEEK_DAY_ROW_STYLE etc.) live in the
// sibling week-row-styles.ts, deliberately dependency-free (no react-native
// component imports), so they can be unit-tested without the full RN
// runtime — re-exported here for every existing import site.

export const DATE_COLUMN_WIDTH = 48; // within the 44-52pt spec range
export const WEEK_THUMBNAIL_WIDTH = 56; // within the 52-64pt spec range
export const UNPLANNED_ROW_MIN_HEIGHT = 68; // within 64-76pt
export const PLANNED_ROW_MIN_HEIGHT = 100; // within 96-112pt — a minHeight, not fixed, so Dynamic Type can still grow it

export {
  WEEK_CONTENT_COLUMN_STYLE,
  WEEK_DATE_COLUMN_WRAPPER_STYLE,
  WEEK_DAY_ROW_STYLE,
  WEEK_TRAILING_COLUMN_STYLE,
} from './week-row-styles';

// Left region — a fixed-width column: a prominent two-digit date numeral
// over a smaller abbreviated weekday. Today's numeral (only) carries Swiss
// Vermilion, Week's one application of the signature accent — a precise
// functional marker, not a themed day.
export function WeekDateColumn({ dayKey }: { dayKey: string }) {
  const { theme } = useTheme();
  const date = parseDayKey(dayKey);
  const isToday = dayKey === getLocalDayKey(new Date());
  return (
    <View style={{ alignItems: 'center', flexShrink: 0, width: DATE_COLUMN_WIDTH }}>
      <AppText
        style={{
          color: isToday ? theme.colors.brandAccent : theme.colors.text,
          fontFamily: theme.fonts.sansMedium,
          fontSize: 22,
          lineHeight: 26,
        }}>
        {String(date.getDate()).padStart(2, '0')}
      </AppText>
      <AppText tone="muted" style={{ fontSize: 12 }}>
        {date.toLocaleDateString(undefined, { weekday: 'short' })}
      </AppText>
    </View>
  );
}

// Compact weather — a small Hugeicons symbol plus a high/low pair with no
// repeated unit letter (DESIGN.md's Editorial Copywriting rule — the
// preferred unit is already established in Settings).
export function WeekWeatherBadge({
  forecast,
  temperatureUnit,
}: {
  forecast: WeekForecastDay;
  temperatureUnit: TemperatureUnit;
}) {
  const { theme } = useTheme();
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row' }}>
      <AppIcon color={theme.colors.subtleText} name={weatherIcon(forecast.weatherCode)} size={13} />
      <AppText style={{ color: theme.colors.mutedText, fontSize: 12, marginLeft: 4 }}>
        {formatTemperatureRangeCompact(forecast.highTempC, forecast.lowTempC, temperatureUnit)}
      </AppText>
    </View>
  );
}

export function weekRowDividerStyle(borderColor: string) {
  return { borderBottomColor: borderColor, borderBottomWidth: 1 };
}

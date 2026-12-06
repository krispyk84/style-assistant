import { Pressable, View } from 'react-native';

import { GeneratedSketchPanel } from '@/components/generated/GeneratedSketchPanel';
import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { formatTierLabel } from '@/lib/outfit-utils';
import type { ClosetWeekPlanItem } from '@/lib/closet-outfit-storage';
import type { WeekForecastDay } from '@/services/weather/current-weather-service';
import type { TemperatureUnit } from '@/types/profile';
import { WEEK_THUMBNAIL_WIDTH, WeekDateColumn, WeekWeatherBadge, weekRowDividerStyle } from './week-row-primitives';

// Mirrors WeekDayCard's planned-state row for outfits built from the closet
// -- no Link/navigation, since there's no tier-request detail route for
// these (the items ARE the real closet items already, not AI-suggested
// pieces needing a detail/match view).
export function ClosetWeekDayCard({
  day,
  assignment,
  forecast,
  temperatureUnit,
  isSaved,
  isSaving,
  onSave,
  onRemove,
}: {
  day: { dayKey: string; dayLabel: string };
  assignment: ClosetWeekPlanItem;
  forecast?: WeekForecastDay;
  temperatureUnit: TemperatureUnit;
  isSaved: boolean;
  isSaving: boolean;
  onSave: () => void;
  onRemove: () => void;
}) {
  const { theme } = useTheme();

  return (
    <View
      style={[
        weekRowDividerStyle(theme.colors.border),
        { alignItems: 'center', flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.md },
      ]}>
      <WeekDateColumn dayKey={day.dayKey} />

      <View style={{ flex: 1, gap: spacing.xs }}>
        <AppText variant="sectionTitle" numberOfLines={1}>{assignment.outfit.title}</AppText>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <AppText tone="muted" style={{ fontSize: 13 }}>{formatTierLabel(assignment.formality)} · from your closet</AppText>
          {forecast ? <WeekWeatherBadge forecast={forecast} temperatureUnit={temperatureUnit} /> : null}
        </View>
        <Pressable
          disabled={isSaved || isSaving}
          accessibilityRole="button"
          accessibilityLabel={isSaved ? 'Already saved to looks' : 'Save outfit to looks'}
          onPress={onSave}
          style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs, paddingVertical: 2 }}>
          <AppIcon
            color={isSaved ? theme.colors.subtleText : theme.colors.mutedText}
            name={isSaved ? 'bookmark-filled' : 'bookmark'}
            size={13}
          />
          <AppText tone={isSaved ? 'subtle' : 'muted'} style={{ fontSize: 12 }}>
            {isSaved ? 'Saved' : isSaving ? 'Saving...' : 'Save outfit'}
          </AppText>
        </Pressable>
      </View>

      <View style={{ width: WEEK_THUMBNAIL_WIDTH, borderRadius: radius.md, overflow: 'hidden' }}>
        <GeneratedSketchPanel
          mode="compact"
          status={assignment.outfit.sketchStatus}
          imageUrl={assignment.outfit.sketchImageUrl}
          aspectRatio={4 / 5}
          resizeMode="cover"
        />
      </View>

      <Pressable
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="Remove from this day"
        onPress={onRemove}
        style={{ alignItems: 'center', height: 24, justifyContent: 'center', width: 24 }}>
        <AppIcon color={theme.colors.mutedText} name="close" size={14} />
      </Pressable>
    </View>
  );
}

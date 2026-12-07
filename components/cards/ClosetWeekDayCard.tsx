import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { GeneratedSketchPanel } from '@/components/generated/GeneratedSketchPanel';
import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
import { formatTierLabel } from '@/lib/outfit-utils';
import type { ClosetWeekPlanItem } from '@/lib/closet-outfit-storage';
import type { WeekForecastDay } from '@/services/weather/current-weather-service';
import type { TemperatureUnit } from '@/types/profile';
import { WeekDayActionsSheet, type WeekDayAction } from './week-day-actions-sheet';
import {
  PLANNED_ROW_MIN_HEIGHT,
  WEEK_THUMBNAIL_WIDTH,
  WeekDateColumn,
  WeekWeatherBadge,
  weekRowDividerStyle,
} from './week-row-primitives';

// Mirrors WeekDayCard's planned-state row for outfits built from the closet
// -- no Link/navigation route exists for these (the items ARE the real
// closet items already, not AI-suggested pieces needing a detail/match
// view), so the row itself (and the menu's own "View outfit" action) opens
// the Immersive Outfit Viewer directly rather than pushing to a details
// screen that doesn't exist for this origin.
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
  const viewer = useImmersiveViewer();
  const [menuVisible, setMenuVisible] = useState(false);

  const hasSketch = Boolean(assignment.outfit.sketchImageUrl);

  function openViewer() {
    if (!hasSketch) return;
    viewer.open({
      looks: [
        {
          id: assignment.outfit.id,
          imageUrl: assignment.outfit.sketchImageUrl!,
          accessibilityLabel: assignment.outfit.title,
          detail: {
            title: assignment.outfit.title,
            subtitle: `${formatTierLabel(assignment.formality)} · from your closet`,
          },
        },
      ],
    });
  }

  const actions: WeekDayAction[] = [
    { key: 'view', label: 'View outfit', icon: 'eye', onPress: openViewer },
    ...(isSaved
      ? []
      : [{ key: 'save', label: isSaving ? 'Saving…' : 'Save to Looks', icon: 'bookmark' as const, onPress: onSave }]),
    { key: 'remove', label: 'Remove from week', icon: 'trash', destructive: true, onPress: onRemove },
  ];

  return (
    <>
      <PressableScale
        accessibilityLabel={`${day.dayLabel}, ${assignment.outfit.title}`}
        onPress={openViewer}
        style={[
          weekRowDividerStyle(theme.colors.border),
          { alignItems: 'center', flexDirection: 'row', gap: spacing.md, minHeight: PLANNED_ROW_MIN_HEIGHT, paddingVertical: spacing.md },
        ]}>
        <WeekDateColumn dayKey={day.dayKey} />

        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="itemTitle" numberOfLines={2}>{assignment.outfit.title}</AppText>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <AppText tone="muted" style={{ fontSize: 13 }}>{formatTierLabel(assignment.formality)}</AppText>
            {forecast ? <WeekWeatherBadge forecast={forecast} temperatureUnit={temperatureUnit} /> : null}
          </View>
        </View>

        <View
          style={{
            alignItems: 'center',
            aspectRatio: 3 / 4,
            backgroundColor: theme.colors.subtleSurface,
            borderRadius: radius.sm,
            justifyContent: 'center',
            overflow: 'hidden',
            width: WEEK_THUMBNAIL_WIDTH,
          }}>
          <GeneratedSketchPanel
            mode="compact"
            status={assignment.outfit.sketchStatus}
            imageUrl={assignment.outfit.sketchImageUrl}
            aspectRatio={3 / 4}
            resizeMode="contain"
            imageAccessibilityLabel={assignment.outfit.title}
          />
        </View>

        <Pressable
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Outfit actions"
          onPress={(event) => {
            event.stopPropagation();
            setMenuVisible(true);
          }}
          style={{ alignItems: 'center', height: 32, justifyContent: 'center', width: 32 }}>
          <AppIcon color={theme.colors.mutedText} name="more-horizontal" size={18} />
        </Pressable>
      </PressableScale>

      {menuVisible ? (
        <WeekDayActionsSheet title={day.dayLabel} actions={actions} onClose={() => setMenuVisible(false)} />
      ) : null}
    </>
  );
}

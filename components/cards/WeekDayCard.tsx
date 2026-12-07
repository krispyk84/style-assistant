import { Link, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { GeneratedSketchPanel } from '@/components/generated/GeneratedSketchPanel';
import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
import { buildTierHref } from '@/lib/look-route';
import { buildEditorialOutfitTitle, formatTierLabel } from '@/lib/outfit-utils';
import type { WeekForecastDay } from '@/services/weather/current-weather-service';
import type { TemperatureUnit } from '@/types/profile';
import type { WeekPlannedOutfit } from '@/types/style';
import { WeekDayActionsSheet, type WeekDayAction } from './week-day-actions-sheet';
import {
  DATE_COLUMN_WIDTH,
  PLANNED_ROW_MIN_HEIGHT,
  UNPLANNED_ROW_MIN_HEIGHT,
  WEEK_THUMBNAIL_WIDTH,
  WeekDateColumn,
  WeekWeatherBadge,
  weekRowDividerStyle,
} from './week-row-primitives';

// ── Row ───────────────────────────────────────────────────────────────────────
// A disciplined editorial calendar row (DESIGN.md's Week brief): three fixed
// regions — date, flexible content, imagery/actions — always horizontal,
// never a stack. Unplanned days are a compact single line; planned days
// grow only as much as their own content (title/tier/weather) needs.

export type WeekDayCardProps = {
  day: { dayKey: string; dayLabel: string };
  assignment?: WeekPlannedOutfit;
  forecast?: WeekForecastDay;
  temperatureUnit: TemperatureUnit;
  isSaved: boolean;
  isSaving: boolean;
  onSave: () => void;
  onRemove: () => void;
  /** Opens the existing week-picker to reassign this planned outfit to a different day. */
  onMove: () => void;
};

export function WeekDayCard({
  day,
  assignment,
  forecast,
  temperatureUnit,
  isSaved,
  isSaving,
  onSave,
  onRemove,
  onMove,
}: WeekDayCardProps) {
  const { theme } = useTheme();
  const viewer = useImmersiveViewer();
  const [menuVisible, setMenuVisible] = useState(false);

  // ── Unplanned — compact row, tapping it opens the generic create flow ──
  if (!assignment) {
    return (
      <Link href={{ pathname: '/create-look', params: { fresh: String(Date.now()) } }} asChild>
        <PressableScale
          accessibilityLabel={`${day.dayLabel}, unplanned. Plan an outfit.`}
          style={[
            weekRowDividerStyle(theme.colors.border),
            { alignItems: 'center', flexDirection: 'row', gap: spacing.md, minHeight: UNPLANNED_ROW_MIN_HEIGHT, paddingVertical: spacing.sm },
          ]}>
          <WeekDateColumn dayKey={day.dayKey} />
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <AppText tone="subtle">Unplanned</AppText>
            {forecast ? <WeekWeatherBadge forecast={forecast} temperatureUnit={temperatureUnit} /> : null}
          </View>
          <View style={{ alignItems: 'center', height: 32, justifyContent: 'center', width: 32 }}>
            <AppIcon color={theme.colors.subtleText} name="add" size={18} />
          </View>
        </PressableScale>
      </Link>
    );
  }

  const detailHref = buildTierHref(
    assignment.recommendation.tier,
    assignment.requestId,
    assignment.input,
    assignment.recommendation,
  );
  const editorialTitle = buildEditorialOutfitTitle(assignment.recommendation);
  const hasSketch = Boolean(assignment.recommendation.sketchImageUrl);

  const actions: WeekDayAction[] = [
    { key: 'view', label: 'View outfit', icon: 'eye', onPress: () => router.push(detailHref) },
    { key: 'change', label: 'Change outfit', icon: 'shirt', onPress: () => router.push({ pathname: '/create-look', params: { fresh: String(Date.now()) } }) },
    { key: 'move', label: 'Move to another day', icon: 'calendar', onPress: onMove },
    ...(isSaved
      ? []
      : [{ key: 'save', label: isSaving ? 'Saving…' : 'Save to Looks', icon: 'bookmark' as const, onPress: onSave }]),
    { key: 'remove', label: 'Remove from week', icon: 'trash', destructive: true, onPress: onRemove },
  ];

  // ── Planned — thumbnail, title/tier/weather, a discreet ellipsis menu ──
  return (
    <>
      <Link href={detailHref} asChild>
        <PressableScale
          accessibilityLabel={`${day.dayLabel}, ${editorialTitle}`}
          style={[
            weekRowDividerStyle(theme.colors.border),
            { alignItems: 'center', flexDirection: 'row', gap: spacing.md, minHeight: PLANNED_ROW_MIN_HEIGHT, paddingVertical: spacing.md },
          ]}>
          <WeekDateColumn dayKey={day.dayKey} />

          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="itemTitle" numberOfLines={2}>{editorialTitle}</AppText>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <AppText tone="muted" style={{ fontSize: 13 }}>{formatTierLabel(assignment.recommendation.tier)}</AppText>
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
              status={assignment.recommendation.sketchStatus}
              imageUrl={assignment.recommendation.sketchImageUrl}
              aspectRatio={3 / 4}
              resizeMode="contain"
              imageAccessibilityLabel={editorialTitle}
              onPressImage={
                hasSketch
                  ? () =>
                      viewer.open({
                        looks: [
                          {
                            id: assignment.requestId,
                            imageUrl: assignment.recommendation.sketchImageUrl!,
                            accessibilityLabel: editorialTitle,
                            detail: {
                              title: editorialTitle,
                              subtitle: formatTierLabel(assignment.recommendation.tier),
                              whyItWorks: assignment.recommendation.whyItWorks,
                              fitNotes: assignment.recommendation.fitNotes,
                            },
                            detailHref,
                          },
                        ],
                      })
                  : undefined
              }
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
      </Link>

      {menuVisible ? (
        <WeekDayActionsSheet title={day.dayLabel} actions={actions} onClose={() => setMenuVisible(false)} />
      ) : null}
    </>
  );
}

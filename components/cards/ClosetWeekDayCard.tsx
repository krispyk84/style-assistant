import { useState } from 'react';
import { View } from 'react-native';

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
  WEEK_CONTENT_COLUMN_STYLE,
  WEEK_DATE_COLUMN_WRAPPER_STYLE,
  WEEK_DAY_ROW_STYLE,
  WEEK_THUMBNAIL_WIDTH,
  WEEK_TRAILING_COLUMN_STYLE,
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
//
// PressableScale only ever carries the hairline-divider style here — the
// actual flex row is a separate, plain `<View>` nested as its single child
// (see week-row-primitives.tsx's header comment for why).
export function ClosetWeekDayCard({
  day,
  assignment,
  forecast,
  temperatureUnit,
  isSaved,
  isSaving,
  onSave,
  onRemove,
  wearConfirmation,
  isConfirmed = false,
}: {
  day: { dayKey: string; dayLabel: string };
  assignment: ClosetWeekPlanItem;
  forecast?: WeekForecastDay;
  temperatureUnit: TemperatureUnit;
  isSaved: boolean;
  isSaving: boolean;
  onSave: () => void;
  onRemove: () => void;
  /** Project Rotation Package 5, Workstream A — see WeekDayCard's own prop comment. Always fast-path eligible here (every closet-only piece is already a real ClosetItem by construction). */
  wearConfirmation?: {
    fastPathEligible: boolean;
    isConfirming: boolean;
    onConfirmUnchanged: () => void;
    onOpenChecklist: () => void;
  };
  isConfirmed?: boolean;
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
    ...(wearConfirmation ? [{ key: 'wear-differently', label: 'I wore this differently…', icon: 'swap' as const, onPress: wearConfirmation.onOpenChecklist }] : []),
    ...(isSaved
      ? []
      : [{ key: 'save', label: isSaving ? 'Saving…' : 'Save to Looks', icon: 'bookmark' as const, onPress: onSave }]),
    { key: 'remove', label: 'Remove from week', icon: 'trash', destructive: true, onPress: onRemove },
  ];

  return (
    <>
      <PressableScale
        scaleOnPress={false}
        accessibilityRole="button"
        accessibilityLabel={`${day.dayLabel}, ${assignment.outfit.title}`}
        accessibilityHint="Activate to view outfit. Long press for more actions."
        onPress={openViewer}
        onLongPress={() => setMenuVisible(true)}
        style={weekRowDividerStyle(theme.colors.border)}>
        <View style={[WEEK_DAY_ROW_STYLE, { minHeight: PLANNED_ROW_MIN_HEIGHT, paddingVertical: spacing.md }]}>
          <View style={WEEK_DATE_COLUMN_WRAPPER_STYLE}>
            <WeekDateColumn dayKey={day.dayKey} />
          </View>

          <View style={WEEK_CONTENT_COLUMN_STYLE}>
            <AppText variant="itemTitle" numberOfLines={2} style={{ marginBottom: 2 }}>{assignment.outfit.title}</AppText>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <AppText variant="metadata" tone="muted" style={{ marginRight: spacing.sm }}>{formatTierLabel(assignment.formality)}</AppText>
              {forecast ? <WeekWeatherBadge forecast={forecast} temperatureUnit={temperatureUnit} /> : null}
              {isConfirmed ? <AppText variant="metadata" tone="muted" style={{ marginLeft: forecast ? spacing.sm : 0 }}>Worn</AppText> : null}
            </View>
          </View>

          <View style={WEEK_TRAILING_COLUMN_STYLE}>
            {/* Single column wrapper as the trailing region's one direct child — see WeekDayCard.tsx's matching comment. */}
            <View style={{ alignItems: 'center' }}>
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

              <View style={{ alignItems: 'center', flexDirection: 'row', marginTop: spacing.xs }}>
                {wearConfirmation?.fastPathEligible && !isConfirmed ? (
                  <PressableScale
                    scaleOnPress={false}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel="Confirm you wore this outfit as planned"
                    accessibilityState={{ busy: wearConfirmation.isConfirming }}
                    onPress={(event) => {
                      event.stopPropagation();
                      wearConfirmation.onConfirmUnchanged();
                    }}
                    style={{ alignItems: 'center', height: 32, justifyContent: 'center', marginRight: spacing.sm, width: 32 }}>
                    <AppIcon color={theme.colors.text} name="check-circle" size={20} />
                  </PressableScale>
                ) : null}
                <PressableScale
                  scaleOnPress={false}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Outfit actions"
                  onPress={(event) => {
                    event.stopPropagation();
                    setMenuVisible(true);
                  }}
                  style={{ alignItems: 'center', height: 32, justifyContent: 'center', width: 32 }}>
                  <AppIcon color={theme.colors.mutedText} name="more-horizontal" size={18} />
                </PressableScale>
              </View>
            </View>
          </View>
        </View>
      </PressableScale>

      {menuVisible ? (
        <WeekDayActionsSheet title={day.dayLabel} actions={actions} onClose={() => setMenuVisible(false)} />
      ) : null}
    </>
  );
}

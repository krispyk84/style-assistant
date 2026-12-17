import { Link, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { GeneratedSketchPanel } from '@/components/generated/GeneratedSketchPanel';
import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
import { buildTierHref } from '@/lib/look-route';
import { buildOutfitHeadline, formatTierLabel } from '@/lib/outfit-utils';
import type { WeekForecastDay } from '@/services/weather/current-weather-service';
import type { TemperatureUnit } from '@/types/profile';
import type { WeekPlannedOutfit } from '@/types/style';
import { WeekDayActionsSheet, type WeekDayAction } from './week-day-actions-sheet';
import { WeekWearStatusRow, type WeekWearResolution } from './week-wear-status-row';
import {
  PLANNED_ROW_MIN_HEIGHT,
  UNPLANNED_ROW_MIN_HEIGHT,
  WEEK_CONTENT_COLUMN_STYLE,
  WEEK_DATE_COLUMN_WRAPPER_STYLE,
  WEEK_DAY_ROW_STYLE,
  WEEK_THUMBNAIL_WIDTH,
  WEEK_TRAILING_COLUMN_STYLE,
  WeekDateColumn,
  WeekWeatherBadge,
  weekRowDividerStyle,
} from './week-row-primitives';

// ── Row ───────────────────────────────────────────────────────────────────────
// A disciplined editorial calendar row (DESIGN.md's Week brief): three fixed
// regions — date, flexible content, imagery/actions — always horizontal,
// never a stack. Unplanned days are a compact single line; planned days
// grow only as much as their own content (title/tier/weather) needs.
//
// PressableScale only ever carries the hairline-divider style here — the
// actual flex row is a separate, plain `<View>` nested as its single child
// (see week-row-primitives.tsx's header comment for why).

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
  /**
   * Project Rotation Package 5, Workstream A — present only for a planned
   * day whose date is on or before today and whose wear is not yet
   * resolved. `onConfirmUnchanged` drives the 1-tap fast path (offered
   * only when `fastPathEligible`, inside the status row's own decision
   * sheet); `onOpenChecklist` is always offered regardless of eligibility.
   * Daily Cycle package added `onDecline` ("No, I didn't wear this") and
   * `onReopenChecklist` (correcting an already-resolved day).
   */
  wearConfirmation?: {
    fastPathEligible: boolean;
    isConfirming: boolean;
    onConfirmUnchanged: () => void;
    onOpenChecklist: () => void;
    onDecline: () => void;
    onReopenChecklist: () => void;
  };
  /** 'unresolved' (default) | 'confirmed' | 'declined' — drives WeekWearStatusRow's display beneath the title/metadata. */
  wearResolution?: WeekWearResolution;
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
  wearConfirmation,
  wearResolution = 'unresolved',
}: WeekDayCardProps) {
  const { theme } = useTheme();
  const viewer = useImmersiveViewer();
  const [menuVisible, setMenuVisible] = useState(false);

  // ── Unplanned — compact row, tapping it opens the generic create flow ──
  if (!assignment) {
    return (
      <Link href={{ pathname: '/create-look', params: { fresh: String(Date.now()) } }} asChild>
        <PressableScale
          scaleOnPress={false}
          accessibilityRole="link"
          accessibilityLabel={`${day.dayLabel}, unplanned. Plan an outfit.`}
          style={weekRowDividerStyle(theme.colors.border)}>
          <View style={[WEEK_DAY_ROW_STYLE, { minHeight: UNPLANNED_ROW_MIN_HEIGHT, paddingVertical: spacing.sm }]}>
            <View style={WEEK_DATE_COLUMN_WRAPPER_STYLE}>
              <WeekDateColumn dayKey={day.dayKey} />
            </View>
            <View style={[WEEK_CONTENT_COLUMN_STYLE, { flexDirection: 'row', alignItems: 'center' }]}>
              {/* Project Swiss ER01: tone="muted" — whether a day is planned is real information, not decoration. */}
              <AppText tone="muted" style={{ marginRight: spacing.sm }}>Unplanned</AppText>
              {forecast ? <WeekWeatherBadge forecast={forecast} temperatureUnit={temperatureUnit} /> : null}
            </View>
            <View style={{ alignItems: 'center', height: 32, justifyContent: 'center', width: 32 }}>
              <AppIcon color={theme.colors.subtleText} name="add" size={18} />
            </View>
          </View>
        </PressableScale>
      </Link>
    );
  }

  // Project Swiss ER06: a 'week' detailContext carries no actions (see
  // lib/look-detail-actions.ts) — it exists only so Tier Detail can show
  // the planned day's own label, since this screen is otherwise generic
  // across every origin that reaches it.
  const detailHref = buildTierHref(
    assignment.recommendation.tier,
    assignment.requestId,
    assignment.input,
    assignment.recommendation,
    { source: 'week', dayLabel: day.dayLabel },
  );
  // Project Swiss Round 3 (ER05, naming/provenance): was
  // buildAnchorFirstOutfitHeadline, which checks the anchor garment's own
  // name BEFORE the outfit's real editorial title — so a planned day
  // showed "Taupe suit" (the starting piece) instead of the outfit's own
  // name ("Sophisticated layers"), confirmed by screenshot against the
  // exact same outfit shown correctly on Home/Looks/this day's own detail
  // screen. buildOutfitHeadline is the canonical builder every other
  // outfit surface already uses (Home, Looks, Tier Detail, Results) —
  // this was the one remaining caller of the legacy anchor-first builder.
  const editorialTitle = buildOutfitHeadline(assignment.recommendation);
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
          scaleOnPress={false}
          accessibilityRole="link"
          accessibilityLabel={`${day.dayLabel}, ${editorialTitle}`}
          accessibilityHint="Activate to view details. Long press for more actions."
          onLongPress={() => setMenuVisible(true)}
          style={weekRowDividerStyle(theme.colors.border)}>
          <View style={[WEEK_DAY_ROW_STYLE, { minHeight: PLANNED_ROW_MIN_HEIGHT, paddingVertical: spacing.md }]}>
            <View style={WEEK_DATE_COLUMN_WRAPPER_STYLE}>
              <WeekDateColumn dayKey={day.dayKey} />
            </View>

            <View style={WEEK_CONTENT_COLUMN_STYLE}>
              <AppText variant="itemTitle" numberOfLines={2} style={{ marginBottom: 2 }}>{editorialTitle}</AppText>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <AppText variant="metadata" tone="muted" style={{ marginRight: spacing.sm }}>{formatTierLabel(assignment.recommendation.tier)}</AppText>
                {forecast ? <WeekWeatherBadge forecast={forecast} temperatureUnit={temperatureUnit} /> : null}
              </View>
              {wearConfirmation ? (
                <View style={{ marginTop: 4 }}>
                  <WeekWearStatusRow
                    resolution={wearResolution}
                    fastPathEligible={wearConfirmation.fastPathEligible}
                    isBusy={wearConfirmation.isConfirming}
                    onConfirmUnchanged={wearConfirmation.onConfirmUnchanged}
                    onOpenChecklist={wearConfirmation.onOpenChecklist}
                    onDecline={wearConfirmation.onDecline}
                    onReopenChecklist={wearConfirmation.onReopenChecklist}
                  />
                </View>
              ) : null}
            </View>

            <View style={WEEK_TRAILING_COLUMN_STYLE}>
              {/* A single column wrapper as the trailing region's one direct child —
                  WEEK_TRAILING_COLUMN_STYLE itself (row-direction) is never touched;
                  the thumbnail and the confirm/ellipsis row stack INSIDE this one
                  child, mirroring the date column's own existing numeral-over-weekday
                  stacking precedent, per ROTATION_INTERACTION_SPEC.md §1+2. */}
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

                {/* Explicit marginRight on the first child, never `gap` — CLAUDE.md's
                    Week section rules `gap` out near this row's own layout history
                    (a real, on-device-reported Yoga/gap discrepancy), so new
                    composition here stays on the same explicit-margin discipline
                    even though this particular row isn't one of the four pinned
                    week-row-styles.ts constants. */}
                <View style={{ alignItems: 'center', flexDirection: 'row', marginTop: spacing.xs }}>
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
      </Link>

      {menuVisible ? (
        <WeekDayActionsSheet title={day.dayLabel} actions={actions} onClose={() => setMenuVisible(false)} />
      ) : null}
    </>
  );
}

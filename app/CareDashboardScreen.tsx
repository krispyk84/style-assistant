import { useState } from 'react';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { View } from 'react-native';

import { WeekDayActionsSheet, type WeekDayAction } from '@/components/cards/week-day-actions-sheet';
import { ClosetPickerModal } from '@/components/closet/closet-picker-modal';
import { GarmentCategoryIllustration } from '@/components/outfit-anatomy/GarmentCategoryIllustration';
import { AppIcon } from '@/components/ui/app-icon';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { EmptyState } from '@/components/ui/empty-state';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { ScreenHeader } from '@/components/ui/screen-header';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { resolveGarmentIllustrationKey } from '@/lib/garment-illustration';
import { useCareDashboard, type CareDashboardNeedsAttentionRow, type CareDashboardActiveTaskRow, type CareDashboardAwayRow } from './useCareDashboard';
import { useCarePreferences, buildCareScheduleSummary, formatNextPickupDate } from './(app)/useCarePreferences';
import type { CareMethod } from '@/domain/closet/garment-care-defaults';
import type { ClosetItem } from '@/types/closet';

const TASK_TYPE_LABELS: Record<CareMethod, string> = {
  'home-laundry': 'Home laundering',
  'home-steam': 'Steam / Styler',
  'professional-press': 'Professional pressing',
  'professional-dry-clean': 'Dry cleaning',
  'air-out': 'Air out / inspect',
  none: 'No automatic care',
};

function GarmentThumbnail({ item }: { item: { uploadedImageUrl?: string | null; sketchImageUrl?: string | null; category: string; title: string } }) {
  const { theme } = useTheme();
  const imageUrl = item.uploadedImageUrl ?? item.sketchImageUrl ?? null;
  return (
    <View style={{ alignItems: 'center', aspectRatio: 1, backgroundColor: imageUrl ? theme.colors.card : theme.colors.subtleSurface, borderRadius: radius.sm, justifyContent: 'center', overflow: 'hidden', width: 44 }}>
      {imageUrl ? (
        <Image source={{ uri: imageUrl }} contentFit="contain" style={{ height: '100%', width: '100%' }} accessibilityLabel={item.title} />
      ) : (
        <View style={{ width: '56%', aspectRatio: 1 }}>
          <GarmentCategoryIllustration category={resolveGarmentIllustrationKey({ matchedClosetItem: null, name: item.title, label: item.category })} color={theme.colors.subtleText} />
        </View>
      )}
    </View>
  );
}

export function CareDashboardScreen() {
  const { theme } = useTheme();
  const dashboard = useCareDashboard();
  const care = useCarePreferences();
  const [menuTarget, setMenuTarget] = useState<{ title: string; actions: WeekDayAction[] } | null>(null);
  const [addToCarePickerOpen, setAddToCarePickerOpen] = useState(false);

  function openNeedsAttentionMenu(row: CareDashboardNeedsAttentionRow) {
    setMenuTarget({
      title: row.item.title,
      actions: [
        { key: 'add', label: `Add to care — ${TASK_TYPE_LABELS[row.effectiveMethod]}`, icon: 'add-circle', onPress: () => void dashboard.handleAddToCare(row.item.id, row.effectiveMethod) },
      ],
    });
  }

  function openActiveTaskMenu(row: CareDashboardActiveTaskRow) {
    const actions: WeekDayAction[] = [
      { key: 'complete', label: 'Mark as done', icon: 'check-circle', onPress: () => void dashboard.handleComplete(row.task.id) },
      { key: 'skip', label: 'Skip this step', icon: 'close', onPress: () => void dashboard.handleSkip(row.task.id) },
      { key: 'postpone', label: 'Postpone', icon: 'clock', onPress: () => void dashboard.handlePostpone(row.task.id) },
      { key: 'cancel', label: 'Cancel', icon: 'trash', destructive: true, onPress: () => void dashboard.handleCancel(row.task.id) },
    ];
    setMenuTarget({ title: row.item.title, actions });
  }

  // Project Swiss ER07 (Round 3): the top-level "Add to care" action —
  // any garment, not just one the system already flagged. Reuses the
  // existing ClosetPickerModal (New Style Brief / Check Piece's own
  // picker) and the same WeekDayActionsSheet confirmation the
  // Needs-attention rows already use, rather than a second picker/sheet.
  function handlePickItemToCare(item: ClosetItem) {
    setAddToCarePickerOpen(false);
    const method = dashboard.resolveMethodForItem(item);
    setMenuTarget({
      title: item.title,
      actions: [
        { key: 'add', label: `Add to care — ${TASK_TYPE_LABELS[method]}`, icon: 'add-circle', onPress: () => void dashboard.handleAddToCare(item.id, method) },
      ],
    });
  }

  const hasAnything = dashboard.needsAttention.length > 0 || dashboard.activeTasks.length > 0 || dashboard.pendingBatches.length > 0 || dashboard.awayForCare.length > 0;
  const unscheduledQueuedCount = dashboard.activeTasks.filter((r) => r.task.status === 'queued' && !r.task.professionalCareBatchId).length;
  const careScheduleSummary = buildCareScheduleSummary({
    schedule: care.schedule,
    weekdayLabel: care.weekdayLabel,
    returnOffsetDays: care.returnOffsetDays,
    returnTime: care.returnTime,
  });

  return (
    <AppScreen
      scrollable
      footer={
        unscheduledQueuedCount > 0 ? (
          <PrimaryButton label="Schedule a pickup" onPress={() => router.push('/care-pickup-prepare' as never)} />
        ) : undefined
      }>
      <View style={{ gap: spacing.lg }}>
        <ScreenHeader
          title="Care"
          showBack
          rightAction={
            <PressableScale
              scaleOnPress={false}
              accessibilityRole="button"
              accessibilityLabel="Add to care"
              hitSlop={12}
              onPress={() => setAddToCarePickerOpen(true)}>
              <AppIcon color={theme.colors.text} name="add-circle" size={22} />
            </PressableScale>
          }
        />

        {/* Project Swiss ER07 (Round 3): a combined schedule summary when
            one exists (same sentence Settings shows — one source, read
            here too), or direct access to configure one when it doesn't —
            never a dead end requiring the user to already know to go to
            Settings. Never auto-configures anything; this is read-only
            plus a link. */}
        {careScheduleSummary ? (
          <View style={{ gap: 2 }}>
            <AppText variant="secondaryBody">{careScheduleSummary}</AppText>
            {care.nextPickupDate ? (
              <AppText variant="metadata" tone="muted">Next pickup: {formatNextPickupDate(care.nextPickupDate)}</AppText>
            ) : null}
          </View>
        ) : (
          <PressableScale
            scaleOnPress={false}
            accessibilityRole="button"
            accessibilityLabel="Set up a pickup schedule"
            onPress={() => router.push('/settings' as never)}
            style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs }}>
            <AppText variant="link">Set up a pickup schedule</AppText>
            <AppIcon name="chevron-right" color={theme.colors.text} size={12} />
          </PressableScale>
        )}

        {dashboard.isLoading ? (
          <View style={{ gap: spacing.sm }}>
            <SkeletonBlock width="100%" height={56} borderRadius={radius.sm} />
            <SkeletonBlock width="100%" height={56} borderRadius={radius.sm} />
            <SkeletonBlock width="100%" height={56} borderRadius={radius.sm} />
          </View>
        ) : !hasAnything ? (
          // Project Swiss ER07 (Round 3): an intentional empty state, not a
          // bare sentence — states plainly that nothing is OUTSTANDING
          // (never "everything is clean" — garments with no recorded wear
          // history stay distinct, domain/closet/garment-availability.ts's
          // unknown-historical-care state, never collapsed into this) and
          // offers the one real action available from here.
          <EmptyState
            title="Nothing needs care right now"
            message="No outstanding care tasks, and nothing is away for professional care."
            actionLabel="Add to care"
            onAction={() => setAddToCarePickerOpen(true)}
          />
        ) : (
          <View style={{ gap: spacing.xl }}>
            {dashboard.awayForCare.length > 0 ? (
              <View style={{ gap: spacing.xs }}>
                <AppText variant="sectionHeading">Away for professional care</AppText>
                <View>
                  {dashboard.awayForCare.map((row, index) => (
                    <View
                      key={row.item.id}
                      style={{ alignItems: 'center', borderTopColor: theme.colors.border, borderTopWidth: index === 0 ? 0 : 1, flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm }}>
                      <GarmentThumbnail item={row.item} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <AppText variant="label">{row.item.title}</AppText>
                        <AppText variant="metadata" tone="muted">{row.captionLine}</AppText>
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {dashboard.pendingBatches.length > 0 ? (
              <View style={{ gap: spacing.xs }}>
                <AppText variant="sectionHeading">At the cleaner</AppText>
                <View>
                  {dashboard.pendingBatches.map((batch, index) => (
                    <PressableScale
                      key={batch.id}
                      scaleOnPress={false}
                      accessibilityRole="button"
                      accessibilityLabel={`Batch picked up ${batch.pickupDate}`}
                      onPress={() => router.push({ pathname: '/care-batch-detail', params: { batchId: batch.id } } as never)}
                      style={{ borderTopColor: theme.colors.border, borderTopWidth: index === 0 ? 0 : 1, paddingVertical: spacing.sm }}>
                      <AppText variant="label">
                        {batch.status === 'draft' ? 'Draft pickup' : `Picked up ${batch.pickupDate} · back by ${batch.expectedReturnDate}`}
                      </AppText>
                      {batch.returnNote ? <AppText variant="metadata" tone="muted">{batch.returnNote}</AppText> : null}
                    </PressableScale>
                  ))}
                </View>
              </View>
            ) : null}

            {dashboard.needsAttention.length > 0 ? (
              <View style={{ gap: spacing.xs }}>
                <AppText variant="sectionHeading">Needs attention</AppText>
                <View>
                  {dashboard.needsAttention.map((row, index) => (
                    <PressableScale
                      key={row.item.id}
                      scaleOnPress={false}
                      accessibilityRole="button"
                      accessibilityLabel={`${row.item.title}, ${row.captionLine}`}
                      onPress={() => openNeedsAttentionMenu(row)}
                      style={{ alignItems: 'center', borderTopColor: theme.colors.border, borderTopWidth: index === 0 ? 0 : 1, flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm }}>
                      <GarmentThumbnail item={row.item} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <AppText variant="label">{row.item.title}</AppText>
                        <AppText variant="metadata" tone="muted">{row.captionLine}</AppText>
                      </View>
                    </PressableScale>
                  ))}
                </View>
              </View>
            ) : null}

            {dashboard.activeTasks.length > 0 ? (
              <View style={{ gap: spacing.xs }}>
                <AppText variant="sectionHeading">Active care</AppText>
                <View>
                  {dashboard.activeTasks.map((row, index) => (
                    <PressableScale
                      key={row.task.id}
                      scaleOnPress={false}
                      accessibilityRole="button"
                      accessibilityLabel={`${row.item.title}, ${TASK_TYPE_LABELS[row.task.taskType as CareMethod]}`}
                      onPress={() => openActiveTaskMenu(row)}
                      style={{ alignItems: 'center', borderTopColor: theme.colors.border, borderTopWidth: index === 0 ? 0 : 1, flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm }}>
                      <GarmentThumbnail item={row.item} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <AppText variant="label">{row.item.title}</AppText>
                        <AppText variant="metadata" tone="muted">
                          {TASK_TYPE_LABELS[row.task.taskType as CareMethod]}{row.task.professionalCareBatchId ? ' · at the cleaner' : ''}
                        </AppText>
                      </View>
                    </PressableScale>
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        )}
      </View>

      {menuTarget ? <WeekDayActionsSheet title={menuTarget.title} actions={menuTarget.actions} onClose={() => setMenuTarget(null)} /> : null}

      <ClosetPickerModal
        visible={addToCarePickerOpen}
        items={dashboard.allItems}
        onSelect={handlePickItemToCare}
        onClose={() => setAddToCarePickerOpen(false)}
      />
    </AppScreen>
  );
}

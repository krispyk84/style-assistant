import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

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
import { parseDayKey } from '@/lib/week-days';
import { useCareBatchDetail } from './useCareBatchDetail';

// ── Active dry-cleaning batch and expected return — Workstream C §9/§10 ──

function formatDate(dayKey: string): string {
  return parseDayKey(dayKey).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

const STATUS_LABELS: Record<string, string> = { queued: 'Queued', 'in-progress': 'In progress', done: 'Returned' };

export function CareBatchDetailScreen() {
  const { batchId } = useLocalSearchParams<{ batchId?: string }>();
  const detail = useCareBatchDetail(batchId);
  const { theme } = useTheme();
  const [choosingPartial, setChoosingPartial] = useState(false);
  const [partialSelection, setPartialSelection] = useState<Set<string>>(new Set());

  if (!batchId) return <EmptyState title="Batch not found" message="" />;

  function togglePartial(taskId: string) {
    setPartialSelection((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }

  const outstanding = detail.taskRows.filter((r) => r.task.status !== 'done');
  const isDraft = detail.batch?.status === 'draft';

  return (
    <AppScreen
      scrollable
      footer={
        !detail.isLoading && detail.batch && !isDraft && outstanding.length > 0 ? (
          choosingPartial ? (
            <PrimaryButton
              label={`Confirm ${partialSelection.size} returned`}
              disabled={partialSelection.size === 0}
              onPress={() => {
                void detail.markSomeReturned(Array.from(partialSelection)).then(() => {
                  setChoosingPartial(false);
                  setPartialSelection(new Set());
                });
              }}
            />
          ) : (
            <PrimaryButton label="Mark as returned" onPress={() => void detail.markAllReturned()} />
          )
        ) : undefined
      }>
      <View style={{ gap: spacing.lg }}>
        <ScreenHeader title="Pickup" showBack />

        {detail.isLoading ? (
          <SkeletonBlock width="100%" height={56} borderRadius={radius.sm} />
        ) : !detail.batch ? (
          <EmptyState title="Batch not found" message="" />
        ) : (
          <View style={{ gap: spacing.lg }}>
            <AppText variant="secondaryBody" tone="muted">
              {isDraft
                ? `Picked up ${formatDate(detail.batch.pickupDate)}`
                : `Picked up ${formatDate(detail.batch.pickupDate)} · back by ${formatDate(detail.batch.expectedReturnDate)}`}
            </AppText>
            {detail.batch.returnNote ? <AppText variant="secondaryBody" tone="muted">{detail.batch.returnNote}</AppText> : null}

            <View>
              {detail.taskRows.map((row, index) => (
                <View
                  key={row.task.id}
                  style={{ alignItems: 'center', borderTopColor: theme.colors.border, borderTopWidth: index === 0 ? 0 : 1, flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm }}>
                  {choosingPartial && row.task.status !== 'done' ? (
                    <PressableScale scaleOnPress={false} accessibilityRole="button" accessibilityLabel={`${row.item?.title ?? 'Item'}, toggle returned`} onPress={() => togglePartial(row.task.id)}>
                      <AppIcon name={partialSelection.has(row.task.id) ? 'check-circle' : 'circle'} size={20} color={partialSelection.has(row.task.id) ? theme.colors.text : theme.colors.subtleText} />
                    </PressableScale>
                  ) : null}
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText variant="label">{row.item?.title ?? 'Item'}</AppText>
                    <AppText variant="metadata" tone="muted">{STATUS_LABELS[row.task.status] ?? row.task.status}</AppText>
                  </View>
                </View>
              ))}
            </View>

            {!isDraft && outstanding.length > 0 && !choosingPartial ? (
              <PressableScale scaleOnPress={false} accessibilityRole="button" accessibilityLabel="Some items back" onPress={() => setChoosingPartial(true)}>
                <AppText variant="link">Only some items back</AppText>
              </PressableScale>
            ) : null}

            {!isDraft && !detail.batch.returnConfirmed && (detail.batch.status === 'returned' || detail.batch.status === 'delayed') ? (
              <PressableScale
                scaleOnPress={false}
                accessibilityRole="button"
                accessibilityLabel="Correct assumed return — still outstanding"
                onPress={() => void detail.correctReturn({ stillOutstanding: true })}>
                <AppText variant="link">This hasn&apos;t actually come back yet — correct it</AppText>
              </PressableScale>
            ) : null}
          </View>
        )}
      </View>
    </AppScreen>
  );
}

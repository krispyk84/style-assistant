import { useState } from 'react';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { View } from 'react-native';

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
import { useCarePickupPrepare, type CarePickupCandidateRow, type CarePickupDraftRow } from './useCarePickupPrepare';

// ── Prepare pickup checklist — Project Rotation Package 5, Workstream C ───
//
// Draft batch membership: add/remove freely, with NO effect on
// availability while drafting (enforced at the service layer — see
// care-service.ts's createDraftBatch/addGarmentToDraftBatch). The
// checklist-toggle visual language mirrors §1+2's wear-confirmation
// checklist and §8's own spec (filled/outline), not a new control.

function Thumbnail({ item }: { item: { uploadedImageUrl?: string | null; sketchImageUrl?: string | null; category: string; title: string } }) {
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

function ChecklistRow({ title, subtitle, checked, onToggle }: { title: string; subtitle: string; checked: boolean; onToggle: () => void; item: { uploadedImageUrl?: string | null; sketchImageUrl?: string | null; category: string } }) {
  const { theme } = useTheme();
  return (
    <PressableScale
      scaleOnPress={false}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${checked ? 'included in this pickup' : 'not included'}`}
      onPress={onToggle}
      style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm }}>
      <AppIcon name={checked ? 'check-circle' : 'circle'} size={20} color={checked ? theme.colors.text : theme.colors.subtleText} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="label">{title}</AppText>
        <AppText variant="metadata" tone="muted">{subtitle}</AppText>
      </View>
    </PressableScale>
  );
}

const TASK_TYPE_LABELS: Record<string, string> = { 'professional-press': 'Professional pressing', 'professional-dry-clean': 'Dry cleaning' };

export function CarePickupPrepareScreen() {
  const prepare = useCarePickupPrepare();
  const [confirmed, setConfirmed] = useState(false);

  async function handleConfirm() {
    const batchId = await prepare.confirmPickup();
    if (batchId) {
      setConfirmed(true);
      router.replace({ pathname: '/care-batch-detail', params: { batchId } } as never);
    }
  }

  return (
    <AppScreen
      scrollable
      footer={
        !prepare.isLoading && prepare.draftRows.length > 0 ? (
          <PrimaryButton label={`Confirm pickup — ${prepare.draftRows.length} item${prepare.draftRows.length === 1 ? '' : 's'}`} loading={prepare.isSubmitting || confirmed} onPress={() => void handleConfirm()} />
        ) : undefined
      }>
      <View style={{ gap: spacing.lg }}>
        <ScreenHeader title="Prepare pickup" showBack />

        {prepare.isLoading ? (
          <View style={{ gap: spacing.sm }}>
            <SkeletonBlock width="100%" height={56} borderRadius={radius.sm} />
            <SkeletonBlock width="100%" height={56} borderRadius={radius.sm} />
          </View>
        ) : prepare.draftRows.length === 0 && prepare.candidateRows.length === 0 ? (
          <EmptyState title="Nothing due for professional care" message="" />
        ) : (
          <View style={{ gap: spacing.xl }}>
            {prepare.draftRows.length > 0 ? (
              <View style={{ gap: spacing.xs }}>
                <AppText variant="sectionHeading">In this pickup</AppText>
                <View>
                  {prepare.draftRows.map((row: CarePickupDraftRow) => (
                    <View key={row.task.id} style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm }}>
                      <Thumbnail item={row.item} />
                      <View style={{ flex: 1 }}>
                        <ChecklistRow
                          title={row.item.title}
                          subtitle={TASK_TYPE_LABELS[row.task.taskType] ?? row.task.taskType}
                          checked
                          onToggle={() => void prepare.removeFromDraft(row)}
                          item={row.item}
                        />
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {prepare.candidateRows.length > 0 ? (
              <View style={{ gap: spacing.xs }}>
                <AppText variant="sectionHeading">Also due for care</AppText>
                <View>
                  {prepare.candidateRows.map((row: CarePickupCandidateRow) => (
                    <View key={row.item.id} style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm }}>
                      <Thumbnail item={row.item} />
                      <View style={{ flex: 1 }}>
                        <ChecklistRow
                          title={row.item.title}
                          subtitle={TASK_TYPE_LABELS[row.effectiveMethod] ?? row.effectiveMethod}
                          checked={false}
                          onToggle={() => void prepare.addToDraft(row)}
                          item={row.item}
                        />
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        )}
      </View>
    </AppScreen>
  );
}

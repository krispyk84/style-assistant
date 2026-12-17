import { View } from 'react-native';

import { GeneratedSketchPanel, type GeneratedSketchStatus } from '@/components/generated/GeneratedSketchPanel';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { formatShortDate } from '@/lib/garment-care/availability-captions';

// ── Project Rotation — Daily Cycle: next-morning wear-confirmation follow-up ──
//
// The brief's §4 restrained Swiss Editorial bottom sheet: yesterday's date,
// the outfit illustration, its title, and one plain question — "Did you
// wear this yesterday?" — with exactly three actions. Reuses the canonical
// GeneratedSketchPanel (never a bespoke image treatment) and the shared
// BottomSheetModal (safe-area/Dynamic-Island-correct, Reduce Motion aware,
// drag-to-dismiss) rather than a one-off presentation.

export type MorningWearReminderSheetProps = {
  visible: boolean;
  yesterdayDayKey: string;
  outfitTitle: string;
  sketchStatus?: GeneratedSketchStatus;
  sketchImageUrl?: string | null;
  onYes: () => void;
  onNo: () => void;
  onNotNow: () => void;
};

export function MorningWearReminderSheet({
  visible,
  yesterdayDayKey,
  outfitTitle,
  sketchStatus,
  sketchImageUrl,
  onYes,
  onNo,
  onNotNow,
}: MorningWearReminderSheetProps) {
  const { theme } = useTheme();

  return (
    <BottomSheetModal visible={visible} onClose={onNotNow} accessibilityLabel="Did you wear yesterday's planned outfit?">
      <View style={{ gap: spacing.lg, paddingBottom: spacing.xl, paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
        <View style={{ alignItems: 'center', gap: spacing.md }}>
          <View
            style={{
              aspectRatio: 3 / 4,
              backgroundColor: theme.colors.subtleSurface,
              borderRadius: radius.sm,
              overflow: 'hidden',
              width: 120,
            }}>
            <GeneratedSketchPanel
              mode="compact"
              status={sketchStatus}
              imageUrl={sketchImageUrl}
              aspectRatio={3 / 4}
              resizeMode="contain"
              imageAccessibilityLabel={outfitTitle}
            />
          </View>
          <View style={{ alignItems: 'center', gap: 2 }}>
            <AppText variant="metadata" tone="muted">{formatShortDate(yesterdayDayKey)}</AppText>
            <AppText variant="itemTitle" style={{ textAlign: 'center' }}>{outfitTitle}</AppText>
          </View>
          <AppText variant="secondaryBody" style={{ textAlign: 'center' }}>Did you wear this yesterday?</AppText>
        </View>

        <View style={{ gap: spacing.sm }}>
          <PrimaryButton label="Yes, I wore it" onPress={onYes} />
          <PrimaryButton label="No, I didn't" variant="secondary" onPress={onNo} />
          <PressableScale
            scaleOnPress={false}
            accessibilityRole="button"
            accessibilityLabel="Not now"
            onPress={onNotNow}
            style={{ alignItems: 'center', paddingVertical: spacing.sm }}>
            <AppText variant="label" tone="muted">Not now</AppText>
          </PressableScale>
        </View>
      </View>
    </BottomSheetModal>
  );
}

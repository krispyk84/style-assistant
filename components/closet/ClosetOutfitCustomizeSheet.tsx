import { useRef, useState } from 'react';
import { View } from 'react-native';

import { OutfitItemThumbnailRow } from '@/components/cards/OutfitItemThumbnailRow';
import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { motion, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { ClosetGeneratedOutfit } from '@/types/api';

const MAX_SWAP_SELECTION = 2;

// ── Customize look ───────────────────────────────────────────────────────────
//
// The Wardrobe Edit, Part VI: consolidates the previous per-card Add hat /
// Add bag / Generate Variants controls (which sat permanently visible on
// every card) into one contextual sheet, opened only when the user actually
// wants to change something. Guidance for the swap step is shown only once
// the user is actually in this sheet, not permanently under every outfit.
//
// Scoped to exactly what the existing generation architecture supports —
// hat/bag toggle (updateOutfitAccessories) and a 1-2 item swap
// (generateOutfitVariations), both already proven, zero new AI-call shapes
// introduced. A true "add any category" wardrobe browser would need new
// backend capability this pass didn't build — documented, not silently
// dropped.
//
// Presented through the shared BottomSheetModal (Phase 02A contract), which
// owns the motion tokens, Reduce Motion, drag-to-dismiss, safe-area insets
// and backdrop. The parent mounts this component only while the sheet is
// open and unmounts it in `onClose`, so the sheet keeps a local `visible`
// flag and reports `onClose` only from `onDismissed` — after the exit
// animation — rather than being torn down mid-slide (the
// WeekDayActionsSheet pattern). "Generate variants" stores its action and
// dismisses; the generation itself starts from `onDismissed`, after the
// sheet is fully gone.

type Props = {
  outfit: ClosetGeneratedOutfit;
  isUpdatingAccessories: boolean;
  onToggleHat: () => void;
  onToggleBag: () => void;
  onGenerateVariants: (selectedItemIds: string[]) => void;
  onClose: () => void;
};

export function ClosetOutfitCustomizeSheet({ outfit, isUpdatingAccessories, onToggleHat, onToggleBag, onGenerateVariants, onClose }: Props) {
  const { theme } = useTheme();
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [visible, setVisible] = useState(true);
  const pendingActionRef = useRef<(() => void) | null>(null);

  function handleDismissed() {
    const action = pendingActionRef.current;
    pendingActionRef.current = null;
    onClose();
    action?.();
  }

  function toggleItemSelected(itemId: string) {
    setSelectedItemIds((current) => {
      if (current.includes(itemId)) return current.filter((id) => id !== itemId);
      if (current.length >= MAX_SWAP_SELECTION) return current;
      return [...current, itemId];
    });
  }

  const hasHat = outfit.items.some((item) => item.category === 'Hat');
  const hasBag = outfit.items.some((item) => item.category === 'Bag');

  const toggleRowStyle = {
    alignItems: 'center' as const,
    borderTopColor: theme.colors.border,
    flexDirection: 'row' as const,
    gap: spacing.md,
    justifyContent: 'space-between' as const,
    paddingVertical: spacing.md,
  };

  return (
    <BottomSheetModal
      visible={visible}
      onClose={() => setVisible(false)}
      onDismissed={handleDismissed}
      maxHeight="85%"
      accessibilityLabel="Customize look">
      <View style={{ gap: spacing.lg, paddingBottom: spacing.xl, paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
        <AppText variant="itemTitle">Customize look.</AppText>

        <View>
          <PressableScale
            scaleOnPress={false}
            disabled={isUpdatingAccessories}
            accessibilityRole="button"
            accessibilityLabel="Hat"
            accessibilityState={{ disabled: isUpdatingAccessories, selected: hasHat }}
            onPress={onToggleHat}
            containerStyle={{ opacity: isUpdatingAccessories ? motion.press.opacityDisabled : 1 }}
            style={[toggleRowStyle, { borderTopWidth: 0 }]}>
            <AppText>Hat</AppText>
            <AppIcon color={hasHat ? theme.colors.accent : theme.colors.subtleText} name={hasHat ? 'check-circle' : 'add-circle'} size={20} />
          </PressableScale>
          <PressableScale
            scaleOnPress={false}
            disabled={isUpdatingAccessories}
            accessibilityRole="button"
            accessibilityLabel="Bag"
            accessibilityState={{ disabled: isUpdatingAccessories, selected: hasBag }}
            onPress={onToggleBag}
            containerStyle={{ opacity: isUpdatingAccessories ? motion.press.opacityDisabled : 1 }}
            style={[toggleRowStyle, { borderTopWidth: 1 }]}>
            <AppText>Bag</AppText>
            <AppIcon color={hasBag ? theme.colors.accent : theme.colors.subtleText} name={hasBag ? 'check-circle' : 'add-circle'} size={20} />
          </PressableScale>
        </View>

        <View style={{ gap: spacing.sm }}>
          <AppText variant="secondaryBody" tone="muted">
            {selectedItemIds.length === 0
              ? 'Tap 1-2 pieces to swap — everything else in this outfit stays the same.'
              : `Swapping ${selectedItemIds.length} piece${selectedItemIds.length === 1 ? '' : 's'} — the rest stays the same.`}
          </AppText>
          <OutfitItemThumbnailRow
            items={outfit.items.map((item) => ({ id: item.id, title: item.title, imageUrl: item.sketchImageUrl ?? item.uploadedImageUrl }))}
            selectedItemIds={selectedItemIds}
            onToggleSelect={toggleItemSelected}
          />
          <PrimaryButton
            label="Generate variants"
            variant="secondary"
            disabled={selectedItemIds.length === 0}
            onPress={() => {
              if (!visible || pendingActionRef.current) return;
              pendingActionRef.current = () => onGenerateVariants(selectedItemIds);
              setVisible(false);
            }}
          />
        </View>
      </View>
    </BottomSheetModal>
  );
}

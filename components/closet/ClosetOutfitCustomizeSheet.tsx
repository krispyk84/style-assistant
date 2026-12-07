import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, PanResponder, Pressable, View } from 'react-native';

import { OutfitItemThumbnailRow } from '@/components/cards/OutfitItemThumbnailRow';
import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PrimaryButton } from '@/components/ui/primary-button';
import { radius, spacing } from '@/constants/theme';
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
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(400)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(backdropOpacity, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.timing(sheetTranslateY, { toValue: 0, duration: 280, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function dismiss(after?: () => void) {
    Animated.parallel([
      Animated.timing(backdropOpacity, { toValue: 0, duration: 150, useNativeDriver: true }),
      Animated.timing(sheetTranslateY, { toValue: 400, duration: 200, useNativeDriver: true }),
    ]).start(() => {
      onClose();
      after?.();
    });
  }

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gs) => gs.dy > 8 && gs.dy > Math.abs(gs.dx),
      onPanResponderMove: (_, gs) => {
        if (gs.dy > 0) sheetTranslateY.setValue(gs.dy);
      },
      onPanResponderRelease: (_, gs) => {
        if (gs.dy > 60 || gs.vy > 0.5) dismiss();
        else Animated.spring(sheetTranslateY, { toValue: 0, useNativeDriver: true }).start();
      },
    }),
  ).current;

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
    paddingVertical: spacing.sm + 2,
  };

  return (
    <Modal animationType="none" transparent visible onRequestClose={() => dismiss()}>
      <Pressable accessibilityLabel="Dismiss" style={{ bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 }} onPress={() => dismiss()}>
        <Animated.View style={{ backgroundColor: theme.colors.overlay, bottom: 0, left: 0, opacity: backdropOpacity, position: 'absolute', right: 0, top: 0 }} />
      </Pressable>

      <Animated.View
        style={{
          backgroundColor: theme.colors.surface,
          borderTopLeftRadius: radius.lg,
          borderTopRightRadius: radius.lg,
          bottom: 0,
          left: 0,
          maxHeight: '85%',
          position: 'absolute',
          right: 0,
          transform: [{ translateY: sheetTranslateY }],
        }}>
        <View {...panResponder.panHandlers} style={{ alignItems: 'center', paddingBottom: spacing.sm, paddingTop: spacing.md }}>
          <View style={{ backgroundColor: theme.colors.border, borderRadius: radius.pill, height: 4, width: 40 }} />
        </View>

        <View style={{ gap: spacing.lg, paddingBottom: spacing.xl, paddingHorizontal: spacing.lg }}>
          <AppText variant="itemTitle">Customize look.</AppText>

          <View>
            <Pressable disabled={isUpdatingAccessories} onPress={onToggleHat} style={[toggleRowStyle, { borderTopWidth: 0, opacity: isUpdatingAccessories ? 0.5 : 1 }]}>
              <AppText>Hat</AppText>
              <AppIcon color={hasHat ? theme.colors.accent : theme.colors.subtleText} name={hasHat ? 'check-circle' : 'add-circle'} size={20} />
            </Pressable>
            <Pressable disabled={isUpdatingAccessories} onPress={onToggleBag} style={[toggleRowStyle, { borderTopWidth: 1, opacity: isUpdatingAccessories ? 0.5 : 1 }]}>
              <AppText>Bag</AppText>
              <AppIcon color={hasBag ? theme.colors.accent : theme.colors.subtleText} name={hasBag ? 'check-circle' : 'add-circle'} size={20} />
            </Pressable>
          </View>

          <View style={{ gap: spacing.sm }}>
            <AppText tone="muted" style={{ fontSize: 13 }}>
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
              onPress={() => dismiss(() => onGenerateVariants(selectedItemIds))}
            />
          </View>
        </View>
      </Animated.View>
    </Modal>
  );
}

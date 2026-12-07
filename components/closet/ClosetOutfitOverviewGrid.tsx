import { useEffect, useRef } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, View } from 'react-native';

import { Image } from 'expo-image';
import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { ClosetGeneratedOutfit } from '@/types/api';

// ── Collection overview ──────────────────────────────────────────────────────
//
// The Wardrobe Edit, Part IV.12: a two-column grid of the whole batch at a
// glance — reuses the already-generated images (or, while pending, a
// VestureOrbit placeholder) and existing titles; introduces no new AI call
// of any kind. Tapping a completed outfit returns to that exact look in the
// swipeable lookbook; a failed one gets a discreet retry.

type Props = {
  outfits: ClosetGeneratedOutfit[];
  onSelect: (index: number) => void;
  onRetry: (outfit: ClosetGeneratedOutfit) => void;
  onClose: () => void;
};

export function ClosetOutfitOverviewGrid({ outfits, onSelect, onRetry, onClose }: Props) {
  const { theme } = useTheme();
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 200, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function dismiss() {
    Animated.timing(opacity, { toValue: 0, duration: 150, useNativeDriver: true }).start(onClose);
  }

  return (
    <Modal animationType="none" transparent visible onRequestClose={dismiss}>
      <Animated.View style={{ backgroundColor: theme.colors.background, flex: 1, opacity }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.md }}>
          <AppText variant="itemTitle">The collection.</AppText>
          <Pressable hitSlop={8} onPress={dismiss}>
            <AppIcon color={theme.colors.mutedText} name="close" size={22} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl, paddingHorizontal: spacing.lg }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
            {outfits.map((outfit, index) => {
              return (
                <Pressable
                  key={outfit.id}
                  onPress={() => {
                    if (outfit.sketchStatus === 'failed') return;
                    dismiss();
                    onSelect(index);
                  }}
                  style={{ gap: spacing.xs, width: '48%' }}>
                  <View
                    style={{
                      alignItems: 'center',
                      aspectRatio: 3 / 4,
                      backgroundColor: theme.colors.subtleSurface,
                      borderRadius: radius.sm,
                      justifyContent: 'center',
                      overflow: 'hidden',
                    }}>
                    {outfit.sketchStatus === 'ready' && outfit.sketchImageUrl ? (
                      <Image contentFit="contain" source={{ uri: outfit.sketchImageUrl }} style={{ height: '100%', width: '100%' }} accessibilityLabel={outfit.title} />
                    ) : outfit.sketchStatus === 'failed' ? (
                      <Pressable
                        onPress={() => onRetry(outfit)}
                        style={{ alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md }}>
                        <AppIcon color={theme.colors.subtleText} name="refresh" size={20} />
                        <AppText tone="muted" style={{ fontSize: 11, textAlign: 'center' }}>Tap to retry</AppText>
                      </Pressable>
                    ) : (
                      <VestureOrbit size="small" />
                    )}
                  </View>
                  <View style={{ flexDirection: 'row', gap: 4 }}>
                    <AppText tone="muted" style={{ fontSize: 11 }}>{String(index + 1).padStart(2, '0')}</AppText>
                    <AppText numberOfLines={1} style={{ flex: 1, fontSize: 13 }}>{outfit.title}</AppText>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

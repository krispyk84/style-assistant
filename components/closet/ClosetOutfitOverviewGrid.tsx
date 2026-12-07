import { useEffect, useRef } from 'react';
import { Animated, Easing, Modal, ScrollView, View } from 'react-native';

import { Image } from 'expo-image';
import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { motion, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { ClosetGeneratedOutfit } from '@/types/api';

// ── Collection overview ──────────────────────────────────────────────────────
//
// The Wardrobe Edit, Part IV.12: a two-column grid of the whole batch at a
// glance — reuses the already-generated images (or, while pending, a
// VestureOrbit placeholder) and existing titles; introduces no new AI call
// of any kind. Tapping a completed outfit returns to that exact look in the
// swipeable lookbook; a failed one gets a discreet retry.
//
// The grid is explicit paired rows (02C fix for a live defect: the old
// `flexWrap: 'wrap'` + 16pt gap + 48%-wide tiles overflowed on every
// iPhone narrower than 440pt, so each tile rendered alone with the other
// half of the screen empty — see docs/phase-02a-interaction-contracts.md
// Pass 5 addendum). Full-screen presentation is deliberate (not a short
// decision); the header's fixed `paddingTop` (no nested SafeAreaProvider)
// is a known gap for the surface migration, not fixed here.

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
    Animated.timing(opacity, { toValue: 1, duration: motion.duration.crossfade, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function dismiss() {
    Animated.timing(opacity, { toValue: 0, duration: motion.duration.crossfade, useNativeDriver: true }).start(onClose);
  }

  const rows: ClosetGeneratedOutfit[][] = [];
  for (let i = 0; i < outfits.length; i += 2) rows.push(outfits.slice(i, i + 2));

  return (
    <Modal animationType="none" transparent visible onRequestClose={dismiss}>
      <Animated.View style={{ backgroundColor: theme.colors.background, flex: 1, opacity }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.md }}>
          <AppText variant="itemTitle">The collection.</AppText>
          <PressableScale scaleOnPress={false} accessibilityRole="button" accessibilityLabel="Close" hitSlop={11} onPress={dismiss}>
            <AppIcon color={theme.colors.mutedText} name="close" size={22} />
          </PressableScale>
        </View>

        <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl, paddingHorizontal: spacing.lg }}>
          <View style={{ gap: spacing.md }}>
            {rows.map((row, rowIdx) => (
              <View key={rowIdx} style={{ flexDirection: 'row', gap: spacing.md }}>
                {row.map((outfit, colIdx) => {
                  const index = rowIdx * 2 + colIdx;
                  return (
                    <PressableScale
                      key={outfit.id}
                      onPress={() => {
                        if (outfit.sketchStatus === 'failed') return;
                        dismiss();
                        onSelect(index);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={outfit.title}
                      containerStyle={{ flex: 1 }}
                      style={{ gap: spacing.xs }}>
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
                          <PressableScale
                            scaleOnPress={false}
                            onPress={() => onRetry(outfit)}
                            accessibilityRole="button"
                            accessibilityLabel="Retry generating this outfit"
                            style={{ alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md }}>
                            <AppIcon color={theme.colors.subtleText} name="refresh" size={20} />
                            <AppText variant="caption" tone="muted" style={{ textAlign: 'center' }}>Tap to retry</AppText>
                          </PressableScale>
                        ) : (
                          <VestureOrbit size="small" />
                        )}
                      </View>
                      <View style={{ flexDirection: 'row', gap: 4 }}>
                        <AppText variant="caption" tone="muted">{String(index + 1).padStart(2, '0')}</AppText>
                        <AppText variant="label" numberOfLines={1} style={{ flex: 1 }}>{outfit.title}</AppText>
                      </View>
                    </PressableScale>
                  );
                })}
                {row.length < 2 ? <View style={{ flex: 1 }} /> : null}
              </View>
            ))}
          </View>
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

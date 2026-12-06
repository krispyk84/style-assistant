import { useEffect, useRef } from 'react';
import { Animated, Easing, Modal, Pressable, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { resolveOutfitColorHex } from '@/lib/outfit-color-swatch';
import type { AnatomyPiece } from '@/lib/outfit-anatomy';

// ── A minimal detail view for a suggested (not-owned) piece ─────────────────
//
// DESIGN.md's "The Anatomy of a Look" section: "For suggested pieces that do
// not correspond to an owned wardrobe item, present an appropriate
// contextual detail experience using the information already available."
// Shows only what the recommendation itself actually carries (name,
// category, color) — never a fabricated brand, material, or price. Does not
// create a wardrobe record; that stays an explicit, separate user action.

type Props = {
  piece: AnatomyPiece;
  onClose: () => void;
};

export function SuggestedPieceSheet({ piece, onClose }: Props) {
  const { theme } = useTheme();
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(300)).current;
  const swatchHex = resolveOutfitColorHex(piece.colorName);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(backdropOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.timing(sheetTranslateY, { toValue: 0, duration: 280, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function dismiss() {
    Animated.parallel([
      Animated.timing(backdropOpacity, { toValue: 0, duration: 160, useNativeDriver: true }),
      Animated.timing(sheetTranslateY, { toValue: 300, duration: 220, useNativeDriver: true }),
    ]).start(onClose);
  }

  return (
    <Modal animationType="none" transparent visible onRequestClose={dismiss}>
      <Pressable style={{ flex: 1 }} onPress={dismiss}>
        <Animated.View style={{ backgroundColor: theme.colors.overlay, bottom: 0, left: 0, opacity: backdropOpacity, position: 'absolute', right: 0, top: 0 }} />
      </Pressable>
      <Animated.View
        style={{
          backgroundColor: theme.colors.surface,
          borderTopLeftRadius: radius.lg,
          borderTopRightRadius: radius.lg,
          bottom: 0,
          left: 0,
          paddingBottom: spacing.xxl,
          position: 'absolute',
          right: 0,
          transform: [{ translateY: sheetTranslateY }],
        }}>
        <View style={{ alignItems: 'center', paddingTop: spacing.md }}>
          <View style={{ backgroundColor: theme.colors.border, borderRadius: radius.pill, height: 4, width: 40 }} />
        </View>

        <View style={{ gap: spacing.lg, padding: spacing.lg }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <AppText variant="eyebrow" style={{ color: theme.colors.mutedText, letterSpacing: 1.6 }}>
              {piece.label}
            </AppText>
            <Pressable hitSlop={8} onPress={dismiss}>
              <AppIcon color={theme.colors.mutedText} name="close" size={20} />
            </Pressable>
          </View>

          <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm }}>
            {swatchHex ? (
              <View style={{ backgroundColor: swatchHex, borderColor: theme.colors.border, borderRadius: 6, borderWidth: 1, height: 20, width: 20 }} />
            ) : null}
            <AppText variant="itemTitle" style={{ flex: 1 }}>{piece.name}</AppText>
          </View>

          <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs }}>
            <AppIcon color={theme.colors.subtleText} name="sparkles" size={14} />
            <AppText tone="muted" style={{ fontSize: 13 }}>
              Suggested piece — not currently in your closet.
            </AppText>
          </View>
        </View>
      </Animated.View>
    </Modal>
  );
}

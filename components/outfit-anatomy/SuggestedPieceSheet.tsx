import { useState } from 'react';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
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

// Presented through the shared BottomSheetModal (Phase 02A): it now gets the
// motion tokens, Reduce Motion, drag-to-dismiss and the home-indicator inset
// instead of its own hand-rolled Modal. The parent mounts this component only
// while a piece is selected and unmounts it in `onClose`, so the sheet keeps a
// local `visible` flag and reports `onClose` only from `onDismissed` — after
// the exit animation — rather than being torn down mid-slide.
export function SuggestedPieceSheet({ piece, onClose }: Props) {
  const { theme } = useTheme();
  const [visible, setVisible] = useState(true);
  const swatchHex = resolveOutfitColorHex(piece.colorName);
  const dismiss = () => setVisible(false);

  return (
    <BottomSheetModal visible={visible} onClose={dismiss} onDismissed={onClose} accessibilityLabel={piece.name}>
      <View style={{ gap: spacing.lg, paddingBottom: spacing.xl, paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <AppText variant="eyebrow" style={{ color: theme.colors.mutedText }}>
            {piece.label}
          </AppText>
          <PressableScale scaleOnPress={false} accessibilityLabel="Close" accessibilityRole="button" hitSlop={12} onPress={dismiss}>
            <AppIcon color={theme.colors.mutedText} name="close" size={20} />
          </PressableScale>
        </View>

        <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm }}>
          {swatchHex ? (
            <View style={{ backgroundColor: swatchHex, borderColor: theme.colors.border, borderRadius: radius.sm, borderWidth: 1, height: 20, width: 20 }} />
          ) : null}
          <AppText variant="itemTitle" style={{ flex: 1 }}>{piece.name}</AppText>
        </View>

        <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.xs }}>
          <AppIcon color={theme.colors.subtleText} name="sparkles" size={14} />
          <AppText variant="secondaryBody" tone="muted">
            Suggested piece — not currently in your closet.
          </AppText>
        </View>
      </View>
    </BottomSheetModal>
  );
}

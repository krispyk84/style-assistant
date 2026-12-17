import { useMemo, useState } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { ClosetPickerModal } from '@/components/closet/closet-picker-modal';
import { PiecesGrid } from '@/components/outfit-anatomy/PiecesGrid';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { ScreenHeader } from '@/components/ui/screen-header';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { buildAnatomyPieces } from '@/lib/outfit-anatomy';
import type { LabeledPiece } from '@/lib/outfit-piece-display';
import { roleForLabel } from '@/lib/wear-tracking/week-wear-confirmation';
import type { ClosetItem } from '@/types/closet';

// ── "I wore this differently…" — the exception-path checklist ──────────────
//
// ROTATION_INTERACTION_SPEC.md §1+2's Actual Outfit Confirmation Checklist.
// Reuses PiecesGrid (never a second card/grid system) and the existing
// ClosetPickerModal for substitution/addition — never a second picker.
// Every piece starts checked (the common case is "wore almost everything,
// one thing changed"); unmatched pieces can't be meaningfully checked in a
// way that produces a wear record (no closet identity to log), so only
// pieces with a resolved closetItemId are ever included at commit time —
// toggling an unmatched tile is purely cosmetic and never fabricates a
// wear record for a garment the user doesn't own.

export type WearConfirmationChecklistProps = {
  visible: boolean;
  dayLabel: string;
  outfitLabel: string;
  initialPieces: LabeledPiece[];
  closetItems: ClosetItem[];
  onClose: () => void;
  /** Receives the final item list (already filtered to resolved closet items) for the caller to persist via confirmPlannedDay. */
  onConfirm: (items: { closetItemId: string; role: ReturnType<typeof roleForLabel>; wasPlanned: boolean }[]) => Promise<void>;
};

export function WearConfirmationChecklist({
  visible,
  dayLabel,
  outfitLabel,
  initialPieces,
  closetItems,
  onClose,
  onConfirm,
}: WearConfirmationChecklistProps) {
  const { theme } = useTheme();
  const [pieces, setPieces] = useState<LabeledPiece[]>(initialPieces);
  const [substitutedIndices, setSubstitutedIndices] = useState<Set<number>>(new Set());
  const [wornIndices, setWornIndices] = useState<Set<number>>(
    () => new Set(initialPieces.map((_, i) => i).filter((i) => initialPieces[i]!.matchedClosetItem != null)),
  );
  const [pickerTarget, setPickerTarget] = useState<{ mode: 'swap'; index: number } | { mode: 'add' } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const anatomyPieces = useMemo(() => buildAnatomyPieces(pieces), [pieces]);
  const wornPieceIds = useMemo(() => new Set(Array.from(wornIndices).map((i) => anatomyPieces[i]?.key).filter((k): k is string => Boolean(k))), [wornIndices, anatomyPieces]);

  function toggleWornByKey(key: string) {
    const index = anatomyPieces.findIndex((p) => p.key === key);
    if (index < 0) return;
    setWornIndices((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  function handlePickerSelect(item: ClosetItem) {
    if (!pickerTarget) return;
    const newPiece: LabeledPiece = { label: pickerTarget.mode === 'swap' ? pieces[pickerTarget.index]!.label : `Additional piece`, value: item.title, matchedClosetItem: item, confidencePercent: 100 };
    if (pickerTarget.mode === 'swap') {
      const index = pickerTarget.index;
      setPieces((prev) => prev.map((p, i) => (i === index ? newPiece : p)));
      setSubstitutedIndices((prev) => new Set(prev).add(index));
      setWornIndices((prev) => new Set(prev).add(index));
    } else {
      setPieces((prev) => {
        const nextIndex = prev.length;
        setSubstitutedIndices((s) => new Set(s).add(nextIndex));
        setWornIndices((w) => new Set(w).add(nextIndex));
        return [...prev, newPiece];
      });
    }
    setPickerTarget(null);
  }

  async function handleConfirm() {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const items = Array.from(wornIndices)
        .map((index) => ({ index, piece: pieces[index] }))
        .filter((entry): entry is { index: number; piece: LabeledPiece & { matchedClosetItem: NonNullable<LabeledPiece['matchedClosetItem']> } } => Boolean(entry.piece?.matchedClosetItem))
        .map(({ index, piece }) => ({ closetItemId: piece.matchedClosetItem.id, role: roleForLabel(piece.label, piece.isAnchor), wasPlanned: !substitutedIndices.has(index) }));
      await onConfirm(items);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Modal animationType="slide" transparent={false} visible={visible} onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top', 'left', 'right', 'bottom']}>
          <View style={{ flex: 1, paddingHorizontal: spacing.lg }}>
            <ScreenHeader showBack onBack={onClose} />
            <ScrollView contentContainerStyle={{ gap: spacing.lg, paddingBottom: spacing.xxl }} showsVerticalScrollIndicator={false}>
              <View style={{ gap: spacing.xs }}>
                <AppText variant="pageTitle">What did you wear?</AppText>
                <AppText variant="secondaryBody" tone="muted">{dayLabel} · {outfitLabel}</AppText>
                <AppText variant="secondaryBody">Confirm the pieces you wore.</AppText>
              </View>

              <PiecesGrid pieces={pieces} wearConfirmation={{ wornPieceIds, onToggleWorn: toggleWornByKey }} />

              <View style={{ gap: spacing.sm }}>
                {anatomyPieces.map((piece, index) =>
                  !wornPieceIds.has(piece.key) ? (
                    <PressableScale
                      key={piece.key}
                      scaleOnPress={false}
                      accessibilityRole="button"
                      accessibilityLabel={`Swap ${piece.displayName} for what you wore`}
                      onPress={() => setPickerTarget({ mode: 'swap', index })}>
                      <AppText variant="link">Swap &quot;{piece.displayName}&quot; for what you wore</AppText>
                    </PressableScale>
                  ) : null,
                )}
                <PressableScale
                  scaleOnPress={false}
                  accessibilityRole="button"
                  accessibilityLabel="Add another piece you wore"
                  onPress={() => setPickerTarget({ mode: 'add' })}>
                  <AppText variant="link">Add another piece</AppText>
                </PressableScale>
              </View>
            </ScrollView>

            <View style={{ paddingBottom: spacing.lg, paddingTop: spacing.sm }}>
              <PrimaryButton label="Log outfit" loading={isSubmitting} onPress={() => void handleConfirm()} />
            </View>
          </View>
        </SafeAreaView>
      </SafeAreaProvider>

      {/* Presented as its own native Modal already — ClosetPickerModal's own BottomSheetModal nests correctly inside this Modal's tree, same as every other sheet-over-full-screen-Modal pattern in this codebase. */}
      <ClosetPickerModal visible={pickerTarget != null} items={closetItems} onSelect={handlePickerSelect} onClose={() => setPickerTarget(null)} />
    </Modal>
  );
}

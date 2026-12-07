import { useState } from 'react';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// ── A generic single-select bottom sheet ────────────────────────────────────
//
// Replaces a horizontally-scrolling pill row with a tappable property row
// (PropertyRow) + this sheet — DESIGN.md's wardrobe capture/detail
// redesign. A plain hairline-divided list, no per-row card, no pill
// geometry.
//
// Presented through the shared BottomSheetModal (02C: the hand-rolled
// Modal/Animated/PanResponder version had hardcoded 180/280/150/200ms
// durations, a quad easing, a bouncy snap-back spring, no nested
// SafeAreaProvider and no Reduce Motion handling). The parent mounts this
// component only while a sheet is open and unmounts it in `onClose`, so
// the sheet keeps a local `visible` flag and reports `onClose` only from
// `onDismissed` — after the exit animation — rather than being torn down
// mid-slide (the SuggestedPieceSheet pattern).

export type SelectionSheetOption<T extends string> = { value: T; label: string };

type Props<T extends string> = {
  title: string;
  options: readonly SelectionSheetOption<T>[];
  value: T | undefined;
  /** Tapping the already-selected option clears it (toggle-off) — matches the prior pill-picker's behavior. */
  onSelect: (value: T | undefined) => void;
  onClose: () => void;
};

export function SelectionSheet<T extends string>({ title, options, value, onSelect, onClose }: Props<T>) {
  const { theme } = useTheme();
  const [visible, setVisible] = useState(true);

  function select(next: T) {
    onSelect(next === value ? undefined : next);
    setVisible(false);
  }

  return (
    <BottomSheetModal visible={visible} onClose={() => setVisible(false)} onDismissed={onClose} accessibilityLabel={title}>
      <View style={{ paddingBottom: spacing.xl, paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
        <AppText variant="itemTitle">{title}</AppText>
        <View style={{ marginTop: spacing.sm }}>
          {options.map((option, index) => {
            const selected = option.value === value;
            return (
              // Opacity-only press feedback: a list row must not change size
              // on press, and there is no pill to slide.
              <PressableScale
                key={option.value}
                scaleOnPress={false}
                accessibilityRole="button"
                accessibilityLabel={option.label}
                accessibilityState={{ selected }}
                onPress={() => select(option.value)}
                style={{
                  alignItems: 'center',
                  borderTopColor: theme.colors.border,
                  borderTopWidth: index === 0 ? 0 : 1,
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  paddingVertical: spacing.md,
                }}>
                <AppText>{option.label}</AppText>
                {selected ? <AppIcon color={theme.colors.accent} name="check" size={18} /> : null}
              </PressableScale>
            );
          })}
        </View>
      </View>
    </BottomSheetModal>
  );
}

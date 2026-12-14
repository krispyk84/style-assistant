// Generation confirmation sheet — D01's conditional confirmation (Project
// Swiss Package 02, #47). Mounted by a creation surface ONLY when
// `evaluateGenerationTriggers` (lib/generation-commitment.ts) returns at
// least one of Karim's three approved triggers; with no trigger, the
// inline summary + the primary action is the whole boundary and this
// sheet never appears.
//
// SelectionSheet/WeekDayActionsSheet pattern: the parent mounts this only
// while open and unmounts it in `onClose`; the sheet keeps a local
// `visible` flag and reports `onClose` only from `onDismissed`. Confirm
// stores its action and dismisses — the submission runs from
// `onDismissed`, after the sheet is fully gone, so a navigation never
// races a still-presented native Modal. Cancel, a backdrop tap or a drag
// down dismisses with NO pending action: nothing is submitted. A repeated
// tap on Confirm is ignored once the first is recorded.
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PrimaryButton } from '@/components/ui/primary-button';
import { spacing } from '@/constants/theme';
import { describeGenerationTrigger, type GenerationTrigger } from '@/lib/generation-commitment';

type Props = {
  /** The inline summary of the pending request (what + how many). */
  summary: string;
  /** The approved triggers that made this confirmation necessary. */
  triggers: GenerationTrigger[];
  /** The confirm label — the same words as the surface's primary action. */
  confirmLabel: string;
  /** Runs after the sheet has fully dismissed, only if the user confirmed. */
  onConfirm: () => void;
  /** Always runs once the sheet has dismissed (confirmed or not). */
  onClose: () => void;
};

export function GenerationConfirmSheet({ summary, triggers, confirmLabel, onConfirm, onClose }: Props) {
  const [visible, setVisible] = useState(true);
  const confirmedRef = useRef(false);

  function handleDismissed() {
    const confirmed = confirmedRef.current;
    onClose();
    if (confirmed) onConfirm();
  }

  function handleConfirm() {
    if (!visible || confirmedRef.current) return;
    confirmedRef.current = true;
    setVisible(false);
  }

  return (
    <BottomSheetModal
      visible={visible}
      onClose={() => setVisible(false)}
      onDismissed={handleDismissed}
      accessibilityLabel="Confirm request">
      <View style={{ gap: spacing.lg, paddingBottom: spacing.xl, paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
        <View style={{ gap: spacing.sm }}>
          <AppText variant="itemTitle">Before we start.</AppText>
          <AppText>{summary}</AppText>
          {triggers.map((trigger) => (
            <AppText key={trigger} variant="secondaryBody" tone="muted">
              {describeGenerationTrigger(trigger)}
            </AppText>
          ))}
        </View>
        <View style={{ gap: spacing.sm }}>
          <PrimaryButton label={confirmLabel} onPress={handleConfirm} />
          <PrimaryButton label="Keep editing" variant="secondary" onPress={() => setVisible(false)} />
        </View>
      </View>
    </BottomSheetModal>
  );
}

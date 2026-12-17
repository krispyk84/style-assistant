import { useState } from 'react';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { useTheme } from '@/contexts/theme-context';
import { WeekDayActionsSheet, type WeekDayAction } from './week-day-actions-sheet';

// ── Project Rotation — Daily Cycle: inline wear confirmation ────────────────
//
// The brief's §1 requirement, verbatim: a prominent but restrained TEXT
// action beneath the planned outfit's title/metadata (never buried in the
// ellipsis menu, never requiring Outfit Details), using Vesture's one
// signature Swiss Vermilion accent (`theme.colors.brandAccent`) — an
// explicit, deliberately-authorized exception to DESIGN.md's otherwise
// restrictive "needs a specific, visually-justified reason" accent rule,
// since the brief itself names this exact application.
//
// Reuses the existing WeekDayActionsSheet (the same sheet the ellipsis
// menu already presents) for the actual yes/different/no decision and for
// reopening an already-resolved day, rather than inventing a second sheet
// component — "comfortably tappable" is satisfied by the row itself being
// a full PressableScale, not a tiny icon target.

export type WeekWearResolution = 'unresolved' | 'confirmed' | 'declined';

export type WeekWearStatusRowProps = {
  resolution: WeekWearResolution;
  fastPathEligible: boolean;
  isBusy: boolean;
  onConfirmUnchanged: () => void;
  onOpenChecklist: () => void;
  onDecline: () => void;
  /** Reopens an already-confirmed/declined day's checklist, prefilled with what was actually logged — "the user must be able to reopen and correct that day's wear record." */
  onReopenChecklist: () => void;
};

export function WeekWearStatusRow({
  resolution,
  fastPathEligible,
  isBusy,
  onConfirmUnchanged,
  onOpenChecklist,
  onDecline,
  onReopenChecklist,
}: WeekWearStatusRowProps) {
  const { theme } = useTheme();
  const [sheet, setSheet] = useState<{ title: string; actions: WeekDayAction[] } | null>(null);

  function openUnresolvedSheet() {
    const actions: WeekDayAction[] = [
      ...(fastPathEligible ? [{ key: 'yes-as-planned', label: 'Yes, exactly as planned', icon: 'check-circle' as const, onPress: onConfirmUnchanged }] : []),
      { key: 'yes-different', label: 'Yes, but something was different', icon: 'swap' as const, onPress: onOpenChecklist },
      { key: 'no', label: "No, I didn't wear this", icon: 'close' as const, onPress: onDecline },
    ];
    setSheet({ title: 'Did you wear this?', actions });
  }

  function openConfirmedSheet() {
    setSheet({
      title: 'Worn',
      actions: [
        { key: 'edit', label: 'Edit what you wore', icon: 'swap', onPress: onReopenChecklist },
        { key: 'not-worn', label: 'Mark as not worn instead', icon: 'close', onPress: onDecline },
      ],
    });
  }

  function openDeclinedSheet() {
    setSheet({
      title: 'Not worn',
      actions: [{ key: 'after-all', label: 'I did wear this after all', icon: 'check-circle', onPress: onOpenChecklist }],
    });
  }

  return (
    <View>
      {resolution === 'unresolved' ? (
        <PressableScale
          scaleOnPress={false}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Did you wear this outfit?"
          accessibilityState={{ busy: isBusy }}
          onPress={(event) => {
            event.stopPropagation();
            openUnresolvedSheet();
          }}
          style={{ alignSelf: 'flex-start', paddingVertical: 2 }}>
          <AppText variant="label" style={{ color: theme.colors.brandAccent }}>Did you wear this?</AppText>
        </PressableScale>
      ) : null}

      {resolution === 'confirmed' ? (
        <PressableScale
          scaleOnPress={false}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Worn. Activate to edit what you wore."
          onPress={(event) => {
            event.stopPropagation();
            openConfirmedSheet();
          }}
          style={{ alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 4, paddingVertical: 2 }}>
          <AppIcon name="check-circle" size={13} color={theme.colors.mutedText} />
          <AppText variant="metadata" tone="muted">Worn</AppText>
        </PressableScale>
      ) : null}

      {resolution === 'declined' ? (
        <PressableScale
          scaleOnPress={false}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Not worn. Activate to correct this."
          onPress={(event) => {
            event.stopPropagation();
            openDeclinedSheet();
          }}
          style={{ alignSelf: 'flex-start', paddingVertical: 2 }}>
          <AppText variant="metadata" tone="muted">Not worn</AppText>
        </PressableScale>
      ) : null}

      {sheet ? <WeekDayActionsSheet title={sheet.title} actions={sheet.actions} onClose={() => setSheet(null)} /> : null}
    </View>
  );
}

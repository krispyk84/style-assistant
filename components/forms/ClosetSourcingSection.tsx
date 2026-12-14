import { useState } from 'react';
import { Switch, View } from 'react-native';

import { WardrobePickerSheet } from '@/components/closet/WardrobePickerSheet';
import { WardrobeSelector } from '@/components/closet/WardrobeSelector';
import { AppText } from '@/components/ui/app-text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useWardrobes } from '@/hooks/use-wardrobes';
import type { ClosetSourcingState } from '@/lib/generation-commitment';

// ── Your wardrobe. — closet sourcing, shared by Style a piece and Ask a
// stylist (Project Swiss Package 03, #52 / #55).
//
// D03's governing principle: the user always knows whether Vesture is
// dressing them from their wardrobe or recommending additional pieces. So
// this section is never silent about it:
//
// - closet ready → the "Use only pieces I own" switch, a sentence stating
//   the current effect either way, and (only while on) the wardrobe scope
//   row — All my closet or a named wardrobe, the same generation-scope
//   picker Build from closet uses (sourcing rows + counts only, #48);
// - closet below the readiness threshold → no switch (closet-only is
//   effectively off), and the `note` saying so;
// - closet still loading → nothing yet (no claim either way).
//
// Opening the picker or flipping the switch only changes local form state:
// configuring never starts AI activity and never changes membership.

type Props = {
  sourcing: ClosetSourcingState;
  closetOnly: boolean;
  onToggleClosetOnly: () => void;
  /** Wardrobe scope — null for All my closet. */
  collectionId: string | null;
  onSelectCollection: (collectionId: string | null) => void;
};

export function ClosetSourcingSection({ sourcing, closetOnly, onToggleClosetOnly, collectionId, onSelectCollection }: Props) {
  const { theme } = useTheme();
  const { wardrobes, isLoading: wardrobesLoading } = useWardrobes();
  const [pickerVisible, setPickerVisible] = useState(false);

  if (!sourcing.showToggle && !sourcing.note) return null;

  return (
    <View style={{ gap: spacing.md }}>
      <AppText variant="sectionHeading">Your wardrobe.</AppText>
      {sourcing.showToggle ? (
        <>
          <View style={{ gap: spacing.xs }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <AppText style={{ flex: 1, paddingRight: spacing.md }}>Use only pieces I own</AppText>
              <Switch
                accessibilityLabel="Use only pieces I own"
                onValueChange={onToggleClosetOnly}
                trackColor={{ false: theme.colors.border, true: theme.colors.accent }}
                value={closetOnly}
              />
            </View>
            <AppText variant="secondaryBody" tone="muted" testID="closet-sourcing-state">
              {closetOnly ? 'Everything added to your starting piece comes from your closet.' : "Looks may include pieces you don't own."}
            </AppText>
          </View>
          {closetOnly ? (
            <WardrobeSelector
              label="Use pieces from"
              value={collectionId}
              wardrobes={wardrobes}
              isLoading={wardrobesLoading}
              onPress={() => setPickerVisible(true)}
            />
          ) : null}
        </>
      ) : (
        <AppText variant="secondaryBody" tone="muted" testID="closet-sourcing-state">
          {sourcing.note}
        </AppText>
      )}
      {pickerVisible ? (
        <WardrobePickerSheet
          mode="browse"
          value={collectionId}
          onSelect={(id) => onSelectCollection(id)}
          onClose={() => setPickerVisible(false)}
          purpose="generation-scope"
        />
      ) : null}
    </View>
  );
}

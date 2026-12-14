// Wardrobe picker sheet (C02) — single-select, following the
// SelectionSheet pattern (BottomSheetModal, hairline-divided rows,
// checkmark on the selected row, local `visible` flag, `onClose` only
// from `onDismissed`).
//
// Two modes:
// - `browse`: picks the wardrobe the Closet is scoped to. "All my closet"
//   is the first row (value null).
// - `bulk-target`: picks the wardrobe a bulk assignment targets. "All my
//   closet" is not a target, so it is hidden.
//
// "New wardrobe" expands an inline create row; the created wardrobe is
// selected immediately. "Manage wardrobes" hands off to the parent, which
// swaps this sheet for the manager sheet.
//
// Purpose (Project Swiss Package 02, #48): `purpose="generation-scope"` is
// the sourcing-only selector the creation flows (Build from closet, Style a
// piece) use — which pieces a request draws from, with counts, and NO
// management rows ("New wardrobe" / "Manage wardrobes" are management, not
// a sourcing choice). The default, `purpose="manage"`, is today's behaviour
// unchanged: Closet and Trips (`TripModeScreen`, an unreviewed surface)
// pass no `purpose` and keep both rows. Management stays fully reachable
// from Closet.
import { useState } from 'react';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { TextInput } from '@/components/ui/text-input';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useWardrobes } from '@/hooks/use-wardrobes';

type Props = {
  mode: 'browse' | 'bulk-target';
  /** Selected wardrobe id, or null for All my closet (browse mode only). */
  value: string | null;
  onSelect: (collectionId: string | null) => void;
  onClose: () => void;
  /** Open the manager sheet (create/rename/delete). The parent swaps sheets. Unused for `generation-scope`. */
  onManageWardrobes?: () => void;
  /**
   * `manage` (default) keeps the "New wardrobe" / "Manage wardrobes" rows.
   * `generation-scope` shows sourcing options only (#48) — creation flows
   * opt in; every other consumer keeps the default.
   */
  purpose?: 'manage' | 'generation-scope';
  /**
   * Project Swiss Package 05 (#30), opt-in: the inline "New wardrobe" field
   * drops the "Business wardrobe" example placeholder, matching the
   * curated manager sheet. The Closet passes `curated`; every other
   * consumer (Trips included) keeps the legacy default unchanged.
   */
  variant?: 'legacy' | 'curated';
};

function memberLabel(count: number): string {
  return count === 1 ? '1 piece' : `${count} pieces`;
}

export function WardrobePickerSheet({ mode, value, onSelect, onClose, onManageWardrobes, purpose = 'manage', variant = 'legacy' }: Props) {
  const showManagement = purpose === 'manage';
  const { theme } = useTheme();
  const { wardrobes, create } = useWardrobes();
  const [visible, setVisible] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  function select(next: string | null) {
    onSelect(next);
    setVisible(false);
  }

  async function createAndSelect() {
    setCreateError(null);
    setIsCreating(true);
    try {
      const created = await create(newName);
      setNewName('');
      setCreating(false);
      select(created.id);
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : 'Could not create that wardrobe.');
    } finally {
      setIsCreating(false);
    }
  }

  const rows: { id: string | null; label: string; detail: string | null; selected: boolean }[] = [];
  if (mode === 'browse') {
    rows.push({ id: null, label: 'All my closet', detail: null, selected: value === null });
  }
  for (const wardrobe of wardrobes) {
    rows.push({
      id: wardrobe.id,
      label: wardrobe.name,
      detail: memberLabel(wardrobe.memberCount),
      selected: value === wardrobe.id,
    });
  }

  return (
    <BottomSheetModal
      visible={visible}
      onClose={() => setVisible(false)}
      onDismissed={onClose}
      accessibilityLabel={mode === 'browse' ? 'Choose wardrobe' : 'Choose wardrobe to add to'}>
      <View style={{ paddingBottom: spacing.xl, paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
        <AppText variant="itemTitle">{mode === 'browse' ? 'Wardrobes' : 'Add to wardrobe'}</AppText>
        <View style={{ marginTop: spacing.sm }}>
          {rows.map((row, index) => (
            <PressableScale
              key={row.id ?? 'all'}
              scaleOnPress={false}
              accessibilityRole="button"
              accessibilityLabel={row.label}
              accessibilityState={{ selected: row.selected }}
              onPress={() => select(row.id)}
              style={{
                alignItems: 'center',
                borderTopColor: theme.colors.border,
                borderTopWidth: index === 0 ? 0 : 1,
                flexDirection: 'row',
                justifyContent: 'space-between',
                paddingVertical: spacing.md,
              }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, flex: 1 }}>
                <AppText>{row.label}</AppText>
                {row.detail ? (
                  <AppText variant="secondaryBody" tone="muted">
                    {row.detail}
                  </AppText>
                ) : null}
              </View>
              {row.selected ? <AppIcon color={theme.colors.accent} name="check" size={18} /> : null}
            </PressableScale>
          ))}
        </View>

        {!showManagement ? null : creating ? (
          <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
            <TextInput
              label="New wardrobe"
              placeholder={variant === 'curated' ? undefined : 'Business wardrobe'}
              testID="wardrobe-picker-new-name"
              value={newName}
              onChangeText={(text) => {
                setNewName(text);
                setCreateError(null);
              }}
              error={createError ?? undefined}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={() => void createAndSelect()}
            />
            <PrimaryButton label="Create wardrobe" onPress={() => void createAndSelect()} loading={isCreating} disabled={newName.trim().length === 0} testID="wardrobe-picker-create" />
          </View>
        ) : (
          <View style={{ marginTop: spacing.md }}>
            <PressableScale
              scaleOnPress={false}
              accessibilityRole="button"
              accessibilityLabel="New wardrobe"
              onPress={() => setCreating(true)}
              style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm }}>
              <AppIcon color={theme.colors.accent} name="add" size={18} />
              <AppText style={{ color: theme.colors.accent }}>New wardrobe</AppText>
            </PressableScale>
            <PressableScale
              scaleOnPress={false}
              accessibilityRole="button"
              accessibilityLabel="Manage wardrobes"
              onPress={() => {
                onManageWardrobes?.();
                setVisible(false);
              }}
              style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm }}>
              <AppIcon color={theme.colors.text} name="pencil" size={18} />
              <AppText>Manage wardrobes</AppText>
            </PressableScale>
          </View>
        )}
      </View>
    </BottomSheetModal>
  );
}

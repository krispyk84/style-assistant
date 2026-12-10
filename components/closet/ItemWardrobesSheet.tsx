// Per-item wardrobe membership sheet (C02) — multi-select toggle rows
// for one garment, following the SelectionSheet pattern
// (BottomSheetModal, hairline-divided rows, checkmark on member rows,
// local `visible` flag, `onClose` only from `onDismissed`).
//
// A garment may belong to several wardrobes. Toggling a row adds/removes
// the item immediately (the service is idempotent, so a double-tap
// cannot create a duplicate membership). "New wardrobe" creates one and
// adds this item to it in the same step.
import { useEffect, useState } from 'react';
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
  itemId: string;
  itemTitle: string;
  onClose: () => void;
};

export function ItemWardrobesSheet({ itemId, itemTitle, onClose }: Props) {
  const { theme } = useTheme();
  const { wardrobes, getWardrobesForItem, addMembers, removeMembers, create } = useWardrobes();
  const [visible, setVisible] = useState(true);
  const [memberIds, setMemberIds] = useState<Set<string> | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getWardrobesForItem(itemId)
      .then((found) => {
        if (!cancelled) setMemberIds(new Set(found.map((w) => w.id)));
      })
      .catch(() => {
        if (!cancelled) setMemberIds(new Set());
      });
    return () => {
      cancelled = true;
    };
  }, [getWardrobesForItem, itemId]);

  async function toggle(wardrobeId: string, isMember: boolean) {
    setError(null);
    // Optimistic: flip the checkmark immediately, roll back on failure.
    setMemberIds((prev) => {
      const next = new Set(prev ?? []);
      if (isMember) next.delete(wardrobeId);
      else next.add(wardrobeId);
      return next;
    });
    try {
      if (isMember) await removeMembers(wardrobeId, [itemId]);
      else await addMembers(wardrobeId, [itemId]);
    } catch (e) {
      setMemberIds((prev) => {
        const next = new Set(prev ?? []);
        if (isMember) next.add(wardrobeId);
        else next.delete(wardrobeId);
        return next;
      });
      setError(e instanceof Error ? e.message : 'Could not update that wardrobe.');
    }
  }

  async function createAndAdd() {
    setError(null);
    setIsCreating(true);
    try {
      const created = await create(newName);
      await addMembers(created.id, [itemId]);
      setMemberIds((prev) => new Set(prev ?? []).add(created.id));
      setNewName('');
      setCreating(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create that wardrobe.');
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <BottomSheetModal visible={visible} onClose={() => setVisible(false)} onDismissed={onClose} accessibilityLabel={`Wardrobes for ${itemTitle}`}>
      <View style={{ paddingBottom: spacing.xl, paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
        <AppText variant="itemTitle">Wardrobes</AppText>
        <AppText variant="secondaryBody" tone="muted">
          {itemTitle}
        </AppText>
        <View style={{ marginTop: spacing.sm }}>
          {wardrobes.length === 0 ? (
            <AppText tone="muted">No wardrobes yet. Create one below to file this piece away.</AppText>
          ) : (
            wardrobes.map((wardrobe, index) => {
              const isMember = memberIds?.has(wardrobe.id) ?? false;
              return (
                <PressableScale
                  key={wardrobe.id}
                  scaleOnPress={false}
                  accessibilityRole="button"
                  accessibilityLabel={`${wardrobe.name}, ${isMember ? 'in wardrobe' : 'not in wardrobe'}`}
                  accessibilityState={{ selected: isMember }}
                  onPress={() => void toggle(wardrobe.id, isMember)}
                  style={{
                    alignItems: 'center',
                    borderTopColor: theme.colors.border,
                    borderTopWidth: index === 0 ? 0 : 1,
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    paddingVertical: spacing.md,
                  }}>
                  <AppText>{wardrobe.name}</AppText>
                  {isMember ? <AppIcon color={theme.colors.accent} name="check" size={18} /> : null}
                </PressableScale>
              );
            })
          )}
        </View>
        {error ? (
          <AppText variant="secondaryBody" style={{ color: theme.colors.danger }}>
            {error}
          </AppText>
        ) : null}
        {creating ? (
          <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
            <TextInput
              label="New wardrobe"
              placeholder="Business wardrobe"
              value={newName}
              onChangeText={(text) => {
                setNewName(text);
                setError(null);
              }}
              error={error ?? undefined}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={() => void createAndAdd()}
            />
            <PrimaryButton label="Create and add" onPress={() => void createAndAdd()} loading={isCreating} disabled={newName.trim().length === 0} />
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
          </View>
        )}
      </View>
    </BottomSheetModal>
  );
}

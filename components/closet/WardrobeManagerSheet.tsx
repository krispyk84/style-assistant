// Wardrobe manager sheet (C02) — create / rename / delete, following
// the SelectionSheet pattern (BottomSheetModal, hairline-divided rows,
// local `visible` flag, `onClose` only from `onDismissed`).
//
// Delete is destructive-adjacent (memberships go, garments stay) and
// always confirms through the native Alert dialog per the app's
// confirmation pattern — never a bare destructive button. Rename edits
// inline in the row; the service's user-facing name errors render
// through the shared TextInput error slot.
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { TextInput } from '@/components/ui/text-input';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useWardrobes, type WardrobeCollection } from '@/hooks/use-wardrobes';

type Props = {
  onClose: () => void;
};

function memberLabel(count: number): string {
  return count === 1 ? '1 piece' : `${count} pieces`;
}

function ManagerRow({
  wardrobe,
  onRename,
  onDelete,
}: {
  wardrobe: WardrobeCollection;
  onRename: (id: string, name: string) => Promise<unknown>;
  onDelete: (wardrobe: WardrobeCollection) => void;
}) {
  const { theme } = useTheme();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(wardrobe.name);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function save() {
    setError(null);
    setIsSaving(true);
    try {
      await onRename(wardrobe.id, name);
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not rename that wardrobe.');
    } finally {
      setIsSaving(false);
    }
  }

  if (editing) {
    return (
      <View style={{ gap: spacing.sm, paddingVertical: spacing.md }}>
        <TextInput
          label="Wardrobe name"
          value={name}
          onChangeText={(text) => {
            setName(text);
            setError(null);
          }}
          error={error ?? undefined}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={() => void save()}
        />
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <PrimaryButton label="Save" onPress={() => void save()} loading={isSaving} disabled={name.trim().length === 0} />
          <PrimaryButton
            label="Cancel"
            variant="secondary"
            onPress={() => {
              setName(wardrobe.name);
              setError(null);
              setEditing(false);
            }}
          />
        </View>
      </View>
    );
  }

  return (
    <View
      style={{
        alignItems: 'center',
        borderTopColor: theme.colors.border,
        borderTopWidth: 1,
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: spacing.md,
      }}>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm }}>
        <AppText>{wardrobe.name}</AppText>
        <AppText variant="secondaryBody" tone="muted">
          {memberLabel(wardrobe.memberCount)}
        </AppText>
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <PressableScale
          scaleOnPress={false}
          accessibilityRole="button"
          accessibilityLabel={`Rename ${wardrobe.name}`}
          onPress={() => setEditing(true)}
          hitSlop={13}>
          <AppIcon color={theme.colors.text} name="pencil" size={18} />
        </PressableScale>
        <PressableScale
          scaleOnPress={false}
          accessibilityRole="button"
          accessibilityLabel={`Delete ${wardrobe.name}`}
          onPress={() => onDelete(wardrobe)}
          hitSlop={13}>
          <AppIcon color={theme.colors.danger} name="trash" size={18} />
        </PressableScale>
      </View>
    </View>
  );
}

export function WardrobeManagerSheet({ onClose }: Props) {
  const { wardrobes, create, rename, remove } = useWardrobes();
  const [visible, setVisible] = useState(true);
  const [newName, setNewName] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  async function createWardrobe() {
    setCreateError(null);
    setIsCreating(true);
    try {
      await create(newName);
      setNewName('');
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : 'Could not create that wardrobe.');
    } finally {
      setIsCreating(false);
    }
  }

  function confirmDelete(wardrobe: WardrobeCollection) {
    Alert.alert(
      `Delete “${wardrobe.name}”?`,
      'The wardrobe goes away, but the garments in it stay in your closet.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => void remove(wardrobe.id).catch(() => {}),
        },
      ],
    );
  }

  return (
    <BottomSheetModal visible={visible} onClose={() => setVisible(false)} onDismissed={onClose} accessibilityLabel="Manage wardrobes">
      <View style={{ paddingBottom: spacing.xl, paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
        <AppText variant="itemTitle">Manage wardrobes</AppText>
        <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
          <TextInput
            label="New wardrobe"
            placeholder="Business wardrobe"
            testID="wardrobe-manager-new-name"
            value={newName}
            onChangeText={(text) => {
              setNewName(text);
              setCreateError(null);
            }}
            error={createError ?? undefined}
            returnKeyType="done"
            onSubmitEditing={() => void createWardrobe()}
          />
          <PrimaryButton label="Create wardrobe" onPress={() => void createWardrobe()} loading={isCreating} disabled={newName.trim().length === 0} testID="wardrobe-manager-create" />
        </View>
        <View style={{ marginTop: spacing.md }}>
          {wardrobes.length === 0 ? (
            <AppText tone="muted">No wardrobes yet. Create one above to start grouping pieces.</AppText>
          ) : (
            wardrobes.map((wardrobe) => (
              <ManagerRow key={wardrobe.id} wardrobe={wardrobe} onRename={rename} onDelete={confirmDelete} />
            ))
          )}
        </View>
        <View style={{ marginTop: spacing.sm }}>
          <AppText variant="secondaryBody" tone="muted">
            Deleting a wardrobe never deletes garments.
          </AppText>
        </View>
      </View>
    </BottomSheetModal>
  );
}

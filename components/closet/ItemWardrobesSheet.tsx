// Per-item wardrobe membership sheet (C02, D05) — multi-select rows for
// one garment, following the SelectionSheet pattern (BottomSheetModal,
// hairline-divided rows, local `visible` flag, `onClose` only from
// `onDismissed`).
//
// D05 (Project Swiss Package 02, #42/#35): membership is a TEMPORARY
// selection. The sheet first loads and shows the item's saved membership
// (rows stay non-interactive until it has), rows then toggle a pending
// checkmark (a changed row says "Adding" / "Removing"), a single Done
// commits exactly the difference, and Cancel / backdrop / drag-down
// discards it with no writes. A garment may belong to several wardrobes;
// membership never duplicates the garment.
//
// "New wardrobe" creates the wardrobe (an explicit, separate action with
// its own button) and pre-selects it — the item itself is only added on
// Done, like any other pending change.
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { TextInput } from '@/components/ui/text-input';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useWardrobes } from '@/hooks/use-wardrobes';
import {
  computeMembershipChanges,
  membershipChangeLabel,
  togglePendingMembership,
} from '@/lib/wardrobes/membership-selection';

type Props = {
  itemId: string;
  itemTitle: string;
  onClose: () => void;
};

export function ItemWardrobesSheet({ itemId, itemTitle, onClose }: Props) {
  const { theme } = useTheme();
  const { wardrobes, getWardrobesForItem, addMembers, removeMembers, create } = useWardrobes();
  const [visible, setVisible] = useState(true);
  // Saved membership (null until loaded) and the temporary selection.
  const [committedIds, setCommittedIds] = useState<Set<string> | null>(null);
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);
  const commitLockRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    getWardrobesForItem(itemId)
      .then((found) => {
        if (cancelled) return;
        const ids = new Set(found.map((w) => w.id));
        setCommittedIds(ids);
        setPendingIds(new Set(ids));
      })
      .catch(() => {
        if (cancelled) return;
        setCommittedIds(new Set());
        setPendingIds(new Set());
      });
    return () => {
      cancelled = true;
    };
  }, [getWardrobesForItem, itemId]);

  const isLoaded = committedIds !== null;

  function toggle(wardrobeId: string) {
    if (!isLoaded || isCommitting) return;
    setError(null);
    setPendingIds((prev) => togglePendingMembership(prev, wardrobeId));
  }

  // Cancel, a backdrop tap or a drag-down: dismiss with no writes. Ignored
  // mid-commit so a half-finished Done can't be mistaken for a cancel.
  function dismiss() {
    if (commitLockRef.current) return;
    setVisible(false);
  }

  async function commit() {
    if (!committedIds || commitLockRef.current) return;
    const { toAdd, toRemove } = computeMembershipChanges(committedIds, pendingIds);
    if (toAdd.length === 0 && toRemove.length === 0) {
      setVisible(false);
      return;
    }
    commitLockRef.current = true;
    setIsCommitting(true);
    setError(null);
    try {
      for (const wardrobeId of toAdd) await addMembers(wardrobeId, [itemId]);
      for (const wardrobeId of toRemove) await removeMembers(wardrobeId, [itemId]);
      commitLockRef.current = false;
      setIsCommitting(false);
      setVisible(false);
    } catch (e) {
      // Some writes may have landed: re-read the saved state so a retry of
      // Done commits only what is still outstanding. The selection stays.
      try {
        const found = await getWardrobesForItem(itemId);
        setCommittedIds(new Set(found.map((w) => w.id)));
      } catch {
        // Keep the previous saved state; the error below still shows.
      }
      setError(e instanceof Error ? e.message : 'Could not update wardrobes.');
      commitLockRef.current = false;
      setIsCommitting(false);
    }
  }

  async function createWardrobe() {
    setError(null);
    setIsCreating(true);
    try {
      const created = await create(newName);
      // Pre-select it; the item is only added on Done.
      setPendingIds((prev) => new Set(prev).add(created.id));
      setNewName('');
      setCreating(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create that wardrobe.');
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <BottomSheetModal visible={visible} onClose={dismiss} onDismissed={onClose} accessibilityLabel={`Wardrobes for ${itemTitle}`}>
      <View style={{ paddingBottom: spacing.xl, paddingHorizontal: spacing.lg, paddingTop: spacing.sm }}>
        <AppText variant="itemTitle">Wardrobes</AppText>
        <AppText variant="secondaryBody" tone="muted">
          {itemTitle}
        </AppText>
        <AppText variant="secondaryBody" tone="muted" style={{ marginTop: spacing.xs }}>
          It stays in your closet either way.
        </AppText>
        <View style={{ marginTop: spacing.sm }}>
          {!isLoaded ? (
            <View style={{ alignItems: 'center', paddingVertical: spacing.md }} testID="item-wardrobes-loading">
              <VestureOrbit size="small" />
            </View>
          ) : wardrobes.length === 0 ? (
            <AppText tone="muted">No wardrobes yet. Create one below to file this piece away.</AppText>
          ) : (
            wardrobes.map((wardrobe, index) => {
              const isSelected = pendingIds.has(wardrobe.id);
              const change = membershipChangeLabel(committedIds, pendingIds, wardrobe.id);
              return (
                <PressableScale
                  key={wardrobe.id}
                  scaleOnPress={false}
                  disabled={isCommitting}
                  accessibilityRole="checkbox"
                  accessibilityLabel={change ? `${wardrobe.name}, ${change.toLowerCase()}` : wardrobe.name}
                  accessibilityState={{ checked: isSelected, disabled: isCommitting }}
                  onPress={() => toggle(wardrobe.id)}
                  style={{
                    alignItems: 'center',
                    borderTopColor: theme.colors.border,
                    borderTopWidth: index === 0 ? 0 : 1,
                    flexDirection: 'row',
                    gap: spacing.sm,
                    paddingVertical: spacing.md,
                  }}>
                  <AppText style={{ flex: 1 }}>{wardrobe.name}</AppText>
                  {change ? (
                    <AppText variant="metadata" tone="muted">
                      {change}
                    </AppText>
                  ) : null}
                  <AppIcon
                    color={isSelected ? theme.colors.accent : theme.colors.mutedText}
                    name={isSelected ? 'check-circle' : 'circle'}
                    size={20}
                  />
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
        {/* No "Business wardrobe" example placeholder (Project Swiss Package
            05 — #30): it read as a prescribed name. This sheet is Closet-only
            (Item Detail and the tile long-press menu). */}
        {creating ? (
          <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
            <TextInput
              label="New wardrobe"
              value={newName}
              onChangeText={(text) => {
                setNewName(text);
                setError(null);
              }}
              error={error ?? undefined}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={() => void createWardrobe()}
            />
            <PrimaryButton label="Create wardrobe" variant="secondary" onPress={() => void createWardrobe()} loading={isCreating} disabled={newName.trim().length === 0} />
          </View>
        ) : (
          <View style={{ marginTop: spacing.md }}>
            <PressableScale
              scaleOnPress={false}
              disabled={!isLoaded || isCommitting}
              accessibilityRole="button"
              accessibilityLabel="New wardrobe"
              onPress={() => setCreating(true)}
              style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm }}>
              <AppIcon color={theme.colors.accent} name="add" size={18} />
              <AppText style={{ color: theme.colors.accent }}>New wardrobe</AppText>
            </PressableScale>
          </View>
        )}
        <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg }}>
          <PrimaryButton label="Cancel" variant="secondary" disabled={isCommitting} onPress={dismiss} containerStyle={{ flex: 1 }} />
          <PrimaryButton label="Done" disabled={!isLoaded} loading={isCommitting} onPress={() => void commit()} containerStyle={{ flex: 1 }} />
        </View>
      </View>
    </BottomSheetModal>
  );
}

import { View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { ClosetPickerModal } from '@/components/closet/closet-picker-modal';
import { AnchorOutsideWardrobeNote } from '@/components/closet/wardrobe/AnchorOutsideWardrobeNote';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { LookAnchorItem } from '@/types/look-request';
import { StartingPieceDetailSheet } from './StartingPieceDetailSheet';
import { AddStartingPieceTile, StartingPieceTile } from './StartingPieceTile';
import { StartingPieceEntryOptions } from './starting-piece-entry-options';
import { MAX_STARTING_PIECES, type useStartingPieces } from './useStartingPieces';

// ── Starting pieces. ───────────────────────────────────────────────────────────
// Empty: a restrained capture area (Closet / Camera / Library / Describe).
// Populated: a compact 3-across editorial grid — real wardrobe imagery,
// a shortened name, brand where known — with a discreet "Add piece" tile.
// Tapping any tile opens StartingPieceDetailSheet for inspect/edit/replace/remove.

type Tile = { kind: 'item'; item: LookAnchorItem } | { kind: 'add' };

function chunk<T>(list: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < list.length; i += size) rows.push(list.slice(i, i + size));
  return rows;
}

export function StartingPiecesSection({ form, onHelpMePick }: { form: ReturnType<typeof useStartingPieces>; onHelpMePick?: () => void }) {
  const { theme } = useTheme();
  const {
    items, anchorError, closetItems, isClosetPickerVisible, isAddMenuVisible, sheetItem, isUploading,
    canAddMore, openAddMenu, closeAddMenu, openClosetPicker, closeClosetPicker, handleClosetItemSelected,
    openCamera, openLibrary, openDescribeNew, openSheetFor, closeSheet, updateSheetItemDescription, removeSheetItem,
    replaceSheetItemPhotoFromCamera, replaceSheetItemPhotoFromLibrary, replaceSheetItemPhotoFromCloset,
    shouldAddAnchorToCloset, showSaveToClosetForSheetItem, toggleShouldAddAnchorToCloset,
    showAllCloset, toggleShowAllCloset, wardrobeName, isAnchorOutsideWardrobe, acknowledgedOutsideWardrobe, acknowledgeOutsideWardrobe,
  } = form;

  const hasPieces = items.length > 0;
  const tiles: Tile[] = [
    ...items.map((item): Tile => ({ kind: 'item', item })),
    ...(canAddMore() ? [{ kind: 'add' } as Tile] : []),
  ];

  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <AppText variant="sectionHeading">Starting pieces.</AppText>
        {hasPieces ? (
          <AppText variant="metadata" tone="subtle">{items.length}/{MAX_STARTING_PIECES}</AppText>
        ) : null}
      </View>

      {hasPieces ? (
        <View style={{ gap: spacing.sm }}>
          {chunk(tiles, 3).map((row, rowIndex) => (
            <View key={rowIndex} style={{ flexDirection: 'row', gap: spacing.sm }}>
              {row.map((tile, index) =>
                tile.kind === 'add' ? (
                  <AddStartingPieceTile key="add" onPress={openAddMenu} />
                ) : (
                  <StartingPieceTile key={tile.item.id} item={tile.item} onPress={() => openSheetFor(tile.item.id)} />
                ),
              )}
              {row.length < 3
                ? Array.from({ length: 3 - row.length }).map((_, i) => <View key={`spacer-${i}`} style={{ flex: 1 }} />)
                : null}
            </View>
          ))}
        </View>
      ) : (
        <StartingPieceEntryOptions
          onCloset={() => openClosetPicker(null)}
          onCamera={() => openCamera(null)}
          onLibrary={() => openLibrary(null)}
          onDescribe={openDescribeNew}
          onHelpMeChoose={onHelpMePick}
        />
      )}

      {anchorError ? <AppText variant="secondaryBody" style={{ color: theme.colors.danger }}>{anchorError}</AppText> : null}

      {isAnchorOutsideWardrobe && wardrobeName ? (
        <AnchorOutsideWardrobeNote
          wardrobeName={wardrobeName}
          acknowledged={acknowledgedOutsideWardrobe}
          onToggle={acknowledgeOutsideWardrobe}
        />
      ) : null}

      <BottomSheetModal visible={isAddMenuVisible} onClose={closeAddMenu} maxHeight="50%">
        <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.lg }}>
          <AppText variant="itemTitle">Add a piece</AppText>
        </View>
        <View style={{ paddingBottom: spacing.xl, paddingHorizontal: spacing.lg }}>
          <StartingPieceEntryOptions
            onCloset={() => openClosetPicker(null)}
            onCamera={() => openCamera(null)}
            onLibrary={() => openLibrary(null)}
            onDescribe={openDescribeNew}
            onHelpMeChoose={onHelpMePick}
          />
        </View>
      </BottomSheetModal>

      <ClosetPickerModal
        visible={isClosetPickerVisible}
        items={closetItems}
        onSelect={handleClosetItemSelected}
        onClose={closeClosetPicker}
        categoryFilter="rows"
        scopedWardrobeName={!showAllCloset ? wardrobeName : null}
        onShowAllCloset={wardrobeName && !showAllCloset ? toggleShowAllCloset : undefined}
      />

      <StartingPieceDetailSheet
        item={sheetItem}
        isUploading={isUploading}
        onChangeDescription={updateSheetItemDescription}
        onReplaceFromCamera={replaceSheetItemPhotoFromCamera}
        onReplaceFromLibrary={replaceSheetItemPhotoFromLibrary}
        onReplaceFromCloset={replaceSheetItemPhotoFromCloset}
        onRemove={removeSheetItem}
        onClose={closeSheet}
        showSaveToCloset={showSaveToClosetForSheetItem}
        saveToCloset={shouldAddAnchorToCloset}
        onToggleSaveToCloset={toggleShouldAddAnchorToCloset}
      />
    </View>
  );
}

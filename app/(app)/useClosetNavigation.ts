import { useEffect, useMemo, useRef, useState } from 'react';
import type { FlatList, SectionList } from 'react-native';

import type { ClosetItem } from '@/types/closet';
import { spacing } from '@/constants/theme';
import { searchClosetItems } from '@/lib/closet-search';
import { chunkIntoRows, COLUMN_COUNT, type ClosetRow, type ClosetSection } from './closet-grid-utils';

export type ClosetSortMode = 'category' | 'recent';

type UseClosetNavigationParams = {
  items: ClosetItem[];
  sections: ClosetSection[];
  /**
   * Full eligible inventory for bulk-assignment mode (F1). When bulk mode
   * is on, the gallery / search / categories / sections derive from these
   * — the destination wardrobe's (possibly empty) member list must never
   * be the selection source. When omitted, bulk mode falls back to `items`.
   */
  bulkItems?: ClosetItem[];
  bulkSections?: ClosetSection[];
  /** Columns in the grid — drives chunking and the scroll-to-item row math. */
  columnCount?: number;
};

export function useClosetNavigation({ items, sections, bulkItems, bulkSections, columnCount = COLUMN_COUNT }: UseClosetNavigationParams) {
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [editingItem, setEditingItem] = useState<ClosetItem | null>(null);
  const [addModalVisible, setAddModalVisible] = useState(false);
  const [pendingScrollItemId, setPendingScrollItemId] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<ClosetSortMode>('category');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Pairing flow: select exactly 2 items, then combine them into a new item
  // (e.g. a blazer + trousers into a suit) without touching the source items.
  const [isPairSelectMode, setIsPairSelectMode] = useState(false);
  const [pairSelectedIds, setPairSelectedIds] = useState<string[]>([]);

  function togglePairSelectMode() {
    setIsPairSelectMode((prev) => !prev);
    setPairSelectedIds([]);
    // Pair and bulk selection are mutually exclusive — entering one exits
    // the other, so only one action bar is ever visible.
    setIsBulkSelectMode(false);
    setBulkSelectedIds([]);
    setBulkTargetWardrobeId(null);
  }

  function togglePairItemSelected(item: ClosetItem) {
    setPairSelectedIds((prev) => {
      if (prev.includes(item.id)) return prev.filter((id) => id !== item.id);
      if (prev.length >= 2) return prev;
      return [...prev, item.id];
    });
  }

  function exitPairSelectMode() {
    setIsPairSelectMode(false);
    setPairSelectedIds([]);
  }

  // Entering pair mode from a tile exits bulk mode first — the two
  // selection modes are mutually exclusive.

  // Enter pair-select mode from a tile's long-press menu with that item
  // already selected, so the user only has to pick the second item (CP04).
  // Distinct from togglePairSelectMode, which flips the mode and clears
  // any selection.
  function startPairSelectMode(item: ClosetItem) {
    exitBulkSelectMode();
    setIsPairSelectMode(true);
    setPairSelectedIds([item.id]);
  }

  // Bulk assignment (C02/C03): select any number of items to add to one
  // wardrobe. Id-based like pairing, so the selection survives category /
  // sort changes — but with NO cap. Pairing's exactly-2 invariant is
  // load-bearing and stays untouched; bulk mode is a separate state with
  // its own action bar, and the two modes are mutually exclusive.
  const [isBulkSelectMode, setIsBulkSelectMode] = useState(false);
  const [bulkSelectedIds, setBulkSelectedIds] = useState<string[]>([]);
  const [bulkTargetWardrobeId, setBulkTargetWardrobeId] = useState<string | null>(null);

  function startBulkSelectMode(item?: ClosetItem, wardrobeId?: string | null) {
    exitPairSelectMode();
    setIsBulkSelectMode(true);
    setBulkSelectedIds(item ? [item.id] : []);
    setBulkTargetWardrobeId(wardrobeId ?? null);
  }

  function toggleBulkItemSelected(item: ClosetItem) {
    setBulkSelectedIds((prev) =>
      prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id],
    );
  }

  function exitBulkSelectMode() {
    setIsBulkSelectMode(false);
    setBulkSelectedIds([]);
    setBulkTargetWardrobeId(null);
  }

  /** Add ids to the bulk selection without disturbing the existing ones —
   * the select-all primitive (F3): the caller computes the visible,
   * non-member ids for the current view and hands them here. */
  function addBulkItems(ids: string[]) {
    if (ids.length === 0) return;
    setBulkSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      return [...next];
    });
  }

  /** Remove ids from the bulk selection — the deselect-all primitive
   * (F3), scoped by the caller to the current view. */
  function removeBulkItems(ids: string[]) {
    if (ids.length === 0) return;
    setBulkSelectedIds((prev) => {
      const remove = new Set(ids);
      return prev.filter((id) => !remove.has(id));
    });
  }

  /** Clear the pending bulk selection, staying in bulk mode. */
  function clearBulkSelection() {
    setBulkSelectedIds([]);
  }

  // ── Active source (F1) ──────────────────────────────────────────────────
  // Browsing scope and membership-editing source are different concepts
  // and must never be implicitly interchangeable: in bulk mode the
  // gallery/search/categories/sections derive from the FULL eligible
  // inventory (`bulkItems`), never from the browsing scope (`items`,
  // which is the destination wardrobe's member list when one is active).
  // The destination stays `bulkTargetWardrobeId` for the whole operation.
  // Everything below reads `activeItems` / `activeSections`, so the
  // switch happens in exactly one place.
  const activeItems = isBulkSelectMode && bulkItems ? bulkItems : items;
  const activeSections = isBulkSelectMode && bulkSections ? bulkSections : sections;

  // Refs created here — returned to the screen for forwarding to ClosetScreenView,
  // which wires them to the list components. The scroll effect calls them directly.
  const flatListRef = useRef<FlatList<ClosetRow>>(null);
  const sectionListRef = useRef<SectionList<ClosetRow>>(null);

  // FlatList renders whenever sort is 'recent' OR a category filter is active.
  // SectionList only renders for the default category-grouped, unfiltered view.
  const useFlatList = sortMode === 'recent' || selectedCategory !== null;

  // Live search results — recomputed on every active-source/query change.
  const searchResults = useMemo(() => searchClosetItems(activeItems, searchQuery), [activeItems, searchQuery]);

  // Memoised derived state — computed once per active-source/sort/filter change
  const sortedItems = useMemo(
    () =>
      sortMode === 'recent'
        ? [...activeItems].sort((a, b) => b.savedAt.localeCompare(a.savedAt))
        : activeItems,
    [activeItems, sortMode],
  );
  const displayItems = useMemo(
    () => (selectedCategory ? sortedItems.filter((item) => item.category === selectedCategory) : sortedItems),
    [sortedItems, selectedCategory],
  );
  const filteredRows = useMemo(() => chunkIntoRows(displayItems, columnCount), [displayItems, columnCount]);

  // Scroll-to-new-item using FlatList/SectionList index-based APIs (no measureLayout needed)
  useEffect(() => {
    if (!pendingScrollItemId) return;

    if (useFlatList) {
      // FlatList — scroll to the row containing the new item
      const itemIndex = displayItems.findIndex((i) => i.id === pendingScrollItemId);
      if (itemIndex < 0) return;
      const rowIndex = Math.floor(itemIndex / columnCount);
      const timeout = setTimeout(() => {
        flatListRef.current?.scrollToIndex({ index: rowIndex, animated: true, viewOffset: spacing.xl });
        setPendingScrollItemId(null);
      }, 150);
      return () => clearTimeout(timeout);
    } else {
      // SectionList — find section + row within that section
      const newItem = activeItems.find((i) => i.id === pendingScrollItemId);
      if (!newItem) return;
      const cat = newItem.category || 'Other';
      const sectionIndex = activeSections.findIndex((s) => s.title === cat);
      if (sectionIndex < 0) return;
      const rowIndex =
        activeSections[sectionIndex]?.data.findIndex((row) =>
          row.some((i) => i.id === pendingScrollItemId),
        ) ?? -1;
      if (rowIndex < 0) return;
      const timeout = setTimeout(() => {
        try {
          sectionListRef.current?.scrollToLocation({
            sectionIndex,
            itemIndex: rowIndex,
            animated: true,
            viewOffset: spacing.xl,
          });
        } catch {
          // scrollToLocation can throw for unrendered items — ignore
        }
        setPendingScrollItemId(null);
      }, 150);
      return () => clearTimeout(timeout);
    }
  }, [displayItems, activeItems, pendingScrollItemId, activeSections, useFlatList, columnCount]);

  return {
    selectedCategory,
    setSelectedCategory,
    pendingScrollItemId,
    setPendingScrollItemId,
    filterModalVisible,
    setFilterModalVisible,
    addModalVisible,
    setAddModalVisible,
    editingItem,
    setEditingItem,
    sortMode,
    setSortMode,
    useFlatList,
    displayItems,
    filteredRows,
    searchOpen,
    setSearchOpen,
    searchQuery,
    setSearchQuery,
    searchResults,
    flatListRef,
    sectionListRef,
    isPairSelectMode,
    togglePairSelectMode,
    pairSelectedIds,
    togglePairItemSelected,
    startPairSelectMode,
    exitPairSelectMode,
    isBulkSelectMode,
    bulkSelectedIds,
    bulkTargetWardrobeId,
    startBulkSelectMode,
    toggleBulkItemSelected,
    addBulkItems,
    removeBulkItems,
    clearBulkSelection,
    exitBulkSelectMode,
  };
}

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import {
  FlatList, Platform, SectionList, TextInput, View,
  type NativeScrollEvent, type NativeSyntheticEvent, type ViewToken,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText, textRoleStyle } from '@/components/ui/app-text';
import { CategoryFilterModal } from '@/components/closet/CategoryFilterModal';
import { ClosetGridRow, ClosetGridRowSeparator } from '@/components/closet/ClosetGrid';
import { ClosetToolsMenu } from '@/components/closet/ClosetToolsMenu';
import { ClosetViewOptions } from '@/components/closet/ClosetViewOptions';
import { WardrobeSelector } from '@/components/closet/WardrobeSelector';
import type { WardrobeCollection } from '@/hooks/use-wardrobes';
import { CompactNavBar } from '@/components/ui/compact-nav-bar';
import { EmptyState } from '@/components/ui/empty-state';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { SaveToClosetModal } from '@/components/closet/save-to-closet-modal';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SkeletonGrid } from '@/components/ui/skeleton';
import { motion, radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useCompactNav } from '@/hooks/use-compact-nav';
import { displayBrand } from '@/lib/brand-display';
import { pluralizeCategoryLabel } from '@/lib/category-display';
import { buildClosetViewKey, resolveScrollRestore, type BrowseSnapshot } from '@/lib/scroll-preservation';
import type { ClosetItem } from '@/types/closet';
import { primaryImageUrlForTile } from '@/lib/closet-item-images';
import {
  locateItemInRows, locateItemInSections, rowKeyForIndex,
  type CategoryEntry, type ClosetDensity, type ClosetRow, type ClosetSection,
} from './closet-grid-utils';
import type { ClosetSortMode } from './useClosetNavigation';

// ── Collection (Clothing / Fragrances) ────────────────────────────────────────
// The top-level split. Rendered inside this view's header, directly under
// the "Closet." heading — the heading is the first thing on screen, the
// collection selector follows it (ChatGPT spec §2 hierarchy).

export const CLOSET_COLLECTION_OPTIONS = ['Clothing', 'Fragrances'] as const;
export type ClosetCollection = (typeof CLOSET_COLLECTION_OPTIONS)[number];

// ── Props ─────────────────────────────────────────────────────────────────────

// The search field types at the `body` role's family/size (no lineHeight on
// a single-line TextInput -- see components/ui/text-input.tsx).
const SEARCH_TEXT = textRoleStyle('body');

export type ClosetScreenViewProps = {
  // Data
  isLoading: boolean;
  /** F4 — the closet load failed (useClosetData surfaces it, no longer
   * swallowed). Shown as a distinct failed state with a retry, only
   * when there is nothing on screen to show. */
  loadError: string | null;
  onRetryLoad: () => void;
  /** Pieces in the current view — the active wardrobe's members when one is selected, else the whole closet. */
  itemCount: number;
  /** Whole-closet size — the tools menu gates on the full closet, not the scoped view. */
  fullItemCount: number;
  eligibleItemCount: number;
  categories: CategoryEntry[];
  sections: ClosetSection[];
  // Wardrobes (C02/C03) — scoped browsing + bulk assignment
  activeWardrobeId: string | null;
  wardrobes: WardrobeCollection[];
  /** True while the shared wardrobe store is still loading its first
   * list — the selector renders a neutral placeholder for a non-null id
   * it hasn't seen yet, never the false "All my closet" fallback. */
  wardrobesLoading: boolean;
  onWardrobePress: () => void;
  /** Tools-menu entry: bulk-add into the active wardrobe, or pick a target first. */
  onAddToWardrobePress: () => void;
  /** Scoped-empty state action: enter bulk mode targeting the active wardrobe. */
  onAddItemsToWardrobe: () => void;
  isBulkSelectMode: boolean;
  bulkSelectedIds: string[];
  onToggleBulkItemSelected: (item: ClosetItem) => void;
  bulkTargetWardrobeName: string | null;
  /** Current members of the bulk target wardrobe (F2) — marked
   * "Already in <wardrobe>" and non-selectable in bulk mode. Null while
   * still loading (treated as no known members). */
  bulkMemberItemIds: Set<string> | null;
  /** F3 — select-all / deselect-all primitives, scoped by the view to
   * the current filtered/category/search result set. */
  onAddBulkItems: (ids: string[]) => void;
  onRemoveBulkItems: (ids: string[]) => void;
  onCommitBulk: () => void;
  onExitBulkSelectMode: () => void;
  isCommittingBulk: boolean;
  bulkError: string | null;
  // Collection (Clothing / Fragrances)
  closetSection: ClosetCollection;
  onSectionChange: (section: ClosetCollection) => void;
  // Density (Craft Pass 08)
  density: ClosetDensity;
  effectiveDensity: ClosetDensity;
  isFourAllowed: boolean;
  onDensityChange: (density: ClosetDensity) => void;
  // Navigation / filter
  selectedCategory: string | null;
  filteredRows: ClosetRow[];
  filterModalVisible: boolean;
  onFilterPress: () => void;
  onCategorySelect: (cat: string | null) => void;
  onFilterModalClose: () => void;
  // Sort
  sortMode: ClosetSortMode;
  onToggleSort: () => void;
  useFlatList: boolean;
  // Add item modal
  addModalVisible: boolean;
  onAddPress: () => void;
  onAddModalClose: () => void;
  onNewItemSaved: (item: ClosetItem) => void;
  // Styling — canonical home is Create; these rows open the same workflows
  onStyleAPiecePress: () => void;
  // Wardrobe intelligence — the unified destination (WP4); navigates to
  // /wardrobe-intelligence. Opening it never triggers paid AI analysis.
  onAnalysePress: () => void;
  // Build from closet — the same canonical config Create opens
  onGenerateOutfitsPress: () => void;
  // Closet Fit Check — the "Evaluate a piece" tool row (#31)
  onFitCheckPress: () => void;
  // Project Rotation Package 5 — the Care tools-menu heading's "Care dashboard" row. Optional (like no other tool-row handler here) specifically so the many existing closet-screen-view test fixtures don't all need updating for an unrelated new feature.
  onCareDashboardPress?: () => void;
  // Project Swiss ER07 (Round 3) — the real needs-attention count for that
  // same row's subtitle (lib/garment-care/care-service.ts's
  // countItemsNeedingAttention, the same logic the Care Dashboard's own
  // "Needs attention" section uses). Optional, same reasoning as above.
  careNeedsAttentionCount?: number;
  // Search
  searchOpen: boolean;
  searchQuery: string;
  searchResults: ClosetItem[];
  onSearchToggle: () => void;
  onSearchQueryChange: (query: string) => void;
  // Grid
  cellWidth: number;
  onPressItem: (item: ClosetItem) => void;
  /** Opens the item sheet in edit mode — the tile long-press menu's Edit row (CP04). */
  onEditItem: (item: ClosetItem) => void;
  /** Enters pair-select mode with the item already selected — the tile long-press menu's Pair row (CP04). */
  onStartPairWithItem: (item: ClosetItem) => void;
  /** Tile long-press "Build around this" (Package 05 — #43): opens the Style a piece configuration. Never generates. */
  onBuildAroundItem?: (item: ClosetItem) => void;
  /** Tile long-press "Wardrobes" (Package 05 — #43): opens the item's membership sheet. */
  onItemWardrobes?: (item: ClosetItem) => void;
  flatListRef: React.RefObject<FlatList<ClosetRow> | null>;
  sectionListRef: React.RefObject<SectionList<ClosetRow> | null>;
  // Pair 2 items into a new combined closet item (e.g. blazer + trousers -> suit)
  isPairSelectMode: boolean;
  onTogglePairSelectMode: () => void;
  pairSelectedIds: string[];
  onTogglePairItemSelected: (item: ClosetItem) => void;
  onCreatePair: () => void;
  isCreatingPair: boolean;
  pairError: string | null;
};

// ── View ──────────────────────────────────────────────────────────────────────

export function ClosetScreenView({
  isLoading,
  loadError,
  onRetryLoad,
  itemCount,
  fullItemCount,
  eligibleItemCount,
  categories,
  sections,
  activeWardrobeId,
  wardrobes,
  wardrobesLoading,
  onWardrobePress,
  onAddToWardrobePress,
  onAddItemsToWardrobe,
  isBulkSelectMode,
  bulkSelectedIds,
  onToggleBulkItemSelected,
  bulkTargetWardrobeName,
  bulkMemberItemIds,
  onAddBulkItems,
  onRemoveBulkItems,
  onCommitBulk,
  onExitBulkSelectMode,
  isCommittingBulk,
  bulkError,
  closetSection,
  onSectionChange,
  density,
  effectiveDensity,
  isFourAllowed,
  onDensityChange,
  selectedCategory,
  filteredRows,
  filterModalVisible,
  onFilterPress,
  onCategorySelect,
  onFilterModalClose,
  sortMode,
  onToggleSort,
  useFlatList,
  addModalVisible,
  onAddPress,
  onAddModalClose,
  onNewItemSaved,
  onStyleAPiecePress,
  onAnalysePress,
  onGenerateOutfitsPress,
  onFitCheckPress,
  onCareDashboardPress,
  careNeedsAttentionCount,
  searchOpen,
  searchQuery,
  searchResults,
  onSearchToggle,
  onSearchQueryChange,
  cellWidth,
  onPressItem,
  onEditItem,
  onStartPairWithItem,
  onBuildAroundItem,
  onItemWardrobes,
  flatListRef,
  sectionListRef,
  isPairSelectMode,
  onTogglePairSelectMode,
  pairSelectedIds,
  onTogglePairItemSelected,
  onCreatePair,
  isCreatingPair,
  pairError,
}: ClosetScreenViewProps) {
  const { theme } = useTheme();
  // Category labels are pluralized for display only (#28) — the stored
  // category string stays the filter value everywhere.
  const activeLabel = selectedCategory ? pluralizeCategoryLabel(selectedCategory) : 'All items';
  const pairSelectedIdSet = React.useMemo(() => new Set(pairSelectedIds), [pairSelectedIds]);
  const bulkSelectedIdSet = React.useMemo(() => new Set(bulkSelectedIds), [bulkSelectedIds]);
  // Destination members in bulk mode (F2) — a stable empty set while
  // still loading, so the marking never flickers on a null.
  const bulkMemberIdSet = React.useMemo(() => bulkMemberItemIds ?? new Set<string>(), [bulkMemberItemIds]);
  const memberLabel = bulkTargetWardrobeName ? `Already in ${bulkTargetWardrobeName}` : 'Already in this wardrobe';
  // F4 — the browsing scope's name, for the wardrobe-empty state. Null
  // while the store is still loading and the id hasn't resolved yet.
  const activeWardrobeName = activeWardrobeId ? (wardrobes.find((w) => w.id === activeWardrobeId)?.name ?? null) : null;
  // The pairing action bar's real height, measured on layout -- the list's
  // bottom padding follows it, so the last grid row is never covered by the
  // bar (a hardcoded estimate was wrong whenever the error line appeared).
  // The tab bar sits in-flow below this scene, so no home-indicator inset
  // is added here: the bar already ends above the tab bar.
  const [pairBarHeight, setPairBarHeight] = useState(0);
  const pairBarSpace = isPairSelectMode ? pairBarHeight : 0;
  // The bulk-assignment bar measures the same way — only one bar is ever
  // visible (pair and bulk modes are mutually exclusive), so the list's
  // bottom padding is the sum of the two spaces.
  const [bulkBarHeight, setBulkBarHeight] = useState(0);
  const bulkBarSpace = isBulkSelectMode ? bulkBarHeight : 0;

  // ── Tools + View menus ────────────────────────────────────────────────────
  const [toolsMenuVisible, setToolsMenuVisible] = useState(false);
  const [viewOptionsVisible, setViewOptionsVisible] = useState(false);

  // ── Compact persistent navigation (Project Swiss Package 01 — #25) ─────────
  // The editorial header (heading, toolbar, collection, wardrobe) scrolls
  // away with the grid exactly as before; once it has left the viewport the
  // shared CompactNavBar fades in with the essential browsing controls —
  // wardrobe, category, search, view options. The threshold is the bottom
  // of the header's controls block (the grid lists' contentContainer adds
  // `spacing.md` above the ListHeaderComponent). The search-results list
  // never shows it: the search field itself is the context there.
  const {
    visible: compactNavScrolledPast,
    reportOffset: reportCompactNavOffset,
    onHeaderLayout: onCompactNavHeaderLayout,
    reset: resetCompactNav,
  } = useCompactNav({ contentTopOffset: spacing.md });

  // ── Browsing-context preservation (Package 01 — #33) ───────────────────────
  // The grid's live offset, plus a snapshot taken when a sheet opens (or the
  // grid is swapped out for search). On dismissal WITHOUT a change — same
  // view key: density, organization, category, wardrobe, selection mode —
  // the grid is put back exactly where it was; an applied change keeps its
  // own legitimate repositioning (lib/scroll-preservation.ts). Raw offsets
  // are safe here precisely because an unchanged key means unchanged rows.
  const scrollOffsetRef = useRef(0);
  const viewKey = buildClosetViewKey({
    density: effectiveDensity,
    sortMode,
    selectedCategory,
    activeWardrobeId,
    isPairSelectMode,
    isBulkSelectMode,
  });
  const viewKeyRef = useRef(viewKey);
  viewKeyRef.current = viewKey;
  const sheetSnapshotRef = useRef<BrowseSnapshot | null>(null);
  const searchSnapshotRef = useRef<BrowseSnapshot | null>(null);

  const handleGridScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      scrollOffsetRef.current = y;
      reportCompactNavOffset(y);
    },
    [reportCompactNavOffset],
  );

  const scrollGridToOffset = useCallback(
    (y: number) => {
      if (useFlatList) {
        flatListRef.current?.scrollToOffset({ offset: y, animated: false });
      } else {
        sectionListRef.current?.getScrollResponder()?.scrollTo({ y, animated: false });
      }
      scrollOffsetRef.current = y;
      reportCompactNavOffset(y);
    },
    [useFlatList, flatListRef, sectionListRef, reportCompactNavOffset],
  );

  const captureSheetSnapshot = useCallback(() => {
    sheetSnapshotRef.current = { offsetY: scrollOffsetRef.current, viewKey: viewKeyRef.current };
  }, []);

  const restoreAfterSheet = useCallback(() => {
    const target = resolveScrollRestore(sheetSnapshotRef.current, {
      offsetY: scrollOffsetRef.current,
      viewKey: viewKeyRef.current,
    });
    sheetSnapshotRef.current = null;
    if (target !== null) scrollGridToOffset(target);
  }, [scrollGridToOffset]);

  const openViewOptions = useCallback(() => {
    captureSheetSnapshot();
    setViewOptionsVisible(true);
  }, [captureSheetSnapshot]);

  // Used by the compact bar AND by View options' deferred Filter hand-off
  // (which runs right after View options' own restore, so this snapshot is
  // taken from the restored position).
  const openCategoryFilter = useCallback(() => {
    captureSheetSnapshot();
    onFilterPress();
  }, [captureSheetSnapshot, onFilterPress]);

  // Search swaps the grid list for a results list (the grid unmounts), so
  // closing search used to drop the user back at the top of the closet.
  // Snapshot on open; on close, once the grid has remounted, return to the
  // same offset if the view is unchanged.
  const prevSearchOpenRef = useRef(searchOpen);
  const scrollGridToOffsetRef = useRef(scrollGridToOffset);
  scrollGridToOffsetRef.current = scrollGridToOffset;
  useEffect(() => {
    if (prevSearchOpenRef.current === searchOpen) return;
    prevSearchOpenRef.current = searchOpen;
    if (searchOpen) {
      searchSnapshotRef.current = { offsetY: scrollOffsetRef.current, viewKey: viewKeyRef.current };
      resetCompactNav();
      return;
    }
    const snapshot = searchSnapshotRef.current;
    searchSnapshotRef.current = null;
    scrollOffsetRef.current = 0; // the grid list remounts at the top
    const target = resolveScrollRestore(snapshot, { offsetY: 0, viewKey: viewKeyRef.current });
    if (target === null) return;
    // Same short settle as the density restore below: let the remounted
    // list lay out before scrolling it.
    const timeout = setTimeout(() => scrollGridToOffsetRef.current(target), 100);
    return () => clearTimeout(timeout);
  }, [searchOpen, resetCompactNav]);

  // ── Scroll-position preservation across density changes ───────────────────
  // Changing density re-chunks the rows, so a raw scroll offset would land
  // on a different garment. The view instead remembers the first visible
  // garment (via onViewableItemsChanged on both grid lists) and restores
  // to it — the approximate visible garment plus the current category, not
  // the raw offset (ChatGPT advisory, adopted). If nothing was ever tracked
  // (the menu was opened before the first scroll event), the fallback is
  // the first garment in the current view — the top of the wardrobe.
  const firstVisibleItemIdRef = useRef<string | null>(null);
  const prevDensityRef = useRef(effectiveDensity);
  const viewabilityConfigRef = useRef({ itemVisiblePercentThreshold: 50 });
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const first = viewableItems[0]?.item?.[0] as ClosetItem | undefined;
      if (first) firstVisibleItemIdRef.current = first.id;
    },
  ).current;

  useEffect(() => {
    if (prevDensityRef.current === effectiveDensity) return;
    prevDensityRef.current = effectiveDensity;
    if (searchOpen || isPairSelectMode || isBulkSelectMode) return;
    const fallbackId =
      filteredRows[0]?.[0]?.id ?? sections[0]?.data[0]?.[0]?.id ?? null;
    const anchorId = firstVisibleItemIdRef.current ?? fallbackId;
    if (!anchorId) return;
    // The new chunking renders in the same commit as the density change;
    // a short delay lets the list lay out before scrolling to the anchor.
    const timeout = setTimeout(() => {
      if (useFlatList) {
        const pos = locateItemInRows(anchorId, filteredRows);
        // Guarded exactly like the scrollToLocation branch below:
        // scrollToIndex throws for an out-of-range index, and the anchor's
        // row can go stale if the rows re-chunked again between the locate
        // and the scroll (the density-4 crash's own shape).
        if (pos && pos.rowIndex >= 0 && pos.rowIndex < filteredRows.length) {
          try {
            flatListRef.current?.scrollToIndex({
              index: pos.rowIndex,
              animated: false,
              viewPosition: 0,
              viewOffset: spacing.md,
            });
          } catch {
            // scrollToIndex can throw for unrendered items — ignore, same
            // as the section branch; onScrollToIndexFailed covers the rest.
          }
        }
      } else {
        const pos = locateItemInSections(anchorId, sections);
        if (pos && pos.kind === 'section') {
          try {
            sectionListRef.current?.scrollToLocation({
              sectionIndex: pos.sectionIndex,
              itemIndex: pos.rowIndex,
              animated: false,
              viewPosition: 0,
              viewOffset: spacing.md,
            });
          } catch {
            // scrollToLocation can throw for unrendered items — ignore
          }
        }
      }
    }, 100);
    return () => clearTimeout(timeout);
  }, [effectiveDensity, searchOpen, isPairSelectMode, isBulkSelectMode, useFlatList, filteredRows, sections, flatListRef, sectionListRef]);

  // renderItem is stable unless cellWidth, onPressItem, or select state changes.
  // A non-array row (e.g. a stale viewability token after a density
  // re-chunk) renders nothing instead of throwing inside ClosetGridRow's
  // row.map — the same undefined-row shape that crashed the keyExtractor.
  // Pair and bulk selection share the tile-level selection props
  // (ClosetGridRow's generic isSelectMode / selectedItemIds /
  // onToggleSelect); the modes are mutually exclusive, so exactly one
  // id set and one toggle are live at a time. This threads the props
  // through renderRow only — the rowKeyExtractor/viewability wiring
  // below is untouched.
  const renderRow = useCallback(
    ({ item: row }: { item: ClosetRow }) => {
      if (!Array.isArray(row)) return null;
      return (
        <ClosetGridRow
          row={row}
          cellWidth={cellWidth}
          columnCount={effectiveDensity}
          onPressItem={onPressItem}
          onEditItem={onEditItem}
          onPairItem={onStartPairWithItem}
          onBuildAroundItem={onBuildAroundItem}
          onItemWardrobes={onItemWardrobes}
          compactCaptions={effectiveDensity === 4}
          isSelectMode={isPairSelectMode || isBulkSelectMode}
          selectedItemIds={isBulkSelectMode ? bulkSelectedIdSet : pairSelectedIdSet}
          onToggleSelect={isBulkSelectMode ? onToggleBulkItemSelected : onTogglePairItemSelected}
          memberItemIds={isBulkSelectMode ? bulkMemberIdSet : undefined}
          memberLabel={memberLabel}
          isBulkSelectMode={isBulkSelectMode}
          bulkTargetWardrobeName={bulkTargetWardrobeName}
        />
      );
    },
    [cellWidth, effectiveDensity, onPressItem, onEditItem, onStartPairWithItem, onBuildAroundItem, onItemWardrobes, isPairSelectMode, isBulkSelectMode, pairSelectedIdSet, bulkSelectedIdSet, onTogglePairItemSelected, onToggleBulkItemSelected, bulkMemberIdSet, memberLabel, bulkTargetWardrobeName],
  );

  // Concise count line under the heading: the total, or the filtered count
  // when a category is active.
  const displayCount = filteredRows.reduce((n, row) => n + (Array.isArray(row) ? row.length : 0), 0);
  const countLine = selectedCategory
    ? `${displayCount} of ${itemCount} · ${activeLabel}`
    : `${itemCount} piece${itemCount === 1 ? '' : 's'}`;

  // ── Focused search (Project Swiss Package 05 — #32) ───────────────────────
  // While search is open, the editorial header (heading, toolbar, collection,
  // wardrobe, category) steps aside: the field and a plain "Cancel" are the
  // only controls above the keyboard, so there is no second black button
  // competing with the Add button, and the results start high on screen.
  // The count line distinguishes the result count from the total in the
  // current scope ("4 of 274 pieces"). The placeholder alone says what to
  // type — no duplicate instruction line under it. The query and results
  // live in useClosetNavigation, so they survive opening and closing Item
  // Detail exactly as before (R4 positive).
  const searchTrimmedQuery = searchQuery.trim();
  const searchOpenHere = searchOpen && !isPairSelectMode;
  const searchCountLine =
    searchTrimmedQuery && searchResults.length > 0
      ? `${searchResults.length} of ${itemCount} piece${itemCount === 1 ? '' : 's'}`
      : null;

  const searchHeader = (
    <View style={{ gap: spacing.xs, marginTop: spacing.sm }} onLayout={onCompactNavHeaderLayout}>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.md }}>
        <View
          style={{
            alignItems: 'center',
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: radius.sm,
            borderWidth: 1,
            flex: 1,
            flexDirection: 'row',
            gap: spacing.sm,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.xs,
          }}>
          <AppIcon color={theme.colors.mutedText} name="search" size={16} />
          <TextInput
            autoFocus
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            placeholder="Search brand or description"
            placeholderTextColor={theme.colors.subtleText}
            accessibilityLabel="Search closet"
            value={searchQuery}
            onChangeText={onSearchQueryChange}
            style={{
              color: theme.colors.text,
              flex: 1,
              fontFamily: SEARCH_TEXT.fontFamily,
              fontSize: SEARCH_TEXT.fontSize,
              paddingVertical: spacing.xs,
            }}
          />
          {searchQuery.length > 0 ? (
            <PressableScale
              scaleOnPress={false}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={14}
              onPress={() => onSearchQueryChange('')}>
              <AppIcon color={theme.colors.mutedText} name="close" size={16} />
            </PressableScale>
          ) : null}
        </View>
        <PressableScale
          scaleOnPress={false}
          accessibilityRole="button"
          accessibilityLabel="Close search"
          hitSlop={12}
          onPress={onSearchToggle}>
          <AppText variant="label">Cancel</AppText>
        </PressableScale>
      </View>
      {searchCountLine ? (
        <AppText variant="metadata" tone="muted" testID="closet-search-count">
          {searchCountLine}
        </AppText>
      ) : null}
      {isBulkSelectMode ? (
        <AppText variant="metadata" tone="muted">
          {bulkTargetWardrobeName ? `Adding to ${bulkTargetWardrobeName}.` : 'Adding to a wardrobe.'}
        </AppText>
      ) : null}
    </View>
  );

  const listHeaderContent = (
    <View style={{ gap: spacing.md, paddingBottom: spacing.xs }}>
      {searchOpenHere ? searchHeader : (
      /* The header's controls block — heading/toolbar, collection, wardrobe,
          category. Measured so the compact bar appears exactly once these
          controls have scrolled out of view (Package 01). */
      <View style={{ gap: spacing.md }} onLayout={onCompactNavHeaderLayout}>
        {/* Heading + compact toolbar: one prominent "Closet." heading, the
            count line, and the actions — search, view options, tools, add.
            #23 (Project Swiss Package 05): only Add keeps the filled 40pt
            circle — it is the one primary action. Search, View and Tools
            are plain glyphs with 44pt targets (the CompactNavBar's own
            treatment), so four equal circles no longer compete for
            attention. View/tools act on the grid, so they hide while
            pairing. */}
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginTop: spacing.sm }}>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="pageTitle">Closet.</AppText>
            {itemCount > 0 ? (
              <AppText variant="metadata" tone="muted" testID="closet-count-line">{countLine}</AppText>
            ) : null}
          </View>
          <View style={{ alignItems: 'center', flexDirection: 'row' }}>
            {itemCount > 0 && !isPairSelectMode ? (
              <>
                <HeaderGlyphButton icon="search" accessibilityLabel="Search closet" onPress={onSearchToggle} />
                <HeaderGlyphButton icon="layers" accessibilityLabel="View options" onPress={openViewOptions} />
                <HeaderGlyphButton icon="more-horizontal" accessibilityLabel="Closet tools" onPress={() => setToolsMenuVisible(true)} />
              </>
            ) : null}
            {!isPairSelectMode ? (
              <PressableScale
                scaleOnPress={false}
                accessibilityRole="button"
                accessibilityLabel="Add a piece"
                hitSlop={8}
                onPress={onAddPress}
                containerStyle={{ marginLeft: spacing.xs }}
                style={{
                  alignItems: 'center',
                  backgroundColor: theme.colors.accent,
                  borderRadius: radius.pill,
                  height: 40,
                  justifyContent: 'center',
                  width: 40,
                }}>
                <AppIcon color={theme.colors.inverseText} name="add" size={22} />
              </PressableScale>
            ) : null}
          </View>
        </View>

        {/* Collection — Clothing / Fragrances, directly under the heading */}
        <SegmentedControl
          options={CLOSET_COLLECTION_OPTIONS}
          value={closetSection}
          onChange={onSectionChange}
        />

        {/* Wardrobe and Category — two hairline rows, one block. Wardrobe is
            which slice of the closet this grid shows (C03; this view IS the
            Clothing tab — Fragrances returns early in closet.tsx). In bulk
            mode the browsing scope is replaced by the mode banner: the grid
            is the full inventory and the destination is fixed, so the banner
            states both (F1). Category is directly reachable from browsing
            (#24, Package 05): one tap opens the restrained category rows,
            instead of View options → Filter → sheet. Hidden in pair mode,
            mirroring the compact bar's gating. */}
        <View>
          {isBulkSelectMode ? (
            <View style={{ gap: 2, paddingVertical: spacing.sm }}>
              <AppText variant="itemTitle" testID="bulk-mode-banner">Choose pieces.</AppText>
              <AppText variant="secondaryBody" tone="muted" testID="bulk-mode-destination">
                {bulkTargetWardrobeName ? `Adding to ${bulkTargetWardrobeName}.` : 'Adding to a wardrobe.'}
              </AppText>
            </View>
          ) : (
            <WardrobeSelector
              value={activeWardrobeId}
              wardrobes={wardrobes}
              isLoading={wardrobesLoading}
              onPress={onWardrobePress}
              onAddItems={
                activeWardrobeId !== null && itemCount > 0 && !isPairSelectMode ? onAddItemsToWardrobe : undefined
              }
            />
          )}
          {itemCount > 0 && !isPairSelectMode ? (
            <PressableScale
              scaleOnPress={false}
              accessibilityRole="button"
              accessibilityLabel={`Filter by category, currently ${activeLabel}`}
              onPress={openCategoryFilter}
              testID="closet-category-row"
              style={{
                alignItems: 'center',
                borderBottomColor: theme.colors.border,
                borderBottomWidth: 1,
                flexDirection: 'row',
                justifyContent: 'space-between',
                paddingVertical: spacing.sm,
              }}>
              <View style={{ alignItems: 'baseline', flexDirection: 'row', gap: spacing.sm }}>
                <AppText variant="label" tone="muted">Category</AppText>
                <AppText>{activeLabel}</AppText>
              </View>
              <AppIcon color={theme.colors.subtleText} name="chevron-down" size={18} />
            </PressableScale>
          ) : null}
        </View>
      </View>
      )}

      {/* Closet loading — neutral, grid-shaped skeleton placeholders (DESIGN.md's
          loading hierarchy: "Closet loading -> neutral skeleton placeholders"),
          matching ClosetGridItem's own aspect ratio/radius so nothing shifts
          when real thumbnails arrive. Caption lines are sketched too, so the
          rows don't grow when the real titles land. */}
      {isLoading && cellWidth > 0 ? (
        <SkeletonGrid columns={effectiveDensity} rows={2} cellWidth={cellWidth} />
      ) : null}

      {/* F4 — five distinct empty states; never collapsed into one
          "This wardrobe is empty." Loading is the skeleton above. The
          failed state needs a retry (and only renders when there is
          nothing on screen — a background refresh failing with items
          visible is not an empty state). The wardrobe-empty state names
          the wardrobe and its 0-piece count. The filtered no-match lives
          in the list's ListEmptyComponent below, gated on itemCount > 0.
          In bulk mode the browsing empty state is suppressed entirely —
          the grid shows the full inventory there, so an empty grid means
          the whole closet is empty. */}
      {!isLoading && loadError !== null && fullItemCount === 0 ? (
        <EmptyState
          title="Couldn't load your closet"
          message="Check your connection and try again."
          actionLabel="Try again"
          onAction={onRetryLoad}
        />
      ) : !isLoading && loadError === null && fullItemCount === 0 ? (
        <EmptyState
          title="Your closet is empty"
          message="Add your first pieces to start cataloguing your wardrobe."
          actionLabel="Add a piece"
          onAction={onAddPress}
        />
      ) : !isLoading && !isBulkSelectMode && activeWardrobeId !== null && activeWardrobeName !== null && itemCount === 0 && fullItemCount > 0 ? (
        <EmptyState
          title={`${activeWardrobeName} wardrobe`}
          message="0 pieces. Choose from my closet."
          actionLabel="Add items"
          onAction={onAddItemsToWardrobe}
          titleTestID="closet-empty-title"
          actionTestID="closet-empty-add-items"
        />
      ) : null}
    </View>
  );

  // Search results renderer — single column list, thumbnail + brand + title.
  // Search stays available in bulk mode (unlike pair mode, which suppresses
  // it): in bulk mode a tap toggles the row's selection instead of opening
  // the item, so pieces found by search can be added to a wardrobe too.
  const renderSearchResult = useCallback(
    ({ item }: { item: ClosetItem }) => (
      <ClosetSearchResultRow
        item={item}
        onPress={onPressItem}
        isSelectMode={isBulkSelectMode}
        isSelected={bulkSelectedIdSet.has(item.id)}
        onToggleSelect={onToggleBulkItemSelected}
        isMember={isBulkSelectMode && bulkMemberIdSet.has(item.id)}
        memberLabel={memberLabel}
      />
    ),
    [onPressItem, isBulkSelectMode, bulkSelectedIdSet, onToggleBulkItemSelected, bulkMemberIdSet, memberLabel],
  );

  // While the search bar is open, render a single-column search-results FlatList
  // regardless of whether the user has typed anything yet. Swapping the list type only
  // on `searchOpen` (not on `query.length > 0`) means the first keystroke does NOT
  // remount the list — which would unmount and re-`autoFocus` the TextInput, causing
  // the keyboard to flicker and the user to accidentally tap rows underneath.
  const trimmedQuery = searchQuery.trim();
  // ── Select-all scope (F3) ─────────────────────────────────────────────
  // Select-all acts ONLY on the current view: the search results while
  // searching with a query, otherwise the current category/filter's rows
  // — never the whole closet regardless of filter. Existing members are
  // excluded (they are non-selectable, F2). The button toggles to
  // "Deselect all" once every visible selectable piece is selected, and
  // that deselect is scoped the same way (other categories' selections
  // are preserved).
  const visibleSelectableIds = React.useMemo(() => {
    const source = searchOpen && trimmedQuery ? searchResults : filteredRows.flat();
    return source.filter((item) => !bulkMemberIdSet.has(item.id)).map((item) => item.id);
  }, [searchOpen, trimmedQuery, searchResults, filteredRows, bulkMemberIdSet]);
  const allVisibleSelected =
    visibleSelectableIds.length > 0 && visibleSelectableIds.every((id) => bulkSelectedIdSet.has(id));
  // Rows are keyed by their joined item ids: a row's identity follows its
  // contents, so a sketch finishing (or any poll update that keeps the same
  // items) never remounts the row or re-decodes its images. Insert/delete
  // still rechunks the rows and re-keys the ones after the change -- true
  // per-item stability would need a single-item list with numColumns, which
  // is a larger refactor recorded in PILOT_NOTES.md. rowKeyForIndex guards
  // the crash: an undefined/non-array row (stale viewability token after a
  // density re-chunk, or a section-header token) gets a stable `row-<index>`
  // fallback key instead of throwing `undefined is not a function`.
  const rowKeyExtractor = useCallback((row: ClosetRow, index: number) => rowKeyForIndex(row, index), []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top', 'left', 'right']}>
      {/* The list and its compact bar share one flex container INSIDE the
          safe area, so the bar's `top: 0` sits just below the status bar /
          Dynamic Island (an absolute child of SafeAreaView itself would be
          positioned against its border box, under the inset). */}
      <View style={{ flex: 1 }}>
        {searchOpen && !isPairSelectMode ? (
          <FlatList<ClosetItem>
            data={trimmedQuery ? searchResults : []}
            keyExtractor={(item) => item.id}
            renderItem={renderSearchResult}
            ListHeaderComponent={listHeaderContent}
            ItemSeparatorComponent={ClosetSearchSeparator}
            ListEmptyComponent={
              <View style={{ paddingVertical: spacing.xl }}>
                {/* #32: no instruction line before typing — the field's
                    placeholder already says it; only a real no-match speaks. */}
                {trimmedQuery ? (
                  <AppText variant="secondaryBody" tone="muted">
                    {`No items match "${trimmedQuery}".`}
                  </AppText>
                ) : null}
              </View>
            }
            contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xl }}
            windowSize={5}
            maxToRenderPerBatch={5}
            initialNumToRender={6}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
          />
        ) : useFlatList ? (
          <FlatList<ClosetRow>
            ref={flatListRef}
            data={filteredRows}
            keyExtractor={rowKeyExtractor}
            renderItem={renderRow}
            ListHeaderComponent={listHeaderContent}
            ItemSeparatorComponent={ClosetGridRowSeparator}
            ListEmptyComponent={
              // F4 — filtered no-matches only: the list is empty because the
              // current category/filter matches nothing, while the scope
              // itself has pieces. When the scope is empty the header's
              // empty state (above) speaks instead — never both.
              !isLoading && itemCount > 0 ? (
                <View style={{ paddingVertical: spacing.lg }}>
                  <AppText variant="secondaryBody" tone="muted">
                    No items in this category.
                  </AppText>
                </View>
              ) : null
            }
            contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xl + pairBarSpace + bulkBarSpace }}
            windowSize={5}
            maxToRenderPerBatch={5}
            initialNumToRender={6}
            removeClippedSubviews={Platform.OS === 'android'}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            showsVerticalScrollIndicator={false}
            onScroll={handleGridScroll}
            scrollEventThrottle={16}
            onViewableItemsChanged={onViewableItemsChanged}
            viewabilityConfig={viewabilityConfigRef.current}
            onScrollToIndexFailed={(info) => {
              flatListRef.current?.scrollToOffset({
                offset: info.averageItemLength * info.index,
                animated: true,
              });
            }}
          />
        ) : (
          <SectionList<ClosetRow>
            ref={sectionListRef}
            sections={sections}
            keyExtractor={rowKeyExtractor}
            renderItem={renderRow}
            renderSectionHeader={({ section: { title } }) => (
              <View accessibilityRole="header" style={{ paddingBottom: spacing.md, paddingTop: spacing.xl }}>
                {/* Plural display heading (#28): "Bags", not "Bag". The
                    section's grouping key stays the stored category. */}
                <AppText variant="itemTitle" tone="muted">
                  {pluralizeCategoryLabel(title)}
                </AppText>
              </View>
            )}
            ListHeaderComponent={listHeaderContent}
            ItemSeparatorComponent={ClosetGridRowSeparator}
            ListEmptyComponent={
              // F4 — same filtered no-match as the FlatList branch: the
              // SectionList previously had no empty component at all, so a
              // filtered-to-nothing category rendered a bare header.
              !isLoading && itemCount > 0 ? (
                <View style={{ paddingVertical: spacing.lg }}>
                  <AppText variant="secondaryBody" tone="muted">
                    No items in this category.
                  </AppText>
                </View>
              ) : null
            }
            stickySectionHeadersEnabled={false}
            contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xl + pairBarSpace + bulkBarSpace }}
            windowSize={5}
            maxToRenderPerBatch={5}
            initialNumToRender={6}
            removeClippedSubviews={Platform.OS === 'android'}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            showsVerticalScrollIndicator={false}
            onScroll={handleGridScroll}
            scrollEventThrottle={16}
            onViewableItemsChanged={onViewableItemsChanged}
            viewabilityConfig={viewabilityConfigRef.current}
            onScrollToIndexFailed={() => undefined}
          />
        )}

        {/* Compact persistent navigation (Package 01 — #25). Mirrors the
            expanded header's own gating: no search/category/view controls in
            pair mode (the header hides them too), and in bulk mode the
            wardrobe slot shows the fixed destination instead of a selector,
            exactly like the header's bulk banner. */}
        <CompactNavBar visible={compactNavScrolledPast && !searchOpen && itemCount > 0} testID="closet-compact-nav">
          <View style={{ alignItems: 'center', flex: 1, flexDirection: 'row', minWidth: 0 }}>
            {isBulkSelectMode ? (
              <AppText variant="label" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
                {bulkTargetWardrobeName ? `Adding to ${bulkTargetWardrobeName}.` : 'Adding to a wardrobe.'}
              </AppText>
            ) : (
              <CompactNavMenuButton
                label={activeWardrobeId ? (activeWardrobeName ?? '…') : 'All my closet'}
                accessibilityLabel={`Wardrobe, ${activeWardrobeId ? (activeWardrobeName ?? 'loading') : 'All my closet'}`}
                onPress={onWardrobePress}
              />
            )}
            {!isPairSelectMode ? (
              <CompactNavMenuButton
                label={activeLabel}
                accessibilityLabel={`Filter by category, currently ${activeLabel}`}
                onPress={openCategoryFilter}
              />
            ) : null}
          </View>
          {!isPairSelectMode ? (
            <View style={{ alignItems: 'center', flexDirection: 'row' }}>
              <CompactNavIconButton icon="search" accessibilityLabel="Search closet" onPress={onSearchToggle} />
              <CompactNavIconButton icon="layers" accessibilityLabel="View options" onPress={openViewOptions} />
              {/* Project Swiss ER04: Add stays reachable once the expanded
                  header (and its own filled Add circle) has scrolled away —
                  same handler, this bar's own icon-button treatment. */}
              <CompactNavIconButton icon="add" accessibilityLabel="Add a piece" onPress={onAddPress} />
            </View>
          ) : null}
        </CompactNavBar>
      </View>

      {/* Pairing action bar — fixed at the bottom while select mode is active */}
      {isPairSelectMode ? (
        <View
          onLayout={(e) => setPairBarHeight(e.nativeEvent.layout.height)}
          style={{
            backgroundColor: theme.colors.surface,
            borderTopColor: theme.colors.border,
            borderTopWidth: 1,
            bottom: 0,
            left: 0,
            paddingBottom: spacing.md,
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.md,
            position: 'absolute',
            right: 0,
          }}>
          {pairError ? (
            <AppText variant="secondaryBody" style={{ color: theme.colors.danger, paddingBottom: spacing.sm }}>{pairError}</AppText>
          ) : null}
          <View style={{ alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, justifyContent: 'space-between' }}>
            <AppText variant="metadata" tone="muted">
              {pairSelectedIds.length}/2 selected
            </AppText>
            <PrimaryButton
              label={isCreatingPair ? 'Creating' : 'Create pair'}
              icon="add-circle"
              size="compact"
              variant="primary"
              loading={isCreatingPair}
              disabled={pairSelectedIds.length !== 2}
              onPress={onCreatePair}
            />
          </View>
        </View>
      ) : null}

      {/* Bulk-assignment action bar — fixed at the bottom while bulk select
          mode is active. Mirrors the pairing bar: measured height, count,
          commit action, and a Cancel exit. The commit label names the target
          wardrobe; the button stays disabled until at least one piece is
          selected. Select-all (F3) sits on its own row above the count:
          it acts only on the current view (category/search) and toggles to
          "Deselect all" once every visible selectable piece is selected.
          Cancel exits WITHOUT committing — membership is untouched. */}
      {isBulkSelectMode ? (
        <View
          onLayout={(e) => setBulkBarHeight(e.nativeEvent.layout.height)}
          style={{
            backgroundColor: theme.colors.surface,
            borderTopColor: theme.colors.border,
            borderTopWidth: 1,
            bottom: 0,
            left: 0,
            paddingBottom: spacing.md,
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.md,
            position: 'absolute',
            right: 0,
          }}>
          {bulkError ? (
            <AppText variant="secondaryBody" style={{ color: theme.colors.danger, paddingBottom: spacing.sm }}>{bulkError}</AppText>
          ) : null}
          <View style={{ gap: spacing.sm }}>
            {visibleSelectableIds.length > 0 ? (
              <View style={{ alignItems: 'flex-start' }}>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={allVisibleSelected ? 'Deselect all visible pieces' : 'Select all visible pieces'}
                  testID="bulk-select-all"
                  hitSlop={8}
                  onPress={() =>
                    allVisibleSelected
                      ? onRemoveBulkItems(visibleSelectableIds)
                      : onAddBulkItems(visibleSelectableIds)
                  }>
                  <AppText variant="secondaryBody">{allVisibleSelected ? 'Deselect all' : 'Select all'}</AppText>
                </PressableScale>
              </View>
            ) : null}
            <View style={{ alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, justifyContent: 'space-between' }}>
              <AppText variant="metadata" tone="muted" testID="bulk-selected-count">
                {bulkSelectedIds.length} selected
              </AppText>
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <PrimaryButton
                  label="Cancel"
                  size="compact"
                  variant="secondary"
                  testID="bulk-cancel"
                  onPress={onExitBulkSelectMode}
                />
                <PrimaryButton
                  label={isCommittingBulk ? 'Adding…' : `Add ${bulkSelectedIds.length} piece${bulkSelectedIds.length === 1 ? '' : 's'}`}
                  icon="add-circle"
                  size="compact"
                  variant="primary"
                  loading={isCommittingBulk}
                  disabled={bulkSelectedIds.length === 0}
                  testID="bulk-commit"
                  onPress={onCommitBulk}
                />
              </View>
            </View>
          </View>
        </View>
      ) : null}

      <SaveToClosetModal
        visible={addModalVisible}
        onClose={onAddModalClose}
        onSaved={onNewItemSaved}
      />

      <CategoryFilterModal
        visible={filterModalVisible}
        categories={categories}
        selected={selectedCategory}
        onSelect={onCategorySelect}
        onClose={onFilterModalClose}
        onDismissed={restoreAfterSheet}
      />

      <ClosetToolsMenu
        visible={toolsMenuVisible}
        onClose={() => setToolsMenuVisible(false)}
        eligibleItemCount={eligibleItemCount}
        itemCount={fullItemCount}
        isPairSelectMode={isPairSelectMode}
        isBulkSelectMode={isBulkSelectMode}
        onStyleAPiece={onStyleAPiecePress}
        onBuildFromCloset={onGenerateOutfitsPress}
        onWardrobeIntelligence={onAnalysePress}
        onFitCheck={onFitCheckPress}
        onCareDashboard={onCareDashboardPress ?? (() => {})}
        careNeedsAttentionCount={careNeedsAttentionCount}
        onTogglePairSelectMode={onTogglePairSelectMode}
        onAddToWardrobe={onAddToWardrobePress}
        onExitBulkSelectMode={onExitBulkSelectMode}
      />

      <ClosetViewOptions
        visible={viewOptionsVisible}
        onClose={() => setViewOptionsVisible(false)}
        density={density}
        effectiveDensity={effectiveDensity}
        isFourAllowed={isFourAllowed}
        sortMode={sortMode}
        onToggleSort={onToggleSort}
        onDensityChange={onDensityChange}
        selectedCategory={selectedCategory}
        onFilterPress={openCategoryFilter}
        onDismissed={restoreAfterSheet}
      />
    </SafeAreaView>
  );
}

// ── Compact-bar controls (Package 01) ────────────────────────────────────────
// Quieter than the expanded header's 40pt circular buttons on purpose: the
// bar is a functional strip, not a second toolbar competing with the
// editorial header (#23 territory). Text menus name the current value; icon
// actions are plain glyphs. Opacity-only feedback (DESIGN.md → small icon
// action / list row); 44pt targets via hitSlop.

function CompactNavMenuButton({
  label,
  accessibilityLabel,
  onPress,
}: {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  return (
    <PressableScale
      scaleOnPress={false}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={{ top: 12, bottom: 12 }}
      onPress={onPress}
      containerStyle={{ flexShrink: 1, marginRight: spacing.md }}
      style={{ alignItems: 'center', flexDirection: 'row', minHeight: 44 }}>
      <AppText variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
        {label}
      </AppText>
      <AppIcon color={theme.colors.subtleText} name="chevron-down" size={14} style={{ marginLeft: 4 }} />
    </PressableScale>
  );
}

function CompactNavIconButton({
  icon,
  accessibilityLabel,
  onPress,
}: {
  icon: 'search' | 'layers' | 'add';
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  return (
    <PressableScale
      scaleOnPress={false}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={{ left: 4, right: 4 }}
      onPress={onPress}
      style={{ alignItems: 'center', height: 44, justifyContent: 'center', width: 40 }}>
      <AppIcon color={theme.colors.text} name={icon} size={20} />
    </PressableScale>
  );
}

// ── Expanded-header glyph action (Package 05 — #23) ─────────────────────────
// Search / View / Tools in the editorial header: a plain 20pt glyph in the
// text colour with a 44pt target, no circle and no border — the same
// treatment as the compact bar's icon actions, so the header and the bar
// read as one system and the filled Add circle is the only primary.

function HeaderGlyphButton({
  icon,
  accessibilityLabel,
  onPress,
}: {
  icon: 'search' | 'layers' | 'more-horizontal';
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  return (
    <PressableScale
      scaleOnPress={false}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      testID={`closet-header-${icon}`}
      style={{ alignItems: 'center', height: 44, justifyContent: 'center', width: 40 }}>
      <AppIcon color={theme.colors.text} name={icon} size={20} />
    </PressableScale>
  );
}

// ── Search separator ─────────────────────────────────────────────────────────


const ClosetSearchSeparator = () => <View style={{ height: spacing.sm }} />;

// ── Search result row ────────────────────────────────────────────────────────
// Compact, single-column row used in the search results list — thumbnail + brand + title only.
// A hairline row, not a card (DESIGN.md → Lists); opacity-only press feedback.

const ClosetSearchResultRow = React.memo(function ClosetSearchResultRow({
  item,
  onPress,
  isSelectMode = false,
  isSelected = false,
  onToggleSelect,
  isMember = false,
  memberLabel,
}: {
  item: ClosetItem;
  onPress: (item: ClosetItem) => void;
  /** Bulk mode: a tap toggles selection instead of opening the item. */
  isSelectMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (item: ClosetItem) => void;
  /** F2 — an existing member of the bulk destination: marked and
   * non-selectable; tapping does nothing. */
  isMember?: boolean;
  memberLabel?: string;
}) {
  const { theme } = useTheme();
  // Search rows render the 400px thumbnail when one exists, else the
  // full-resolution image (lib/closet-item-images.ts) — same preference
  // order as the grid tile's first page.
  const imageUri = primaryImageUrlForTile(item);
  // Canonical display brand (#36 code side); the stored value is untouched.
  const brand = displayBrand(item.brand);
  const accessibilityLabel = isMember && memberLabel
    ? brand
      ? `${item.title}, ${brand}, ${memberLabel}`
      : `${item.title}, ${memberLabel}`
    : brand
      ? `${item.title}, ${brand}`
      : item.title;
  return (
    <PressableScale
      scaleOnPress={false}
      onPress={() => {
        // F2 — a member is non-selectable in bulk mode.
        if (isSelectMode && isMember) return;
        if (isSelectMode) onToggleSelect?.(item);
        else onPress(item);
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={isSelectMode && isMember && memberLabel ? `${memberLabel}. Not selectable.` : undefined}
      style={{
        alignItems: 'center',
        flexDirection: 'row',
        gap: spacing.md,
        paddingVertical: spacing.sm,
      }}>
      <View
        style={{
          alignItems: 'center',
          backgroundColor: theme.colors.card,
          borderRadius: radius.md,
          height: 56,
          justifyContent: 'center',
          overflow: 'hidden',
          width: 56,
        }}>
        {imageUri ? (
          <Image contentFit="cover" source={{ uri: imageUri }} transition={motion.duration.crossfade} style={{ height: '100%', width: '100%' }} />
        ) : (
          <AppIcon color={theme.colors.subtleText} name="shirt" size={20} />
        )}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="itemTitle" numberOfLines={2}>
          {item.title}
        </AppText>
        {brand ? (
          <AppText variant="metadata" tone="muted" numberOfLines={1}>
            {brand}
          </AppText>
        ) : null}
        {isMember && memberLabel ? (
          <AppText variant="metadata" tone="muted" numberOfLines={1}>
            {memberLabel}
          </AppText>
        ) : null}
      </View>
      {isSelectMode && !isMember ? (
        <View
          style={{
            alignItems: 'center',
            backgroundColor: isSelected ? theme.colors.text : 'transparent',
            borderColor: isSelected ? theme.colors.text : theme.colors.border,
            borderRadius: radius.pill,
            borderWidth: 1,
            height: 24,
            justifyContent: 'center',
            width: 24,
          }}>
          {isSelected ? <AppIcon color={theme.colors.inverseText} name="check" size={14} /> : null}
        </View>
      ) : null}
    </PressableScale>
  );
});

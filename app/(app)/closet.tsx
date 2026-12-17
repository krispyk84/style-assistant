import React, { useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SegmentedControl } from '@/components/ui/segmented-control';
import { spacing } from '@/constants/theme';
import { ClosetItemSheetView } from '@/components/closet/ClosetItemSheetView';
import { GenerateOutfitsModal } from '@/components/closet/GenerateOutfitsModal';
import { ItemWardrobesSheet } from '@/components/closet/ItemWardrobesSheet';
import { useGenerateOutfits } from '@/components/closet/useGenerateOutfits';
import { WardrobeManagerSheet } from '@/components/closet/WardrobeManagerSheet';
import { WardrobePickerSheet } from '@/components/closet/WardrobePickerSheet';
import { closetService } from '@/services/closet';
import { useWardrobes } from '@/hooks/use-wardrobes';
import { useToast } from '@/components/ui/toast-provider';
import { loadAppSettings, saveAppSettings } from '@/lib/app-settings-storage';
import { incrementClosetItemCounter } from '@/lib/closet-storage';
import { db } from '@/lib/db/client';
import { countItemsNeedingAttention } from '@/lib/garment-care/care-service';
import { buildAroundClosetItemRoute } from '@/lib/look-route';
import type { ClosetItem } from '@/types/closet';
import {
  buildCategories, cellWidthForDensity, chunkIntoRows, coerceClosetDensity,
  DEFAULT_CLOSET_DENSITY, groupByCategory, resolveEffectiveDensity,
  type ClosetDensity, type ClosetSection,
} from './closet-grid-utils';
import { FragranceClosetSection } from './FragranceClosetSection';
import { useClosetData } from './useClosetData';
import { useClosetNavigation } from './useClosetNavigation';
import { scopeItemsToWardrobe, type WardrobeMemberIds } from '@/lib/wardrobes/closet-scope';
import { CLOSET_COLLECTION_OPTIONS, ClosetScreenView, type ClosetCollection } from './ClosetScreenView';

// Categories excluded from Help Me Pick eligibility (accessories + shoes)
const HELP_ME_PICK_EXCLUDED = new Set([
  'Shoes', 'Sneakers', 'Loafers', 'Boots',
  'Belt', 'Bag', 'Watch', 'Scarf', 'Hat', 'Tie', 'Socks', 'Sunglasses',
]);

export default function ClosetScreen() {
  // ── Clothing / Fragrances split — purely a render switch; useClosetData's
  // polling and every other garment hook below runs unconditionally exactly
  // as before, so the Clothing tab's behavior stays byte-identical. ─────────
  const [closetSection, setClosetSection] = useState<ClosetCollection>('Clothing');
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();

  // ── Density (Craft Pass 08, WP3) — the user's persisted preference, loaded
  // once on mount; `effectiveDensity` clamps 4 columns where the viewport
  // or text size doesn't permit it. The grid chunks at the effective
  // density so rows never re-chunk mid-scroll on a resize. ───────────────
  const [density, setDensity] = useState<ClosetDensity>(DEFAULT_CLOSET_DENSITY);
  useEffect(() => {
    let cancelled = false;
    void loadAppSettings().then((settings) => {
      if (!cancelled) setDensity(coerceClosetDensity(settings.closetDensity));
    });
    return () => { cancelled = true; };
  }, []);
  const { width: screenWidth, fontScale } = useWindowDimensions();
  const effectiveDensity = resolveEffectiveDensity(density, { width: screenWidth, fontScale });
  const isFourAllowed = effectiveDensity === 4 || density !== 4;

  function handleDensityChange(next: ClosetDensity) {
    setDensity(next);
    void saveAppSettings({ closetDensity: next });
  }

  // ── Step 1: Data — items, loading, polling, categories, sections ──────────
  const { items, setItems, isLoading, loadError, loadItems } = useClosetData(effectiveDensity);

  // Project Swiss ER07 (Round 3): the Closet tools menu's Care row needs a
  // real needs-attention count instead of always defaulting to 0 — same
  // shared logic the Care Dashboard's own "Needs attention" section uses
  // (lib/garment-care/care-service.ts's countItemsNeedingAttention), not a
  // second computation. Recomputed whenever the item list changes; a stale
  // count for one load cycle is an acceptable approximation for a badge
  // number, not the row list itself.
  const [careNeedsAttentionCount, setCareNeedsAttentionCount] = useState(0);
  useEffect(() => {
    let isMounted = true;
    void countItemsNeedingAttention(items, db).then((count) => {
      if (isMounted) setCareNeedsAttentionCount(count);
    });
    return () => {
      isMounted = false;
    };
  }, [items]);

  // ── Wardrobes (C03) — collection-scoped browsing ─────────────────────────
  // The scope filter lives here, between useClosetData and
  // useClosetNavigation: the scoped items array flows through the same
  // pure helpers (buildCategories / groupByCategory / chunkIntoRows) that
  // useClosetData uses, so category grouping, search, sorting and density
  // all operate on the scoped set with no changes to the gallery internals.
  // `eligibleItemCount` below stays on the FULL closet — the tools gating
  // is about whole-closet capability, not the current view.
  const {
    wardrobes: wardrobeList, isLoading: wardrobesLoading, getMemberIds, addMembers: addWardrobeMembers,
  } = useWardrobes();
  const [activeWardrobeId, setActiveWardrobeId] = useState<string | null>(null);
  // The browsing scope's member ids, tagged with the wardrobe they belong
  // to (F5). Null while the ids for the current scope are loading — the
  // scope must never fall through to the full list on a null/stale set.
  const [activeWardrobeMemberIds, setActiveWardrobeMemberIds] = useState<WardrobeMemberIds | null>(null);

  useEffect(() => {
    if (!activeWardrobeId) {
      setActiveWardrobeMemberIds(null);
      return;
    }
    let cancelled = false;
    // Clear the previous scope's ids immediately: while the new scope's
    // ids are loading, the grid must not show the old scope's members
    // (stale) or fall through to the full list (the F5 flash).
    setActiveWardrobeMemberIds(null);
    void getMemberIds(activeWardrobeId).then((ids) => {
      if (!cancelled) setActiveWardrobeMemberIds({ wardrobeId: activeWardrobeId, ids });
    });
    return () => { cancelled = true; };
  }, [activeWardrobeId, getMemberIds]);

  // F5 — true while the current scope's member ids are loading or belong
  // to a different wardrobe. The grid shows the skeleton then, never the
  // full list and never the previous scope's members under the new header.
  const isScopeLoading =
    activeWardrobeId !== null &&
    (activeWardrobeMemberIds === null || activeWardrobeMemberIds.wardrobeId !== activeWardrobeId);

  const scopedItems = useMemo(
    () => scopeItemsToWardrobe(items, activeWardrobeId, activeWardrobeMemberIds),
    [items, activeWardrobeId, activeWardrobeMemberIds],
  );
  const scopedCategories = useMemo(() => buildCategories(scopedItems), [scopedItems]);
  const scopedSections = useMemo((): ClosetSection[] => {
    const grouped = groupByCategory(scopedItems);
    return Object.keys(grouped)
      .sort((a, b) => a.localeCompare(b))
      .map((cat) => ({ title: cat, data: chunkIntoRows(grouped[cat]!, effectiveDensity) }));
  }, [scopedItems, effectiveDensity]);

  // ── Bulk source (F1) — the full eligible inventory, derived from the
  // same pure helpers. Bulk-assignment mode reads from THIS, never from
  // the browsing scope above: the destination wardrobe's member list
  // must never be the selection source (an empty wardrobe would show an
  // empty grid with nothing to add). The destination stays
  // `bulkTargetWardrobeId` for the whole operation; changing the source
  // never changes the destination.
  const bulkItems = items;
  const bulkCategories = useMemo(() => buildCategories(bulkItems), [bulkItems]);
  const bulkSections = useMemo((): ClosetSection[] => {
    const grouped = groupByCategory(bulkItems);
    return Object.keys(grouped)
      .sort((a, b) => a.localeCompare(b))
      .map((cat) => ({ title: cat, data: chunkIntoRows(grouped[cat]!, effectiveDensity) }));
  }, [bulkItems, effectiveDensity]);

  // A wardrobe deleted elsewhere (e.g. from the manager sheet) drops out
  // of the list — fall back to All my closet rather than scoping to a
  // wardrobe that no longer exists. The guard requires a confirmed fresh
  // load (`!wardrobesLoading`): the shared store loads once at app start,
  // and a create refreshes it before the new id is ever selected, so by
  // the time this effect can fire, a missing id is genuinely gone — never
  // a stale-list false negative (the F0 defect: the per-instance list
  // could be stale, and this effect silently dropped the scope to a
  // just-created wardrobe).
  useEffect(() => {
    if (!wardrobesLoading && activeWardrobeId && !wardrobeList.some((w) => w.id === activeWardrobeId)) {
      setActiveWardrobeId(null);
    }
  }, [wardrobesLoading, activeWardrobeId, wardrobeList]);

  // ── Step 2: Navigation — consumes scoped items and sections ──────────────
  const {
    selectedCategory, setSelectedCategory,
    setPendingScrollItemId,
    filterModalVisible, setFilterModalVisible,
    addModalVisible, setAddModalVisible,
    editingItem, setEditingItem,
    sortMode, setSortMode,
    useFlatList,
    filteredRows,
    searchOpen, setSearchOpen,
    searchQuery, setSearchQuery,
    searchResults,
    flatListRef, sectionListRef,
    isPairSelectMode, togglePairSelectMode,
    pairSelectedIds, togglePairItemSelected, exitPairSelectMode,
    startPairSelectMode,
    isBulkSelectMode, bulkSelectedIds, bulkTargetWardrobeId,
    startBulkSelectMode, toggleBulkItemSelected, exitBulkSelectMode,
    addBulkItems, removeBulkItems,
  } = useClosetNavigation({ items: scopedItems, sections: scopedSections, bulkItems, bulkSections, columnCount: effectiveDensity });
  const [isCreatingPair, setIsCreatingPair] = useState(false);
  const [pairError, setPairError] = useState<string | null>(null);
  // Only the sheet opened right after creating a pair should start in edit
  // mode — a normal tap on any other item should still open read-only.
  const [openInEditMode, setOpenInEditMode] = useState(false);

  // Keep the open item sheet in sync with useClosetData's background poll.
  // editingItem is a separate snapshot taken once, on open — without this,
  // a sketch finishing (sketchStatus flipping pending -> ready/failed) while
  // the sheet is open would update the grid behind it but never reach the
  // open modal, which would just sit on "Sketch generating..." forever even
  // though generation had actually finished.
  useEffect(() => {
    setEditingItem((current) => {
      if (!current) return current;
      return items.find((i) => i.id === current.id) ?? current;
    });
  }, [items, setEditingItem]);

  // ── Step 4: Build from closet ─────────────────────────────────────────────
  // Help Me Pick moved into Style a piece in WP3 (its anchor-discovery
  // capability lives there now); nothing here mounts it any more.
  // Wardrobe intelligence lives on its own screen now (WP4); the old
  // ClosetAnalyzerModal is gone — the tools menu navigates to
  // /wardrobe-intelligence instead of opening a modal.
  const generateOutfits = useGenerateOutfits();

  // ── Cell width — purely a render calculation ──────────────────────────────
  const cellWidth = useMemo(
    () => cellWidthForDensity(screenWidth, effectiveDensity),
    [screenWidth, effectiveDensity],
  );

  const eligibleItemCount = useMemo(
    () => items.filter((item) => !HELP_ME_PICK_EXCLUDED.has(item.category)).length,
    [items],
  );

  // ── Cross-hook coordinators ───────────────────────────────────────────────

  function handleItemSaved(updated: ClosetItem) {
    setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    setEditingItem(updated); // keep modal open in view mode with fresh data
  }

  function handleItemDeleted(id: string) {
    setItems((prev) => prev.filter((i) => i.id !== id));
    setEditingItem(null);
  }

  // Re-inserts an item removed via handleItemDeleted if the user taps Undo
  // on the removal toast — position doesn't matter since the grid re-sorts
  // by category/recency on every render anyway.
  function handleItemRestored(item: ClosetItem) {
    setItems((prev) => [item, ...prev]);
  }

  // Critical sequencing — order is non-negotiable:
  // 1. Clear filter (switches list to SectionList)
  // 2. Arm scroll before loadItems resolves (guard absorbs the race)
  // 3. Fetch so new item appears and sections update
  function handleNewItemSaved(savedItem: ClosetItem) {
    setSelectedCategory(null);
    setPendingScrollItemId(savedItem.id);
    void loadItems();
  }

  // ── Tile long-press shortcuts (Project Swiss Package 05 — #43) ──────────
  // "Build around this" mirrors Item Detail's primary action exactly: the
  // same anchor bookkeeping and the same Style a piece CONFIGURATION route
  // (buildAroundClosetItemRoute) — never a generation call. "Wardrobes"
  // opens the item's membership sheet (Package 02's temporary checkmarks +
  // single Done, unchanged). Both run from the sheet's onDismissed, so no
  // navigation or sheet presents over the leaving menu.
  const [wardrobesItem, setWardrobesItem] = useState<ClosetItem | null>(null);

  function handleBuildAroundItem(item: ClosetItem) {
    void incrementClosetItemCounter(item.id, 'anchorToOutfitCount');
    void closetService.recordAnchorUsed(item.id);
    router.push(buildAroundClosetItemRoute(item) as never);
  }

  // ── Wardrobes (C02/C03) — picker/manager sheets + bulk assignment ──────
  // The picker closes itself after a selection (its onDismissed fires the
  // parent's onClose), so these handlers never hide it directly.
  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerMode, setPickerMode] = useState<'browse' | 'bulk-target'>('browse');
  const [managerVisible, setManagerVisible] = useState(false);
  const [isCommittingBulk, setIsCommittingBulk] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  function handleWardrobeSelect(collectionId: string | null) {
    setActiveWardrobeId(collectionId);
    // Selection is per-view: switching wardrobes exits pair/bulk modes.
    exitPairSelectMode();
    exitBulkSelectMode();
  }

  function handleAddToWardrobePress() {
    // Tools-menu entry: if a wardrobe is already active, bulk-add into it;
    // otherwise pick the target wardrobe first.
    if (activeWardrobeId) {
      startBulkSelectMode(undefined, activeWardrobeId);
    } else {
      setPickerMode('bulk-target');
      setPickerVisible(true);
    }
  }

  function handleBulkTargetSelect(collectionId: string | null) {
    // bulk-target mode hides All my closet, so this is always a wardrobe —
    // but guard anyway: no target means no bulk mode.
    if (collectionId) startBulkSelectMode(undefined, collectionId);
  }

  async function handleCommitBulk() {
    if (!bulkTargetWardrobeId || bulkSelectedIds.length === 0 || isCommittingBulk) return;
    setIsCommittingBulk(true);
    setBulkError(null);
    try {
      // Defense-in-depth (F2/F5): exclude any ids that are already
      // members of the destination — e.g. tapped in the brief window
      // before the member ids finished loading. The repository would
      // skip them anyway, but filtering here keeps the selection count
      // and the toast honest.
      const knownMembers = bulkTargetMemberIds ?? new Set<string>();
      const toAdd = bulkSelectedIds.filter((id) => !knownMembers.has(id));
      // addWardrobeMembers is idempotent — re-adding a member is a no-op —
      // and returns the actual added count.
      const added = toAdd.length > 0 ? await addWardrobeMembers(bulkTargetWardrobeId, toAdd) : 0;
      // Refresh the scope's member ids when the destination is the
      // already-active wardrobe: the scope effect only refetches when the
      // active id CHANGES, so without this the grid would stay stale
      // until the next navigation. (When the destination differs, the
      // setActiveWardrobeId below triggers the effect's own refetch.)
      // This corrects the F3 handler, which assumed a refresh token
      // existed — it doesn't; the store's refresh only reloads the list.
      if (added > 0 && bulkTargetWardrobeId === activeWardrobeId) {
        const ids = await getMemberIds(bulkTargetWardrobeId);
        setActiveWardrobeMemberIds({ wardrobeId: bulkTargetWardrobeId, ids });
      }
      // Commit-and-return (F3): land on the populated destination, with
      // the new members in view.
      setActiveWardrobeId(bulkTargetWardrobeId);
      exitBulkSelectMode();
      const name = bulkTargetWardrobeName ?? 'wardrobe';
      showToast(
        added > 0
          ? `Added ${added} piece${added === 1 ? '' : 's'} to ${name}.`
          : `Those pieces are already in ${name}.`,
      );
    } catch (e) {
      setBulkError(e instanceof Error ? e.message : 'Could not add those pieces.');
    } finally {
      setIsCommittingBulk(false);
    }
  }

  const bulkTargetWardrobeName = bulkTargetWardrobeId
    ? (wardrobeList.find((w) => w.id === bulkTargetWardrobeId)?.name ?? null)
    : null;

  // ── Bulk member ids (F2) — the destination wardrobe's current members,
  // loaded when bulk mode starts so existing members can be marked
  // "Already in <wardrobe>" and made non-selectable. Cleared on exit.
  // (The browsing-scope member ids above are a separate set — the
  // destination's members, not the browsing scope's.)
  const [bulkTargetMemberIds, setBulkTargetMemberIds] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!isBulkSelectMode || !bulkTargetWardrobeId) {
      setBulkTargetMemberIds(null);
      return;
    }
    let cancelled = false;
    void getMemberIds(bulkTargetWardrobeId)
      .then((ids) => {
        if (!cancelled) setBulkTargetMemberIds(ids);
      })
      .catch(() => {
        // A failed member load degrades to "no known members" rather than
        // blocking the whole selection flow; the repository still guards
        // against duplicate membership on commit.
        if (!cancelled) setBulkTargetMemberIds(new Set());
      });
    return () => {
      cancelled = true;
    };
  }, [isBulkSelectMode, bulkTargetWardrobeId, getMemberIds]);

  // The view's categories / sections / count follow the active source:
  // in bulk mode the full inventory (F1), otherwise the browsing scope.
  // The hook's filteredRows/searchResults already switch the same way.
  const activeCategories = isBulkSelectMode ? bulkCategories : scopedCategories;
  const activeSections = isBulkSelectMode ? bulkSections : scopedSections;
  const activeItemCount = isBulkSelectMode ? items.length : scopedItems.length;
  // itemIds is exactly 2 by construction — togglePairItemSelected caps selection at 2,
  // and the "Create Pair" action is only reachable once pairSelectedIds.length === 2.
  async function handleCreatePair() {
    if (pairSelectedIds.length !== 2 || isCreatingPair) return;
    setIsCreatingPair(true);
    setPairError(null);
    const response = await closetService.createPairedItem([pairSelectedIds[0]!, pairSelectedIds[1]!]);
    setIsCreatingPair(false);
    if (!response.success || !response.data) {
      setPairError(response.error?.message ?? 'Could not create the pair. Please try again.');
      return;
    }
    exitPairSelectMode();
    setSelectedCategory(null);
    await loadItems(); // picks up the new pending-sketch item and starts polling it
    setOpenInEditMode(true);
    setEditingItem(response.data); // open the new item for rename/recategorize right away
  }

  if (closetSection === 'Fragrances') {
    return (
      <View style={{ flex: 1 }}>
        <View style={{ paddingHorizontal: spacing.lg, paddingTop: insets.top + spacing.sm }}>
          <SegmentedControl options={CLOSET_COLLECTION_OPTIONS} value={closetSection} onChange={setClosetSection} />
        </View>
        <FragranceClosetSection />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <ClosetScreenView
        isLoading={isLoading || isScopeLoading}
        loadError={loadError}
        onRetryLoad={() => void loadItems()}
        itemCount={activeItemCount}
        fullItemCount={items.length}
        eligibleItemCount={eligibleItemCount}
        categories={activeCategories}
        sections={activeSections}
        closetSection={closetSection}
        onSectionChange={setClosetSection}
        density={density}
        effectiveDensity={effectiveDensity}
        isFourAllowed={isFourAllowed}
        onDensityChange={handleDensityChange}
        selectedCategory={selectedCategory}
        filteredRows={filteredRows}
        filterModalVisible={filterModalVisible}
        onFilterPress={() => setFilterModalVisible(true)}
        onCategorySelect={(cat) => { setSelectedCategory(cat); setFilterModalVisible(false); }}
        onFilterModalClose={() => setFilterModalVisible(false)}
        sortMode={sortMode}
        onToggleSort={() => {
          setSortMode((m) => {
            const next = m === 'category' ? 'recent' : 'category';
            if (next === 'recent') setSelectedCategory(null);
            return next;
          });
        }}
        useFlatList={useFlatList}
        addModalVisible={addModalVisible}
        onAddPress={() => setAddModalVisible(true)}
        onAddModalClose={() => setAddModalVisible(false)}
        onNewItemSaved={handleNewItemSaved}
        onStyleAPiecePress={() =>
          router.push({
            pathname: '/create-look',
            params: { fresh: String(Date.now()), ...(activeWardrobeId ? { collectionId: activeWardrobeId } : {}) },
          } as never)
        }
        onAnalysePress={() => router.push('/wardrobe-intelligence' as never)}
        onGenerateOutfitsPress={() => generateOutfits.open(activeWardrobeId ?? undefined)}
        onFitCheckPress={() => router.push('/closet-fit-check' as never)}
        onCareDashboardPress={() => router.push('/care-dashboard' as never)}
        careNeedsAttentionCount={careNeedsAttentionCount}
        searchOpen={searchOpen}
        searchQuery={searchQuery}
        searchResults={searchResults}
        onSearchToggle={() => {
          setSearchOpen((open) => {
            if (open) setSearchQuery('');
            return !open;
          });
        }}
        onSearchQueryChange={setSearchQuery}
        cellWidth={cellWidth}
        onPressItem={(item) => { setOpenInEditMode(false); setEditingItem(item); }}
        onEditItem={(item) => { setOpenInEditMode(true); setEditingItem(item); }}
        onStartPairWithItem={startPairSelectMode}
        onBuildAroundItem={handleBuildAroundItem}
        onItemWardrobes={setWardrobesItem}
        flatListRef={flatListRef}
        sectionListRef={sectionListRef}
        isPairSelectMode={isPairSelectMode}
        onTogglePairSelectMode={togglePairSelectMode}
        pairSelectedIds={pairSelectedIds}
        onTogglePairItemSelected={togglePairItemSelected}
        onCreatePair={() => void handleCreatePair()}
        isCreatingPair={isCreatingPair}
        pairError={pairError}
        activeWardrobeId={activeWardrobeId}
        wardrobes={wardrobeList}
        wardrobesLoading={wardrobesLoading}
        onWardrobePress={() => { setPickerMode('browse'); setPickerVisible(true); }}
        onAddToWardrobePress={handleAddToWardrobePress}
        onAddItemsToWardrobe={() => startBulkSelectMode(undefined, activeWardrobeId)}
        isBulkSelectMode={isBulkSelectMode}
        bulkSelectedIds={bulkSelectedIds}
        onToggleBulkItemSelected={toggleBulkItemSelected}
        bulkTargetWardrobeName={bulkTargetWardrobeName}
        bulkMemberItemIds={bulkTargetMemberIds}
        onAddBulkItems={addBulkItems}
        onRemoveBulkItems={removeBulkItems}
        onCommitBulk={() => void handleCommitBulk()}
        onExitBulkSelectMode={exitBulkSelectMode}
        isCommittingBulk={isCommittingBulk}
        bulkError={bulkError}
      />
      {pickerVisible ? (
        <WardrobePickerSheet
          mode={pickerMode}
          variant="curated"
          value={activeWardrobeId}
          onSelect={pickerMode === 'bulk-target' ? handleBulkTargetSelect : handleWardrobeSelect}
          onClose={() => setPickerVisible(false)}
          onManageWardrobes={() => { setPickerVisible(false); setManagerVisible(true); }}
        />
      ) : null}
      {managerVisible ? (
        <WardrobeManagerSheet variant="curated" onClose={() => setManagerVisible(false)} />
      ) : null}
      {editingItem !== null ? (
        <ClosetItemSheetView
          item={editingItem}
          startInEditMode={openInEditMode}
          onClose={() => setEditingItem(null)}
          onSaved={handleItemSaved}
          onDeleted={handleItemDeleted}
          onRestore={handleItemRestored}
        />
      ) : null}
      {wardrobesItem ? (
        <ItemWardrobesSheet
          itemId={wardrobesItem.id}
          itemTitle={wardrobesItem.title}
          onClose={() => setWardrobesItem(null)}
        />
      ) : null}
      <GenerateOutfitsModal hook={generateOutfits} />
    </View>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SegmentedControl } from '@/components/ui/segmented-control';
import { spacing } from '@/constants/theme';
import { ClosetItemSheetView } from '@/components/closet/ClosetItemSheetView';
import { GenerateOutfitsModal } from '@/components/closet/GenerateOutfitsModal';
import { useGenerateOutfits } from '@/components/closet/useGenerateOutfits';
import { closetService } from '@/services/closet';
import { loadAppSettings, saveAppSettings } from '@/lib/app-settings-storage';
import type { ClosetItem } from '@/types/closet';
import {
  cellWidthForDensity, coerceClosetDensity, DEFAULT_CLOSET_DENSITY, resolveEffectiveDensity,
  type ClosetDensity,
} from './closet-grid-utils';
import { FragranceClosetSection } from './FragranceClosetSection';
import { useClosetData } from './useClosetData';
import { useClosetNavigation } from './useClosetNavigation';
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
  const { items, setItems, isLoading, loadItems, categories, sections } = useClosetData(effectiveDensity);

  // ── Step 2: Navigation — consumes items and sections from step 1 ──────────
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
  } = useClosetNavigation({ items, sections, columnCount: effectiveDensity });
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
        isLoading={isLoading}
        itemCount={items.length}
        eligibleItemCount={eligibleItemCount}
        categories={categories}
        sections={sections}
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
        onStyleAPiecePress={() => router.push({ pathname: '/create-look', params: { fresh: String(Date.now()) } } as never)}
        onAnalysePress={() => router.push('/wardrobe-intelligence' as never)}
        onGenerateOutfitsPress={generateOutfits.open}
        onFitCheckPress={() => router.push('/closet-fit-check' as never)}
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
        flatListRef={flatListRef}
        sectionListRef={sectionListRef}
        isPairSelectMode={isPairSelectMode}
        onTogglePairSelectMode={togglePairSelectMode}
        pairSelectedIds={pairSelectedIds}
        onTogglePairItemSelected={togglePairItemSelected}
        onCreatePair={() => void handleCreatePair()}
        isCreatingPair={isCreatingPair}
        pairError={pairError}
      />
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
      <GenerateOutfitsModal hook={generateOutfits} />
    </View>
  );
}

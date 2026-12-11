// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef, useMemo, useState } from 'react';

import type { ClosetItem } from '@/types/closet';
import { buildCategories, chunkIntoRows, groupByCategory, type ClosetSection, type ClosetRow } from '@/app/(app)/closet-grid-utils';
import { scopeItemsToWardrobe, type WardrobeMemberIds } from '@/lib/wardrobes/closet-scope';
import { useClosetNavigation } from '@/app/(app)/useClosetNavigation';
import type { WardrobeCollection } from '@/hooks/use-wardrobes';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// F6 (Collections membership defect): the end-to-end integration suite for
// the Closet + wardrobe bulk flow, on a representative ~200-item fixture.
// It mounts the REAL ClosetScreenView driven by the REAL
// useClosetNavigation hook, with a stubbed data layer (the service/
// repository round-trips are covered by wardrobe-service.test.ts, the
// generation seam by wardrobe-scope.test.ts). The harness mirrors
// closet.tsx's coordination (scope via scopeItemsToWardrobe, bulk source
// = full inventory, mode-aware categories/sections, commit-and-return
// with a toast) so the suite proves the pieces compose — and it
// reproduces Karim's exact journey: populated closet → open an empty
// collection → Choose from my closet → select → confirm → view the
// populated collection.
//
// The one thing this suite does NOT cover is the full app shell
// (closet.tsx itself, expo-router, the live DB): that stays a
// physical-device verification item, as for the whole feature.

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as never}</div>,
  ScrollView: (props: { children?: unknown }) => <div>{props.children as never}</div>,
  TextInput: () => null,
  Platform: { OS: 'ios' },
  FlatList: (props: {
    data?: unknown[];
    keyExtractor?: (item: unknown, index: number) => string;
    renderItem?: (info: { item: unknown; index: number }) => unknown;
    ListHeaderComponent?: unknown;
    ListEmptyComponent?: unknown;
    onViewableItemsChanged?: (info: { viewableItems: { item?: unknown }[] }) => void;
    onScrollToIndexFailed?: (info: unknown) => void;
  }) => {
    const data = props.data ?? [];
    return (
      <div data-testid="flat-list">
        {props.ListHeaderComponent as never}
        {data.map((item, index) => (
          <div key={props.keyExtractor ? props.keyExtractor(item, index) : index}>
            {props.renderItem?.({ item, index }) as never}
          </div>
        ))}
        {data.length === 0 ? (props.ListEmptyComponent as never) : null}
      </div>
    );
  },
  SectionList: (props: {
    sections?: { title: string; data: unknown[] }[];
    keyExtractor?: (item: unknown, index: number) => string;
    renderItem?: (info: { item: unknown; index: number; section: unknown }) => unknown;
    renderSectionHeader?: (info: { section: { title: string } }) => unknown;
    ListHeaderComponent?: unknown;
    ListEmptyComponent?: unknown;
    onViewableItemsChanged?: (info: { viewableItems: { item?: unknown }[] }) => void;
  }) => {
    const hasData = (props.sections ?? []).some((s) => s.data.length > 0);
    return (
      <div data-testid="section-list">
        {props.ListHeaderComponent as never}
        {props.sections?.flatMap((section, si) => [
          <div key={`header-${si}`}>{props.renderSectionHeader?.({ section }) as never}</div>,
          ...section.data.map((item, i) => (
            <div key={props.keyExtractor ? props.keyExtractor(item, i) : `${si}-${i}`}>
              {props.renderItem?.({ item, index: i, section }) as never}
            </div>
          )),
        ])}
        {!hasData ? (props.ListEmptyComponent as never) : null}
      </div>
    );
  },
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: { children?: unknown; edges?: string[] }) => <div>{props.children as never}</div>,
}));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('@/components/ui/app-text', () => ({
  // Forwards testID so the device-QA hooks are observable here (the real
  // AppText accepts testID; the mock must not swallow it).
  AppText: (props: { children?: unknown; testID?: string }) => <span data-testid={props.testID}>{props.children as never}</span>,
  textRoleStyle: () => ({ fontFamily: 'Switzer-Regular', fontSize: 16 }),
}));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: (e: unknown) => void; accessibilityLabel?: string; accessibilityHint?: string; testID?: string }) => (
    <div role="button" aria-label={props.accessibilityLabel} aria-description={props.accessibilityHint} data-testid={props.testID} onClick={(e) => props.onPress?.(e)}>
      {props.children as never}
    </div>
  ),
}));
vi.mock('@/components/ui/primary-button', () => ({
  PrimaryButton: (props: { label: string; onPress?: () => void; disabled?: boolean; testID?: string }) => (
    <button data-testid={props.testID} disabled={props.disabled} onClick={() => props.onPress?.()}>
      {props.label}
    </button>
  ),
}));
vi.mock('@/components/ui/skeleton', () => ({ SkeletonGrid: () => null }));
vi.mock('@/components/ui/empty-state', () => ({
  EmptyState: (props: { title: string; message: string; actionLabel?: string; onAction?: () => void; titleTestID?: string; actionTestID?: string }) => (
    <div data-testid="empty-state">
      <span data-testid={props.titleTestID}>{props.title}</span>
      <span>{props.message}</span>
      {props.actionLabel ? <button data-testid={props.actionTestID} onClick={() => props.onAction?.()}>{props.actionLabel}</button> : null}
    </div>
  ),
}));
vi.mock('@/components/ui/segmented-control', () => ({ SegmentedControl: () => null }));
vi.mock('@/components/ui/vesture-orbit', () => ({ VestureOrbit: () => null }));
// Package 01: the compact persistent bar renders its controls only while visible (it starts hidden).
vi.mock('@/components/ui/compact-nav-bar', () => ({
  CompactNavBar: (props: { visible: boolean; children?: unknown }) => (props.visible ? <div data-testid="compact-nav">{props.children as never}</div> : null),
}));
vi.mock('@/components/ui/bottom-sheet-modal', () => ({ BottomSheetModal: () => null }));
vi.mock('@/components/closet/CategoryFilterModal', () => ({ CategoryFilterModal: () => null }));
vi.mock('@/components/closet/ClosetToolsMenu', () => ({ ClosetToolsMenu: () => null }));
vi.mock('@/components/closet/ClosetViewOptions', () => ({ ClosetViewOptions: () => null }));
// The real header "+" affordance (onAddItems) — F7's fix for "I can't
// easily add more items to a populated wardrobe" — is stubbed through
// so this suite can drive the exact header button Karim will tap,
// rather than only the synthetic "Enter bulk mode" test affordance
// below (which stands in for the tools-menu path, mocked out above).
vi.mock('@/components/closet/WardrobeSelector', () => ({
  WardrobeSelector: (props: { onAddItems?: () => void }) =>
    props.onAddItems ? <button onClick={props.onAddItems}>Add items (header)</button> : null,
}));
vi.mock('@/components/closet/save-to-closet-modal', () => ({ SaveToClosetModal: () => null }));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#1C1C1E',
        background: '#FFFFFF',
        border: '#E5E5EA',
        card: '#FFFFFF',
        danger: '#FF3B30',
        inverseText: '#FFFFFF',
        mutedText: '#6E6E73',
        subtleText: '#8E8E93',
        surface: '#FFFFFF',
        text: '#1C1C1E',
      },
    },
  }),
}));

const { ClosetScreenView } = await import('@/app/(app)/ClosetScreenView');

afterEach(() => {
  cleanup();
});

// ── Fixture: 200 items across 5 categories ──────────────────────────────────

const CATEGORIES = ['Shirts', 'Trousers', 'Knitwear', 'Blazers', 'Shoes'] as const;

function inventory(count: number): ClosetItem[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `item-${i + 1}`,
    title: `Item ${i + 1} ${CATEGORIES[i % CATEGORIES.length]}`,
    brand: 'Brand',
    size: '',
    category: CATEGORIES[i % CATEGORIES.length]!,
    uploadedImageUrl: `file:///images/closet-item-upload/${i + 1}.jpg`,
    uploadedImageThumbnailUrl: `file:///images/closet-item-upload/${i + 1}.thumb.jpg`,
    sketchImageUrl: `file:///images/closet-item-sketch/${i + 1}.jpg`,
    sketchImageThumbnailUrl: `file:///images/closet-item-sketch/${i + 1}.thumb.jpg`,
    sketchStatus: 'ready' as const,
    savedAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  }));
}

const BUSINESS: WardrobeCollection = {
  id: 'w-business',
  name: 'Business',
  description: null,
  createdAt: '2026-12-09T00:00:00.000Z',
  updatedAt: '2026-12-09T00:00:00.000Z',
  memberCount: 0,
};

const WEEKEND: WardrobeCollection = {
  ...BUSINESS,
  id: 'w-weekend',
  name: 'Weekend',
  memberCount: 5,
};

// The Weekend wardrobe's 5 pre-existing members (ids item-1..item-5).
const WEEKEND_MEMBERS = new Set(['item-1', 'item-2', 'item-3', 'item-4', 'item-5']);

// ── Harness: real hook + real view, stubbed data layer ──────────────────────
// Mirrors closet.tsx's coordination. The scope buttons are a test
// affordance (the real picker is covered by wardrobe-selector.test.tsx);
// everything else is the real wiring.

function Harness({ initialWardrobeId = null as string | null }) {
  const items = useMemo(() => inventory(200), []);
  const [wardrobes] = useState<WardrobeCollection[]>([BUSINESS, WEEKEND]);
  const [activeWardrobeId, setActiveWardrobeId] = useState<string | null>(initialWardrobeId);
  const [memberSets, setMemberSets] = useState<Record<string, Set<string>>>({
    'w-weekend': new Set(WEEKEND_MEMBERS),
  });
  const [toasts, setToasts] = useState<string[]>([]);
  const [isCommittingBulk, setIsCommittingBulk] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const density = 3 as const;
  const memberIds: WardrobeMemberIds | null = activeWardrobeId
    ? { wardrobeId: activeWardrobeId, ids: memberSets[activeWardrobeId] ?? new Set<string>() }
    : null;
  const scopedItems = useMemo(
    () => scopeItemsToWardrobe(items, activeWardrobeId, memberIds),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, activeWardrobeId, memberSets],
  );
  const scopedCategories = useMemo(() => buildCategories(scopedItems), [scopedItems]);
  const scopedSections = useMemo((): ClosetSection[] => {
    const grouped = groupByCategory(scopedItems);
    return Object.keys(grouped)
      .sort((a, b) => a.localeCompare(b))
      .map((cat) => ({ title: cat, data: chunkIntoRows(grouped[cat]!, density) }));
  }, [scopedItems]);
  const bulkCategories = useMemo(() => buildCategories(items), [items]);
  const bulkSections = useMemo((): ClosetSection[] => {
    const grouped = groupByCategory(items);
    return Object.keys(grouped)
      .sort((a, b) => a.localeCompare(b))
      .map((cat) => ({ title: cat, data: chunkIntoRows(grouped[cat]!, density) }));
  }, [items]);

  const nav = useClosetNavigation({
    items: scopedItems,
    sections: scopedSections,
    bulkItems: items,
    bulkSections,
    columnCount: density,
  });

  const activeItemCount = nav.isBulkSelectMode ? items.length : scopedItems.length;
  const activeCategories = nav.isBulkSelectMode ? bulkCategories : scopedCategories;
  const activeSections = nav.isBulkSelectMode ? bulkSections : scopedSections;
  const bulkTargetWardrobeName = nav.bulkTargetWardrobeId
    ? (wardrobes.find((w) => w.id === nav.bulkTargetWardrobeId)?.name ?? null)
    : null;
  const bulkMemberItemIds =
    nav.isBulkSelectMode && nav.bulkTargetWardrobeId
      ? (memberSets[nav.bulkTargetWardrobeId] ?? new Set<string>())
      : null;

  async function handleCommitBulk() {
    if (!nav.bulkTargetWardrobeId || nav.bulkSelectedIds.length === 0 || isCommittingBulk) return;
    setIsCommittingBulk(true);
    setBulkError(null);
    try {
      // The stubbed addMembers: only genuinely new ids are added
      // (duplicate guard, as the repository does), and it returns the
      // actual added count.
      const targetId = nav.bulkTargetWardrobeId;
      const known = memberSets[targetId] ?? new Set<string>();
      const toAdd = nav.bulkSelectedIds.filter((id) => !known.has(id));
      const added = toAdd.length;
      if (added > 0) {
        const next = new Set(known);
        for (const id of toAdd) next.add(id);
        setMemberSets((prev) => ({ ...prev, [targetId]: next }));
      }
      setActiveWardrobeId(targetId);
      nav.exitBulkSelectMode();
      const name = bulkTargetWardrobeName ?? 'wardrobe';
      setToasts((prev) => [
        ...prev,
        added > 0
          ? `Added ${added} piece${added === 1 ? '' : 's'} to ${name}.`
          : `Those pieces are already in ${name}.`,
      ]);
    } catch (e) {
      setBulkError(e instanceof Error ? e.message : 'Could not add those pieces.');
    } finally {
      setIsCommittingBulk(false);
    }
  }

  return (
    <div>
      {/* Test affordance: switch the browsing scope (the real picker
          sheet is covered by wardrobe-selector.test.tsx). */}
      <div data-testid="scope-switcher">
        <button onClick={() => setActiveWardrobeId(null)}>Scope: All</button>
        <button onClick={() => setActiveWardrobeId('w-business')}>Scope: Business</button>
        <button onClick={() => setActiveWardrobeId('w-weekend')}>Scope: Weekend</button>
        {/* Test affordance: enter bulk mode for the active wardrobe —
            the real entry for a non-empty wardrobe is the tools menu's
            "Add to wardrobe…", which is mocked to null here; the empty
            wardrobe's entry is its empty state's "Add items" button. */}
        <button onClick={() => nav.startBulkSelectMode(undefined, activeWardrobeId)}>Enter bulk mode</button>
      </div>
      <div data-testid="toasts">
        {toasts.map((t, i) => (
          <span key={i}>{t}</span>
        ))}
      </div>
      <ClosetScreenView
        isLoading={false}
        loadError={null}
        onRetryLoad={vi.fn()}
        itemCount={activeItemCount}
        fullItemCount={items.length}
        eligibleItemCount={items.length}
        categories={activeCategories}
        sections={activeSections}
        closetSection="Clothing"
        onSectionChange={vi.fn()}
        density={density}
        effectiveDensity={density}
        isFourAllowed
        onDensityChange={vi.fn()}
        selectedCategory={nav.selectedCategory}
        filteredRows={nav.filteredRows}
        filterModalVisible={false}
        onFilterPress={vi.fn()}
        onCategorySelect={nav.setSelectedCategory}
        onFilterModalClose={vi.fn()}
        sortMode={nav.sortMode}
        onToggleSort={vi.fn()}
        useFlatList
        addModalVisible={false}
        onAddPress={vi.fn()}
        onAddModalClose={vi.fn()}
        onNewItemSaved={vi.fn()}
        onStyleAPiecePress={vi.fn()}
        onAnalysePress={vi.fn()}
        onGenerateOutfitsPress={vi.fn()}
        onFitCheckPress={vi.fn()}
        searchOpen={nav.searchOpen}
        searchQuery={nav.searchQuery}
        searchResults={nav.searchResults}
        onSearchToggle={() => {
          nav.setSearchOpen((open) => {
            if (open) nav.setSearchQuery('');
            return !open;
          });
        }}
        onSearchQueryChange={nav.setSearchQuery}
        cellWidth={100}
        onPressItem={vi.fn()}
        onEditItem={vi.fn()}
        onStartPairWithItem={vi.fn()}
        flatListRef={createRef() as never}
        sectionListRef={createRef() as never}
        isPairSelectMode={false}
        onTogglePairSelectMode={vi.fn()}
        pairSelectedIds={[]}
        onTogglePairItemSelected={vi.fn()}
        onCreatePair={vi.fn()}
        isCreatingPair={false}
        pairError={null}
        activeWardrobeId={activeWardrobeId}
        wardrobes={wardrobes}
        wardrobesLoading={false}
        onWardrobePress={vi.fn()}
        onAddToWardrobePress={vi.fn()}
        onAddItemsToWardrobe={() => nav.startBulkSelectMode(undefined, activeWardrobeId)}
        isBulkSelectMode={nav.isBulkSelectMode}
        bulkSelectedIds={nav.bulkSelectedIds}
        onToggleBulkItemSelected={nav.toggleBulkItemSelected}
        bulkTargetWardrobeName={bulkTargetWardrobeName}
        bulkMemberItemIds={bulkMemberItemIds}
        onAddBulkItems={nav.addBulkItems}
        onRemoveBulkItems={nav.removeBulkItems}
        onCommitBulk={() => void handleCommitBulk()}
        onExitBulkSelectMode={nav.exitBulkSelectMode}
        isCommittingBulk={isCommittingBulk}
        bulkError={bulkError}
      />
    </div>
  );
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function tile(name: string) {
  return screen.getByRole('button', { name: new RegExp(name, 'i') });
}

function commitButton() {
  return screen.getByRole('button', { name: /Add \d+ piece/ });
}

describe('F6: Karim’s journey — populate an empty wardrobe end to end', () => {
  it('All my closet displays the authoritative inventory (200 items)', () => {
    render(<Harness />);
    // The count line reads "200 pieces" and the first + last items render.
    expect(screen.getByText('200 pieces')).toBeTruthy();
    expect(screen.getByText('Item 1 Shirts')).toBeTruthy();
    expect(screen.getByText('Item 200 Shoes')).toBeTruthy();
  });

  // GEN_CONSOLIDATION note: this test renders the 200-item fixture and
  // drives the full bulk journey — it takes ~3.5 s in isolation and ~9 s
  // under full-suite parallel load on a constrained VM, past the 5 s
  // default. The 15 s timeout is a test-infrastructure allowance for that
  // known slowness, not a product change.
  it('an empty collection can be populated end to end', async () => {
    render(<Harness />);
    // Open the empty Business wardrobe.
    fireEvent.click(screen.getByText('Scope: Business'));
    expect(screen.getByText('Business wardrobe')).toBeTruthy();
    expect(screen.getByText('0 pieces. Choose from my closet.')).toBeTruthy();

    // "Choose from my closet" enters bulk mode — and the grid is the FULL
    // inventory, not the empty wardrobe (the F1 defect, fixed).
    fireEvent.click(screen.getByText('Add items'));
    expect(screen.getByText('Choose pieces.')).toBeTruthy();
    expect(screen.getByText('Adding to Business.')).toBeTruthy();
    expect(screen.getByText('200 pieces')).toBeTruthy();
    expect(screen.getByText('Item 1 Shirts')).toBeTruthy();

    // Select three pieces and commit.
    fireEvent.click(tile('Item 1 Shirts'));
    fireEvent.click(tile('Item 2 Trousers'));
    fireEvent.click(tile('Item 3 Knitwear'));
    expect(screen.getByText('3 selected')).toBeTruthy();
    await act(async () => {
      fireEvent.click(commitButton());
    });
    // Discreet confirmation, then back on the populated collection.
    await waitFor(() => expect(screen.getByText('Added 3 pieces to Business.')).toBeTruthy());
    expect(screen.getByText('3 pieces')).toBeTruthy();
    expect(screen.getByText('Item 1 Shirts')).toBeTruthy();
    expect(screen.getByText('Item 2 Trousers')).toBeTruthy();
    expect(screen.getByText('Item 3 Knitwear')).toBeTruthy();
    expect(screen.queryByText('Choose pieces.')).toBeNull();
  }, 15000);

  it('F7: the header "+" affordance is the easy way to add more to an already-populated wardrobe', async () => {
    render(<Harness initialWardrobeId="w-weekend" />);
    // Weekend already has 5 members — the header button is present
    // (previously the only route here was the buried tools-menu item).
    const headerAddButton = screen.getByText('Add items (header)');
    fireEvent.click(headerAddButton);
    expect(screen.getByText('Choose pieces.')).toBeTruthy();
    expect(screen.getByText('Adding to Weekend.')).toBeTruthy();
    expect(screen.getAllByText('Already in Weekend')).toHaveLength(5);
  });

  it('F7: the header "+" affordance is absent for "All my closet" and for an empty wardrobe', () => {
    render(<Harness />);
    // All my closet (no active wardrobe) — nothing to add items "into".
    expect(screen.queryByText('Add items (header)')).toBeNull();
    // Empty Business wardrobe — its own dedicated empty-state "Add
    // items" button already covers this case.
    fireEvent.click(screen.getByText('Scope: Business'));
    expect(screen.getByText('Business wardrobe')).toBeTruthy();
    expect(screen.queryByText('Add items (header)')).toBeNull();
  });

  it('adding to a non-empty collection shows the full source inventory, with members marked', async () => {
    render(<Harness initialWardrobeId="w-weekend" />);
    // Weekend has 5 members; its scope shows only those 5.
    expect(screen.getByText('5 pieces')).toBeTruthy();
    fireEvent.click(screen.getByText('Enter bulk mode'));
    // Bulk mode: the full 200-item inventory is the source, and the 5
    // existing members are marked and non-selectable.
    expect(screen.getByText('200 pieces')).toBeTruthy();
    expect(screen.getAllByText('Already in Weekend')).toHaveLength(5);
    // Tapping a member does nothing — the selection stays empty.
    fireEvent.click(tile('Item 1 Shirts'));
    expect(screen.getByText('0 selected')).toBeTruthy();
    // A non-member selects normally.
    fireEvent.click(tile('Item 6 Shirts'));
    expect(screen.getByText('1 selected')).toBeTruthy();
  });

  it('select-all in bulk mode covers only the current view, excluding members', async () => {
    render(<Harness initialWardrobeId="w-weekend" />);
    fireEvent.click(screen.getByText('Enter bulk mode'));
    // Select all: 200 items minus the 5 members = 195.
    fireEvent.click(screen.getByText('Select all'));
    expect(screen.getByText('195 selected')).toBeTruthy();
    // Deselect all: back to none, still in bulk mode on Weekend.
    fireEvent.click(screen.getByText('Deselect all'));
    expect(screen.getByText('0 selected')).toBeTruthy();
    expect(screen.getByText('Adding to Weekend.')).toBeTruthy();
  });

  it('cancelling leaves membership unchanged', async () => {
    render(<Harness initialWardrobeId="w-weekend" />);
    fireEvent.click(screen.getByText('Enter bulk mode'));
    fireEvent.click(tile('Item 6 Shirts'));
    fireEvent.click(tile('Item 7 Trousers'));
    expect(screen.getByText('2 selected')).toBeTruthy();
    fireEvent.click(screen.getByText('Cancel'));
    // Back on the Weekend scope with its original 5 members, no toast.
    expect(screen.getByText('5 pieces')).toBeTruthy();
    expect(screen.queryByTestId('toasts')?.textContent).toBe('');
    expect(screen.queryByText('Choose pieces.')).toBeNull();
  });

  it('bulk selection persists when the search bar opens', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('Scope: Business'));
    fireEvent.click(screen.getByText('Add items'));
    fireEvent.click(tile('Item 1 Shirts'));
    expect(screen.getByText('1 selected')).toBeTruthy();
    // Opening search swaps the list to the (empty) search results, but
    // the pending selection and the bulk destination survive.
    fireEvent.click(screen.getByRole('button', { name: 'Search closet' }));
    expect(screen.getByText('1 selected')).toBeTruthy();
    expect(screen.getByText('Adding to Business.')).toBeTruthy();
  });
});

// ── Device QA: the Appium flow's locators ────────────────────────────────────
//
// The Mac-mini flow (e2e/device-qa/wardrobe-add-items.js) finds its
// elements by testID (accessibility id) or by the stable accessibility
// labels below. These tests pin the hooks on the real view, so a refactor
// that moves or drops a hook fails here instead of on Karim's phone.
// The WardrobeSelector / picker / manager hooks are pinned in
// components/closet/__tests__/device-qa-testids.test.tsx (those sheets
// are mocked out of this harness).

describe('Device QA: the Appium flow locators exist on the journey', () => {
  it('empty wardrobe exposes the Add-items hook', () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('Scope: Business'));
    expect(screen.getByTestId('closet-empty-title').textContent).toBe('Business wardrobe');
    expect(screen.getByTestId('closet-empty-add-items').textContent).toBe('Add items');
  });

  it('bulk mode exposes the banner, destination, count, bar, and tile hooks', () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('Scope: Business'));
    fireEvent.click(screen.getByText('Add items'));
    expect(screen.getByTestId('bulk-mode-banner').textContent).toBe('Choose pieces.');
    expect(screen.getByTestId('bulk-mode-destination').textContent).toBe('Adding to Business.');
    expect(screen.getByTestId('closet-count-line').textContent).toBe('200 pieces');
    expect(screen.getByTestId('bulk-selected-count').textContent).toBe('0 selected');
    expect(screen.getByTestId('bulk-select-all').textContent).toBe('Select all');
    expect(screen.getByTestId('bulk-cancel').textContent).toBe('Cancel');
    expect(screen.getByTestId('bulk-commit').textContent).toBe('Add 0 pieces');
    // Tiles carry their item id: the flow taps the first three and
    // re-uses the ids after commit to prove the same garments landed.
    expect(screen.getByTestId('closet-tile-item-1')).toBeTruthy();
    expect(screen.getByTestId('closet-tile-item-2')).toBeTruthy();
    expect(screen.getByTestId('closet-tile-item-3')).toBeTruthy();
  });

  it('after commit the same tile hooks are the populated wardrobe', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('Scope: Business'));
    fireEvent.click(screen.getByText('Add items'));
    fireEvent.click(tile('Item 1 Shirts'));
    fireEvent.click(tile('Item 2 Trousers'));
    fireEvent.click(tile('Item 3 Knitwear'));
    await act(async () => {
      fireEvent.click(commitButton());
    });
    await waitFor(() => expect(screen.getByText('Added 3 pieces to Business.')).toBeTruthy());
    expect(screen.getByTestId('closet-count-line').textContent).toBe('3 pieces');
    expect(screen.getByTestId('closet-tile-item-1')).toBeTruthy();
    expect(screen.getByTestId('closet-tile-item-2')).toBeTruthy();
    expect(screen.getByTestId('closet-tile-item-3')).toBeTruthy();
    // Bulk mode is gone — its hooks go with it.
    expect(screen.queryByTestId('bulk-mode-banner')).toBeNull();
    expect(screen.queryByTestId('bulk-commit')).toBeNull();
  }, 15000);
});

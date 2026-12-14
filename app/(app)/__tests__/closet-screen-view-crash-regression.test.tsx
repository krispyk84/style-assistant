// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { createRef } from 'react';

import type { ClosetItem } from '@/types/closet';
import { chunkIntoRows, groupByCategory, type ClosetSection, type ClosetRow } from '@/app/(app)/closet-grid-utils';

// ── Why this file exists ─────────────────────────────────────────────────────
// Corrective Pass Phase 2, P0: the Dec 8 Closet crash — `TypeError:
// undefined is not a function` from the unguarded `rowKeyExtractor` on the
// first viewability update after a density re-chunk. These tests mount the
// real ClosetScreenView with mocked FlatList/SectionList (which capture the
// view's keyExtractor + onViewableItemsChanged, the way VirtualizedList
// would call them) and replay the crash shape against it: density switches
// with a full grid, stale viewability tokens over re-chunked sections, and
// the scroll-restoration guard. A render test with representative inventory
// and the mount → load → search → unmount lifecycle is included.

const captured = vi.hoisted(() => ({
  flatList: null as {
    keyExtractor?: (item: unknown, index: number) => string;
    onViewableItemsChanged?: (info: { viewableItems: { item?: unknown }[] }) => void;
    onScrollToIndexFailed?: (info: unknown) => void;
    contentContainerStyle?: { paddingTop?: number };
  } | null,
  sectionList: null as {
    keyExtractor?: (item: unknown, index: number) => string;
    onViewableItemsChanged?: (info: { viewableItems: { item?: unknown }[] }) => void;
    contentContainerStyle?: { paddingTop?: number };
  } | null,
  imageSources: [] as (string | undefined)[],
  safeAreaEdges: null as string[] | null,
}));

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
    contentContainerStyle?: { paddingTop?: number };
    onViewableItemsChanged?: (info: { viewableItems: { item?: unknown }[] }) => void;
    onScrollToIndexFailed?: (info: unknown) => void;
  }) => {
    captured.flatList = props;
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
    contentContainerStyle?: { paddingTop?: number };
    onViewableItemsChanged?: (info: { viewableItems: { item?: unknown }[] }) => void;
  }) => {
    captured.sectionList = props;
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
      </div>
    );
  },
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: { children?: unknown; edges?: string[] }) => {
    captured.safeAreaEdges = props.edges ?? null;
    return <div>{props.children as never}</div>;
  },
}));
vi.mock('expo-image', () => ({
  Image: (props: { source?: { uri?: string } }) => {
    captured.imageSources.push(props.source?.uri);
    return null;
  },
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown }) => <span>{props.children as never}</span>,
  textRoleStyle: () => ({ fontFamily: 'Switzer-Regular', fontSize: 16 }),
}));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: (e: unknown) => void; accessibilityLabel?: string }) => (
    <div role="button" aria-label={props.accessibilityLabel} onClick={(e) => props.onPress?.(e)}>
      {props.children as never}
    </div>
  ),
}));
vi.mock('@/components/ui/primary-button', () => ({ PrimaryButton: () => null }));
vi.mock('@/components/ui/skeleton', () => ({ SkeletonGrid: () => null }));
vi.mock('@/components/ui/empty-state', () => ({ EmptyState: () => null }));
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
vi.mock('@/components/closet/WardrobeSelector', () => ({ WardrobeSelector: () => null }));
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
  vi.restoreAllMocks();
});

beforeEach(() => {
  captured.flatList = null;
  captured.sectionList = null;
  captured.imageSources = [];
  captured.safeAreaEdges = null;
});

const CATEGORIES = ['Shirts', 'Trousers', 'Knitwear'];

function inventory(count: number): ClosetItem[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `i${i + 1}`,
    title: `Item ${i + 1}`,
    brand: 'Brand',
    size: '',
    category: CATEGORIES[i % CATEGORIES.length]!,
    uploadedImageUrl: `file:///images/closet-item-upload/i${i + 1}.jpg`,
    uploadedImageThumbnailUrl: `file:///images/closet-item-upload/i${i + 1}.thumb.jpg`,
    sketchImageUrl: `file:///images/closet-item-sketch/i${i + 1}.jpg`,
    sketchImageThumbnailUrl: `file:///images/closet-item-sketch/i${i + 1}.thumb.jpg`,
    sketchStatus: 'ready' as const,
    savedAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  }));
}

function sectionsFor(items: ClosetItem[], density: 2 | 3 | 4): ClosetSection[] {
  const grouped = groupByCategory(items);
  return Object.keys(grouped)
    .sort((a, b) => a.localeCompare(b))
    .map((cat) => ({ title: cat, data: chunkIntoRows(grouped[cat]!, density) }));
}

function flatRowsFor(items: ClosetItem[], density: 2 | 3 | 4): ClosetRow[] {
  return chunkIntoRows(items, density);
}

function baseProps(items: ClosetItem[], density: 2 | 3 | 4, overrides: Record<string, unknown> = {}) {
  return {
    isLoading: false,
    loadError: null,
    onRetryLoad: vi.fn(),
    itemCount: items.length,
    fullItemCount: items.length,
    eligibleItemCount: items.length,
    categories: [
      { label: 'Knitwear', count: 10 },
      { label: 'Shirts', count: 10 },
      { label: 'Trousers', count: 10 },
    ],
    sections: sectionsFor(items, density),
    closetSection: 'Clothing' as const,
    onSectionChange: vi.fn(),
    density,
    effectiveDensity: density,
    isFourAllowed: true,
    onDensityChange: vi.fn(),
    selectedCategory: null,
    filteredRows: flatRowsFor(items, density),
    filterModalVisible: false,
    onFilterPress: vi.fn(),
    onCategorySelect: vi.fn(),
    onFilterModalClose: vi.fn(),
    sortMode: 'category' as const,
    onToggleSort: vi.fn(),
    useFlatList: false,
    addModalVisible: false,
    onAddPress: vi.fn(),
    onAddModalClose: vi.fn(),
    onNewItemSaved: vi.fn(),
    onStyleAPiecePress: vi.fn(),
    onAnalysePress: vi.fn(),
    onGenerateOutfitsPress: vi.fn(),
    onFitCheckPress: vi.fn(),
    searchOpen: false,
    searchQuery: '',
    searchResults: [],
    onSearchToggle: vi.fn(),
    onSearchQueryChange: vi.fn(),
    cellWidth: 100,
    onPressItem: vi.fn(),
    onEditItem: vi.fn(),
    onStartPairWithItem: vi.fn(),
    flatListRef: createRef() as never,
    sectionListRef: createRef() as never,
    isPairSelectMode: false,
    onTogglePairSelectMode: vi.fn(),
    pairSelectedIds: [],
    onTogglePairItemSelected: vi.fn(),
    onCreatePair: vi.fn(),
    isCreatingPair: false,
    pairError: null,
    activeWardrobeId: null,
    wardrobes: [],
    wardrobesLoading: false,
    onWardrobePress: vi.fn(),
    onAddToWardrobePress: vi.fn(),
    onAddItemsToWardrobe: vi.fn(),
    isBulkSelectMode: false,
    bulkSelectedIds: [],
    onToggleBulkItemSelected: vi.fn(),
    bulkTargetWardrobeName: null,
    bulkMemberItemIds: null,
    onAddBulkItems: vi.fn(),
    onRemoveBulkItems: vi.fn(),
    onCommitBulk: vi.fn(),
    onExitBulkSelectMode: vi.fn(),
    isCommittingBulk: false,
    bulkError: null,
    ...overrides,
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('ClosetScreenView renders with representative inventory', () => {
  it('renders all 30 items across category sections with the count line', () => {
    const items = inventory(30);
    render(<ClosetScreenView {...baseProps(items, 3)} />);
    expect(screen.getByTestId('section-list')).toBeTruthy();
    for (const n of [1, 15, 30]) expect(screen.getByText(`Item ${n}`)).toBeTruthy();
    expect(screen.getByText('30 pieces')).toBeTruthy();
    for (const cat of CATEGORIES) expect(screen.getByText(cat)).toBeTruthy();
    // Tiles render thumbnails, never full-resolution files. Cache-bust
    // suffixed (lib/closet-item-images.ts's withCacheBust), so this checks
    // the path prefix rather than an exact string.
    expect(captured.imageSources.some((src) => src?.startsWith('file:///images/closet-item-sketch/i1.thumb.jpg'))).toBe(true);
    expect(captured.imageSources.some((src) => src?.startsWith('file:///images/closet-item-sketch/i1.jpg'))).toBe(false);
  });
});

describe('ClosetScreenView keyExtractor (the crash site)', () => {
  it('returns joined ids for valid rows and fallback keys — never throws — for undefined/non-array input', () => {
    const items = inventory(30);
    render(<ClosetScreenView {...baseProps(items, 3)} />);
    const keyExtractor = captured.sectionList!.keyExtractor!;
    expect(keyExtractor([{ id: 'i1' }, { id: 'i2' }] as never, 0)).toBe('i1,i2');
    expect(() => keyExtractor(undefined as never, 8)).not.toThrow();
    expect(keyExtractor(undefined as never, 8)).toBe('row-8');
    expect(keyExtractor(null as never, 9)).toBe('row-9');
    expect(keyExtractor({ title: 'Shirts' } as never, 0)).toBe('row-0');
    expect(keyExtractor([] as never, 4)).toBe('row-4');
  });
});

describe('ClosetScreenView density switches + viewability (the crash, replayed)', () => {
  it('3→4 re-chunk: stale viewability tokens measured under 3 columns key cleanly against 4-column rows', async () => {
    const items = inventory(30);
    const sections3 = sectionsFor(items, 3);
    const flat3 = sections3.flatMap((s) => s.data);
    const { rerender } = render(<ClosetScreenView {...baseProps(items, 3)} />);
    const keyExtractor = captured.sectionList!.keyExtractor!;

    // The density change re-chunks: 10 items per category go 4 rows → 3.
    rerender(<ClosetScreenView {...baseProps(items, 4)} />);
    const sections4 = sectionsFor(items, 4);
    const flat4 = sections4.flatMap((s) => s.data);
    expect(flat3).toHaveLength(12);
    expect(flat4).toHaveLength(9);

    // The first viewability update after the switch still carries tokens
    // measured under the 3-column chunking (indices 0..11); indices 9..11
    // no longer exist under the 4-column chunking — getItem returns
    // undefined for them, which used to throw inside the keyExtractor.
    const onViewableItemsChanged = captured.sectionList!.onViewableItemsChanged!;
    await act(async () => {
      onViewableItemsChanged({ viewableItems: flat3.map((row) => ({ item: row })) });
    });
    for (let index = 0; index < flat3.length; index++) {
      expect(() => keyExtractor(flat4[index] as never, index)).not.toThrow();
    }
    expect(keyExtractor(flat4[9] as never, 9)).toBe('row-9');
    expect(keyExtractor(flat4[11] as never, 11)).toBe('row-11');
    expect(screen.getByText('Item 30')).toBeTruthy();
  });

  it('4→3 switch re-chunks back and the view stays mounted', () => {
    const items = inventory(30);
    const { rerender } = render(<ClosetScreenView {...baseProps(items, 4)} />);
    rerender(<ClosetScreenView {...baseProps(items, 3)} />);
    expect(screen.getByText('Item 30')).toBeTruthy();
    expect(screen.getByText('30 pieces')).toBeTruthy();
  });

  it('density-change scroll restoration targets an in-range section row', async () => {
    const items = inventory(30);
    const scrollToLocation = vi.fn();
    const sectionListRef = { current: { scrollToLocation } } as never;
    const { rerender } = render(<ClosetScreenView {...baseProps(items, 3, { sectionListRef })} />);
    rerender(<ClosetScreenView {...baseProps(items, 4, { sectionListRef })} />);
    await act(async () => {
      await sleep(150);
    });
    expect(scrollToLocation).toHaveBeenCalledTimes(1);
    const args = scrollToLocation.mock.calls[0]![0] as { sectionIndex: number; itemIndex: number };
    expect(args.sectionIndex).toBeGreaterThanOrEqual(0);
    expect(args.sectionIndex).toBeLessThan(3);
    expect(args.itemIndex).toBeLessThan(3);
  });
});

describe('ClosetScreenView scrollToIndex guard (FlatList branch)', () => {
  it('restores to the first visible garment after a 3→4 switch', async () => {
    const items = inventory(30);
    const scrollToIndex = vi.fn();
    const flatListRef = { current: { scrollToIndex, scrollToOffset: vi.fn() } } as never;
    const rows3 = flatRowsFor(items, 3);
    const { rerender } = render(
      <ClosetScreenView {...baseProps(items, 3, { useFlatList: true, flatListRef })} />,
    );
    // Scroll position before the switch: the first visible row is rows3[6]
    // (items 19–21), so the anchor garment is i19.
    await act(async () => {
      captured.flatList!.onViewableItemsChanged!({ viewableItems: [{ item: rows3[6] }] });
    });
    rerender(<ClosetScreenView {...baseProps(items, 4, { useFlatList: true, flatListRef })} />);
    await act(async () => {
      await sleep(150);
    });
    // i19 sits in row 4 of the 4-column chunking (rows of 4: i17–i20).
    expect(scrollToIndex).toHaveBeenCalledTimes(1);
    expect(scrollToIndex.mock.calls[0]![0]).toMatchObject({ index: 4 });
  });

  it('a throwing scrollToIndex does not escape the restoration effect', async () => {
    const items = inventory(30);
    const flatListRef = {
      current: {
        scrollToIndex: () => {
          throw new Error('scrollToIndex out of range');
        },
        scrollToOffset: vi.fn(),
      },
    } as never;
    const { rerender } = render(
      <ClosetScreenView {...baseProps(items, 3, { useFlatList: true, flatListRef })} />,
    );
    await act(async () => {
      rerender(<ClosetScreenView {...baseProps(items, 4, { useFlatList: true, flatListRef })} />);
      await sleep(150);
    });
    expect(screen.getByText('Item 30')).toBeTruthy();
  });
});

describe('ClosetScreenView navigation lifecycle + search', () => {
  it('mounts loading, loads, opens search, and unmounts cleanly', async () => {
    const items = inventory(30);
    const { rerender, unmount } = render(
      <ClosetScreenView {...baseProps([], 3, { isLoading: true, itemCount: 0, eligibleItemCount: 0 })} />,
    );
    expect(screen.getByText('Closet.')).toBeTruthy();

    rerender(<ClosetScreenView {...baseProps(items, 3)} />);
    expect(screen.getByText('Item 1')).toBeTruthy();

    rerender(
      <ClosetScreenView
        {...baseProps(items, 3, { searchOpen: true, searchQuery: '', searchResults: [] })}
      />,
    );
    expect(screen.getByTestId('flat-list')).toBeTruthy();
    // #32 (Package 05): no duplicate instruction line under the field —
    // the placeholder alone says what to type.
    expect(screen.queryByText('Type to search by brand or description.')).toBeNull();

    const match = inventory(1)[0]!;
    rerender(
      <ClosetScreenView
        {...baseProps(items, 3, { searchOpen: true, searchQuery: 'Item 1', searchResults: [match] })}
      />,
    );
    expect(screen.getByText('Item 1')).toBeTruthy();
    // The search row renders the thumbnail, not the full-resolution image.
    expect(captured.imageSources).toContain('file:///images/closet-item-sketch/i1.thumb.jpg');

    await act(async () => {
      unmount();
    });
  });
});

describe('ClosetScreenView safe area (Item 1a)', () => {
  it('restores the top safe-area edge so the header clears the Dynamic Island', () => {
    const items = inventory(12);
    render(<ClosetScreenView {...baseProps(items, 3)} />);
    // WP3 moved the "Closet." header inside this view while edges was
    // ['left', 'right'] — the Sept 20 fix's exclusion, left in place after
    // the parent's top-inset wrapper was deleted. The heading then sat ~26pt
    // below the screen top, under the Dynamic Island.
    expect(captured.safeAreaEdges).toContain('top');
    expect(captured.safeAreaEdges).toContain('left');
    expect(captured.safeAreaEdges).toContain('right');
  });

  it('applies the top inset exactly once: SafeAreaView supplies it, the list adds only spacing.md', () => {
    const items = inventory(12);
    render(<ClosetScreenView {...baseProps(items, 3)} />);
    expect(captured.safeAreaEdges).toContain('top');
    // The section list's own top padding is spacing.md (16) — breathing room
    // below the safe area, not a second inset. If the parent in closet.tsx
    // re-added paddingTop: insets.top, the header would sit a full inset too
    // low; that parent inset must stay deleted for the Clothing branch.
    expect(captured.sectionList?.contentContainerStyle?.paddingTop).toBe(16);
  });

  it('keeps the top edge in search mode too', () => {
    const items = inventory(12);
    render(
      <ClosetScreenView
        {...baseProps(items, 3, { searchOpen: true, searchQuery: 'Item 1', searchResults: [items[0]!] })}
      />,
    );
    expect(captured.safeAreaEdges).toContain('top');
    expect(captured.flatList?.contentContainerStyle?.paddingTop).toBe(16);
  });
});

// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';

import type { ClosetItem } from '@/types/closet';
import { chunkIntoRows, groupByCategory, type ClosetSection, type ClosetRow } from '@/app/(app)/closet-grid-utils';
import type { WardrobeCollection } from '@/hooks/use-wardrobes';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// Project Swiss Package 05 on the Closet gallery screen:
//   #23 — the four equal 40pt circular header buttons competed; only Add
//         keeps the filled circle, Search / View / Tools are plain glyphs.
//   #24 — category filtering is one tap from browsing (a Category row in
//         the header), not View options → Filter → sheet.
//   #28 — section headings and the filtered count read plural ("Bags").
//   #32 — focused search: the field + Cancel replace the header bulk, a
//         result count distinguishes results from the total, and the
//         duplicate instruction line is gone.
// Same harness as closet-screen-view-compact-nav.test.tsx.

type Captured = {
  layouts: ((e: unknown) => void)[];
  flatList: Record<string, any> | null;
  sectionList: Record<string, any> | null;
  viewOptions: Record<string, any> | null;
  categoryFilter: Record<string, any> | null;
};

const captured = vi.hoisted<Captured>(() => ({
  layouts: [],
  flatList: null,
  sectionList: null,
  viewOptions: null,
  categoryFilter: null,
}));

vi.mock('react-native', () => ({
  View: (props: { children?: unknown; onLayout?: (e: unknown) => void }) => {
    if (props.onLayout && !captured.layouts.includes(props.onLayout)) captured.layouts.push(props.onLayout);
    return <div>{props.children as never}</div>;
  },
  ScrollView: (props: { children?: unknown }) => <div>{props.children as never}</div>,
  TextInput: (props: { placeholder?: string; value?: string; accessibilityLabel?: string }) => (
    <input aria-label={props.accessibilityLabel} placeholder={props.placeholder} value={props.value ?? ''} readOnly />
  ),
  Platform: { OS: 'ios' },
  FlatList: (props: Record<string, any>) => {
    captured.flatList = props;
    return <div data-testid="flat-list">{props.ListHeaderComponent as never}</div>;
  },
  SectionList: (props: Record<string, any>) => {
    captured.sectionList = props;
    return <div data-testid="section-list">{props.ListHeaderComponent as never}</div>;
  },
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: { children?: unknown }) => <div>{props.children as never}</div>,
}));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown; testID?: string }) => <span data-testid={props.testID}>{props.children as never}</span>,
  textRoleStyle: () => ({ fontFamily: 'Switzer-Regular', fontSize: 16 }),
}));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: (props: { name: string }) => <i data-icon={props.name} /> }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: (e: unknown) => void; accessibilityLabel?: string; testID?: string; style?: Record<string, unknown> }) => (
    <button
      type="button"
      aria-label={props.accessibilityLabel}
      data-testid={props.testID}
      data-bg={props.style?.backgroundColor as string | undefined}
      data-border={props.style?.borderWidth as number | undefined}
      onClick={() => props.onPress?.({})}>
      {props.children as never}
    </button>
  ),
}));
vi.mock('@/components/ui/primary-button', () => ({ PrimaryButton: () => null }));
vi.mock('@/components/ui/skeleton', () => ({ SkeletonGrid: () => null }));
vi.mock('@/components/ui/empty-state', () => ({ EmptyState: () => null }));
vi.mock('@/components/ui/segmented-control', () => ({ SegmentedControl: () => null }));
vi.mock('@/components/ui/vesture-orbit', () => ({ VestureOrbit: () => null }));
vi.mock('@/components/ui/compact-nav-bar', () => ({
  CompactNavBar: (props: { visible: boolean; children?: unknown }) =>
    props.visible ? <div data-testid="compact-nav">{props.children as never}</div> : null,
}));
vi.mock('@/components/ui/bottom-sheet-modal', () => ({ BottomSheetModal: () => null }));
vi.mock('@/components/closet/CategoryFilterModal', () => ({
  CategoryFilterModal: (props: Record<string, any>) => {
    captured.categoryFilter = props;
    return null;
  },
}));
vi.mock('@/components/closet/ClosetToolsMenu', () => ({ ClosetToolsMenu: () => null }));
vi.mock('@/components/closet/ClosetViewOptions', () => ({
  ClosetViewOptions: (props: Record<string, any>) => {
    captured.viewOptions = props;
    return null;
  },
}));
vi.mock('@/components/closet/WardrobeSelector', () => ({ WardrobeSelector: () => null }));
vi.mock('@/components/closet/save-to-closet-modal', () => ({ SaveToClosetModal: () => null }));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#1C1C1E', background: '#FFFFFF', border: '#E5E5EA', card: '#FFFFFF', danger: '#FF3B30',
        inverseText: '#FFFFFF', mutedText: '#6E6E73', subtleText: '#8E8E93', surface: '#FFFFFF', text: '#1C1C1E',
      },
    },
  }),
}));

const { ClosetScreenView } = await import('@/app/(app)/ClosetScreenView');

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

beforeEach(() => {
  captured.layouts = [];
  captured.flatList = null;
  captured.sectionList = null;
  captured.viewOptions = null;
  captured.categoryFilter = null;
});

const CATEGORIES = ['Shirt', 'Trousers', 'Bag'];
const WARDROBES: WardrobeCollection[] = [
  { id: 'w-business', name: 'Business', description: null, createdAt: '2026-12-09T00:00:00.000Z', updatedAt: '2026-12-09T00:00:00.000Z', memberCount: 4 } as WardrobeCollection,
];

function inventory(count: number): ClosetItem[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `i${i + 1}`,
    title: `Item ${i + 1}`,
    brand: 'Brand',
    size: '',
    category: CATEGORIES[i % CATEGORIES.length]!,
    sketchStatus: 'ready' as const,
    savedAt: '2026-12-01T00:00:00.000Z',
  })) as ClosetItem[];
}

function sectionsFor(items: ClosetItem[]): ClosetSection[] {
  const grouped = groupByCategory(items);
  return Object.keys(grouped).sort().map((cat) => ({ title: cat, data: chunkIntoRows(grouped[cat]!, 3) }));
}

function makeProps(overrides: Record<string, unknown> = {}) {
  const items = inventory(30);
  const scrollTo = vi.fn();
  const scrollToOffset = vi.fn();
  const sectionListRef = createRef<unknown>() as { current: unknown };
  sectionListRef.current = { getScrollResponder: () => ({ scrollTo }), scrollToLocation: vi.fn() };
  const flatListRef = createRef<unknown>() as { current: unknown };
  flatListRef.current = { scrollToOffset, scrollToIndex: vi.fn() };
  const props = {
    isLoading: false, loadError: null, onRetryLoad: vi.fn(),
    itemCount: items.length, fullItemCount: items.length, eligibleItemCount: items.length,
    categories: CATEGORIES.map((label) => ({ label, count: 10 })),
    sections: sectionsFor(items),
    closetSection: 'Clothing' as const, onSectionChange: vi.fn(),
    density: 3 as const, effectiveDensity: 3 as const, isFourAllowed: true, onDensityChange: vi.fn(),
    selectedCategory: null as string | null,
    filteredRows: chunkIntoRows(items, 3) as ClosetRow[],
    filterModalVisible: false, onFilterPress: vi.fn(), onCategorySelect: vi.fn(), onFilterModalClose: vi.fn(),
    sortMode: 'category' as const, onToggleSort: vi.fn(), useFlatList: false,
    addModalVisible: false, onAddPress: vi.fn(), onAddModalClose: vi.fn(), onNewItemSaved: vi.fn(),
    onStyleAPiecePress: vi.fn(), onAnalysePress: vi.fn(), onGenerateOutfitsPress: vi.fn(), onFitCheckPress: vi.fn(),
    searchOpen: false, searchQuery: '', searchResults: [], onSearchToggle: vi.fn(), onSearchQueryChange: vi.fn(),
    cellWidth: 100, onPressItem: vi.fn(), onEditItem: vi.fn(), onStartPairWithItem: vi.fn(),
    flatListRef: flatListRef as never, sectionListRef: sectionListRef as never,
    isPairSelectMode: false, onTogglePairSelectMode: vi.fn(), pairSelectedIds: [], onTogglePairItemSelected: vi.fn(),
    onCreatePair: vi.fn(), isCreatingPair: false, pairError: null,
    activeWardrobeId: null as string | null, wardrobes: WARDROBES, wardrobesLoading: false,
    onWardrobePress: vi.fn(), onAddToWardrobePress: vi.fn(), onAddItemsToWardrobe: vi.fn(),
    isBulkSelectMode: false, bulkSelectedIds: [], onToggleBulkItemSelected: vi.fn(),
    bulkTargetWardrobeName: null as string | null, bulkMemberItemIds: null,
    onAddBulkItems: vi.fn(), onRemoveBulkItems: vi.fn(), onCommitBulk: vi.fn(), onExitBulkSelectMode: vi.fn(),
    isCommittingBulk: false, bulkError: null,
    ...overrides,
  };
  return { props, scrollTo, scrollToOffset };
}


function headerButtons() {
  return {
    search: screen.queryByTestId('closet-header-search'),
    view: screen.queryByTestId('closet-header-layers'),
    tools: screen.queryByTestId('closet-header-more-horizontal'),
    add: screen.getByLabelText('Add a piece'),
  };
}

describe('#23 — header controls no longer compete', () => {
  it('Add is the only filled circle; Search, View and Tools are plain glyphs with no circle or border', () => {
    const { props } = makeProps();
    render(<ClosetScreenView {...props} />);
    const { search, view, tools, add } = headerButtons();
    expect(add.getAttribute('data-bg')).toBe('#1C1C1E');
    for (const glyph of [search!, view!, tools!]) {
      expect(glyph).toBeTruthy();
      expect(glyph.getAttribute('data-bg')).toBeNull();
      expect(glyph.getAttribute('data-border')).toBeNull();
    }
  });

  it('keeps every header capability: search, view options, tools and add still act', () => {
    const { props } = makeProps();
    render(<ClosetScreenView {...props} />);
    const { search, view, add } = headerButtons();
    fireEvent.click(search!);
    expect(props.onSearchToggle).toHaveBeenCalledTimes(1);
    fireEvent.click(view!);
    expect(captured.viewOptions?.visible).toBe(true);
    fireEvent.click(add);
    expect(props.onAddPress).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Closet tools')).toBeTruthy();
  });
});

describe('#24 — category filtering is directly reachable', () => {
  it('a Category row in the header opens the category sheet in one tap', () => {
    const { props } = makeProps();
    render(<ClosetScreenView {...props} />);
    fireEvent.click(screen.getByTestId('closet-category-row'));
    expect(props.onFilterPress).toHaveBeenCalledTimes(1);
  });

  it('the row names the current category (plural display) and All items when none', () => {
    const { props } = makeProps();
    const { rerender } = render(<ClosetScreenView {...props} />);
    expect(screen.getByTestId('closet-category-row').textContent).toContain('All items');
    rerender(<ClosetScreenView {...props} selectedCategory="Bag" useFlatList />);
    expect(screen.getByTestId('closet-category-row').textContent).toContain('Bags');
  });

  it('is hidden in pair mode, mirroring the compact bar', () => {
    const { props } = makeProps({ isPairSelectMode: true });
    render(<ClosetScreenView {...props} />);
    expect(screen.queryByTestId('closet-category-row')).toBeNull();
  });
});

describe('#28 — plural display headings, stored values unchanged', () => {
  it('section headings render plural while the section key stays the stored category', () => {
    const { props } = makeProps();
    render(<ClosetScreenView {...props} />);
    const header = (title: string) => {
      const { container } = render(<>{captured.sectionList!.renderSectionHeader({ section: { title } })}</>);
      return container.textContent;
    };
    expect(header('Bag')).toBe('Bags');
    expect(header('Shirt')).toBe('Shirts');
    expect(header('Trousers')).toBe('Trousers');
    expect(captured.sectionList!.sections.map((s: { title: string }) => s.title)).toEqual(['Bag', 'Shirt', 'Trousers']);
  });

  it('the filtered count line reads "N of M · Bags" and the filter value stays "Bag"', () => {
    const items = inventory(30);
    const bags = items.filter((i) => i.category === 'Bag');
    const { props } = makeProps({ selectedCategory: 'Bag', useFlatList: true, filteredRows: chunkIntoRows(bags, 3) });
    render(<ClosetScreenView {...props} />);
    expect(screen.getByText(`${bags.length} of 30 · Bags`)).toBeTruthy();
    expect(captured.categoryFilter?.selected).toBe('Bag');
  });
});

describe('#32 — focused search', () => {
  it('replaces the editorial header with the field and a plain Cancel — no competing black button', () => {
    const { props } = makeProps({ searchOpen: true });
    render(<ClosetScreenView {...props} />);
    expect(screen.queryByText('Closet.')).toBeNull();
    expect(screen.queryByLabelText('Add a piece')).toBeNull();
    expect(screen.queryByTestId('closet-category-row')).toBeNull();
    expect(screen.queryByTestId('closet-header-layers')).toBeNull();
    expect(screen.getByPlaceholderText('Search brand or description')).toBeTruthy();
    const cancel = screen.getByLabelText('Close search');
    expect(cancel.textContent).toBe('Cancel');
    expect(cancel.getAttribute('data-bg')).toBeNull();
    fireEvent.click(cancel);
    expect(props.onSearchToggle).toHaveBeenCalledTimes(1);
  });

  it('shows no duplicate instruction line before typing', () => {
    const { props } = makeProps({ searchOpen: true });
    render(<ClosetScreenView {...props} />);
    expect(screen.queryByText('Type to search by brand or description.')).toBeNull();
    expect(screen.queryByTestId('closet-search-count')).toBeNull();
    const { container } = render(<>{captured.flatList!.ListEmptyComponent}</>);
    expect(container.textContent).toBe('');
  });

  it('shows a result count distinguished from the total', () => {
    const items = inventory(30);
    const { props } = makeProps({ searchOpen: true, searchQuery: 'item 1', searchResults: items.slice(0, 4) });
    render(<ClosetScreenView {...props} />);
    expect(screen.getByTestId('closet-search-count').textContent).toBe('4 of 30 pieces');
    expect(captured.flatList!.data).toHaveLength(4);
  });

  it('a no-match query names itself and shows no count', () => {
    const { props } = makeProps({ searchOpen: true, searchQuery: 'zzz', searchResults: [] });
    render(<ClosetScreenView {...props} />);
    expect(screen.queryByTestId('closet-search-count')).toBeNull();
    const { container } = render(<>{captured.flatList!.ListEmptyComponent}</>);
    expect(container.textContent).toBe('No items match "zzz".');
  });

  it('keeps the query on screen across a re-render (state lives in the navigation hook, so Item Detail open/close preserves it)', () => {
    const items = inventory(30);
    const { props } = makeProps({ searchOpen: true, searchQuery: 'mason', searchResults: items.slice(0, 1) });
    const { rerender } = render(<ClosetScreenView {...props} />);
    rerender(<ClosetScreenView {...props} />);
    expect((screen.getByPlaceholderText('Search brand or description') as HTMLInputElement).value).toBe('mason');
    expect(captured.flatList!.data).toHaveLength(1);
  });

  it('in bulk mode the destination stays stated while searching', () => {
    const { props } = makeProps({ searchOpen: true, isBulkSelectMode: true, bulkTargetWardrobeName: 'Business' });
    render(<ClosetScreenView {...props} />);
    expect(screen.getByText('Adding to Business.')).toBeTruthy();
  });
});

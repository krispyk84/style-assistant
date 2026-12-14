// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createRef } from 'react';

import type { ClosetItem } from '@/types/closet';
import { chunkIntoRows, groupByCategory, type ClosetSection, type ClosetRow } from '@/app/(app)/closet-grid-utils';
import type { WardrobeCollection } from '@/hooks/use-wardrobes';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// Project Swiss Package 01, on the Closet:
//   #25 — deep-scrolled, the editorial header (and every browsing control in
//         it) has scrolled away. A compact bar must take over with the
//         essential controls: wardrobe, category, search, view options.
//   #33 — opening View options (or the category filter) and dismissing it
//         WITHOUT a change must leave the gallery where it was; an applied
//         change may legitimately reposition it.
//   Search — closing search returns to the grid offset it was opened from.
// Mounts the real ClosetScreenView with mocked lists (same approach as the
// crash-regression / empty-state suites) and drives layout + scroll by hand.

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
  TextInput: () => null,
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
  AppText: (props: { children?: unknown }) => <span>{props.children as never}</span>,
  textRoleStyle: () => ({ fontFamily: 'Switzer-Regular', fontSize: 16 }),
}));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: (e: unknown) => void; accessibilityLabel?: string }) => (
    <button type="button" aria-label={props.accessibilityLabel} onClick={() => props.onPress?.({})}>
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

const CATEGORIES = ['Shirts', 'Trousers', 'Knitwear'];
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

/** The header controls block is 200pt tall; the grid's content inset adds spacing.md (16) → threshold 216. */
function layoutHeader() {
  act(() => {
    for (const onLayout of captured.layouts) onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 200 } } });
  });
}

function scrollGrid(list: 'section' | 'flat', y: number) {
  const props = list === 'section' ? captured.sectionList : captured.flatList;
  act(() => props!.onScroll({ nativeEvent: { contentOffset: { x: 0, y } } }));
}

describe('Closet compact persistent navigation (#25)', () => {
  it('stays hidden at the top and appears once the header controls have scrolled away', () => {
    const { props } = makeProps();
    render(<ClosetScreenView {...props} />);
    layoutHeader();
    expect(screen.queryByTestId('compact-nav')).toBeNull();

    scrollGrid('section', 100);
    expect(screen.queryByTestId('compact-nav')).toBeNull();

    scrollGrid('section', 900);
    expect(screen.getByTestId('compact-nav')).not.toBeNull();

    scrollGrid('section', 0);
    expect(screen.queryByTestId('compact-nav')).toBeNull();
  });

  it('carries wardrobe, category, search and view options — each wired to the real action', () => {
    const { props } = makeProps({ activeWardrobeId: 'w-business', selectedCategory: 'Shirts', useFlatList: true });
    render(<ClosetScreenView {...props} />);
    layoutHeader();
    scrollGrid('flat', 900);
    const bar = within(screen.getByTestId('compact-nav'));

    fireEvent.click(bar.getByLabelText('Wardrobe, Business'));
    expect(props.onWardrobePress).toHaveBeenCalledTimes(1);

    fireEvent.click(bar.getByLabelText('Filter by category, currently Shirts'));
    expect(props.onFilterPress).toHaveBeenCalledTimes(1);

    fireEvent.click(bar.getByLabelText('Search closet'));
    expect(props.onSearchToggle).toHaveBeenCalledTimes(1);

    fireEvent.click(bar.getByLabelText('View options'));
    expect(captured.viewOptions!.visible).toBe(true);
  });

  it('names "All my closet" when no wardrobe is active, and never for an unresolved wardrobe id', () => {
    const { props } = makeProps();
    const { rerender } = render(<ClosetScreenView {...props} />);
    layoutHeader();
    scrollGrid('section', 900);
    expect(within(screen.getByTestId('compact-nav')).getByLabelText('Wardrobe, All my closet')).not.toBeNull();

    rerender(<ClosetScreenView {...props} activeWardrobeId="w-missing" wardrobesLoading />);
    const bar = within(screen.getByTestId('compact-nav'));
    expect(bar.queryByLabelText('Wardrobe, All my closet')).toBeNull();
    expect(bar.getByLabelText('Wardrobe, loading')).not.toBeNull();
  });

  it('mirrors the header in pair mode: no search, category or view controls', () => {
    const { props } = makeProps({ isPairSelectMode: true });
    render(<ClosetScreenView {...props} />);
    layoutHeader();
    scrollGrid('section', 900);
    const bar = within(screen.getByTestId('compact-nav'));
    expect(bar.queryByLabelText('Search closet')).toBeNull();
    expect(bar.queryByLabelText('View options')).toBeNull();
    expect(bar.queryByLabelText(/Filter by category/)).toBeNull();
  });

  it('in bulk mode shows the fixed destination instead of a wardrobe selector', () => {
    const { props } = makeProps({ isBulkSelectMode: true, bulkTargetWardrobeName: 'Business' });
    render(<ClosetScreenView {...props} />);
    layoutHeader();
    scrollGrid('section', 900);
    const bar = within(screen.getByTestId('compact-nav'));
    expect(bar.getByText('Adding to Business.')).not.toBeNull();
    expect(bar.queryByLabelText(/^Wardrobe,/)).toBeNull();
  });

  it('never shows over the search-results list', () => {
    const { props } = makeProps();
    const { rerender } = render(<ClosetScreenView {...props} />);
    layoutHeader();
    scrollGrid('section', 900);
    expect(screen.queryByTestId('compact-nav')).not.toBeNull();
    rerender(<ClosetScreenView {...props} searchOpen />);
    expect(screen.queryByTestId('compact-nav')).toBeNull();
  });
});

describe('Closet browsing context across sheets (#33)', () => {
  it('View options dismissed unchanged puts a drifted grid back at the same offset', () => {
    const { props, scrollTo } = makeProps();
    render(<ClosetScreenView {...props} />);
    layoutHeader();
    scrollGrid('section', 1200);
    fireEvent.click(within(screen.getByTestId('compact-nav')).getByLabelText('View options'));

    scrollGrid('section', 0); // the reset the review recorded (D16)
    act(() => captured.viewOptions!.onDismissed());
    expect(scrollTo).toHaveBeenCalledWith({ y: 1200, animated: false });
  });

  it('View options dismissed unchanged with the grid still in place does not scroll at all', () => {
    const { props, scrollTo } = makeProps();
    render(<ClosetScreenView {...props} />);
    layoutHeader();
    scrollGrid('section', 1200);
    fireEvent.click(within(screen.getByTestId('compact-nav')).getByLabelText('View options'));
    act(() => captured.viewOptions!.onDismissed());
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('an applied change (density) is never overridden on dismissal', () => {
    const { props, scrollTo } = makeProps();
    const { rerender } = render(<ClosetScreenView {...props} />);
    layoutHeader();
    scrollGrid('section', 1200);
    fireEvent.click(within(screen.getByTestId('compact-nav')).getByLabelText('View options'));
    rerender(<ClosetScreenView {...props} density={2} effectiveDensity={2} />);
    scrollGrid('section', 300);
    act(() => captured.viewOptions!.onDismissed());
    expect(scrollTo).not.toHaveBeenCalledWith({ y: 1200, animated: false });
  });

  it('category filter dismissed without a selection restores; a new category does not', () => {
    const { props, scrollToOffset } = makeProps({ selectedCategory: 'Shirts', useFlatList: true });
    const { rerender } = render(<ClosetScreenView {...props} />);
    layoutHeader();
    scrollGrid('flat', 800);
    fireEvent.click(within(screen.getByTestId('compact-nav')).getByLabelText('Filter by category, currently Shirts'));
    scrollGrid('flat', 0);
    act(() => captured.categoryFilter!.onDismissed());
    expect(scrollToOffset).toHaveBeenCalledWith({ offset: 800, animated: false });

    scrollToOffset.mockClear();
    fireEvent.click(within(screen.getByTestId('compact-nav')).getByLabelText('Filter by category, currently Shirts'));
    rerender(<ClosetScreenView {...props} selectedCategory="Trousers" />);
    scrollGrid('flat', 0);
    act(() => captured.categoryFilter!.onDismissed());
    expect(scrollToOffset).not.toHaveBeenCalled();
  });

  it('closing search returns the remounted grid to the offset search was opened from', () => {
    vi.useFakeTimers();
    const { props, scrollTo } = makeProps();
    const { rerender } = render(<ClosetScreenView {...props} />);
    layoutHeader();
    scrollGrid('section', 1500);
    rerender(<ClosetScreenView {...props} searchOpen />);
    rerender(<ClosetScreenView {...props} searchOpen={false} />);
    act(() => { vi.advanceTimersByTime(150); });
    expect(scrollTo).toHaveBeenCalledWith({ y: 1500, animated: false });
  });

  it('closing search from the top of the closet does not scroll', () => {
    vi.useFakeTimers();
    const { props, scrollTo } = makeProps();
    const { rerender } = render(<ClosetScreenView {...props} />);
    layoutHeader();
    rerender(<ClosetScreenView {...props} searchOpen />);
    rerender(<ClosetScreenView {...props} searchOpen={false} />);
    act(() => { vi.advanceTimersByTime(150); });
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

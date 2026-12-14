// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';

import type { ClosetItem } from '@/types/closet';
import { chunkIntoRows, groupByCategory, type ClosetSection, type ClosetRow } from '@/app/(app)/closet-grid-utils';
import type { WardrobeCollection } from '@/hooks/use-wardrobes';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// F4 (Collections membership defect): the Closet's empty states are five
// distinct states, never collapsed into one "This wardrobe is empty":
// loading (skeleton — covered by the loading tests), load-failed (with a
// retry), entire closet empty, custom collection empty (named, with a
// 0-piece count), and filtered no-matches. In bulk mode the browsing
// empty state is suppressed entirely. This file mounts the real
// ClosetScreenView with the same mocked FlatList/SectionList as the
// crash-regression suite, but with an EmptyState mock that renders its
// copy, so each state is pinned by the words on screen.

const captured = vi.hoisted(() => ({
  flatList: null as { ListEmptyComponent?: unknown } | null,
  sectionList: null as { ListEmptyComponent?: unknown } | null,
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
    ListEmptyComponent?: unknown;
    onViewableItemsChanged?: (info: { viewableItems: { item?: unknown }[] }) => void;
  }) => {
    captured.sectionList = props;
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
vi.mock('@/components/ui/empty-state', () => ({
  EmptyState: (props: { title: string; message: string; actionLabel?: string; onAction?: () => void }) => (
    <div data-testid="empty-state">
      <span>{props.title}</span>
      <span>{props.message}</span>
      {props.actionLabel ? <button onClick={() => props.onAction?.()}>{props.actionLabel}</button> : null}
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

const BUSINESS: WardrobeCollection = {
  id: 'w-business',
  name: 'Business',
  description: null,
  createdAt: '2026-12-09T00:00:00.000Z',
  updatedAt: '2026-12-09T00:00:00.000Z',
  memberCount: 0,
};

function sectionsFor(items: ClosetItem[], density: 2 | 3 | 4): ClosetSection[] {
  const grouped = groupByCategory(items);
  return Object.keys(grouped)
    .sort((a, b) => a.localeCompare(b))
    .map((cat) => ({ title: cat, data: chunkIntoRows(grouped[cat]!, density) }));
}

function flatRowsFor(items: ClosetItem[], density: 2 | 3 | 4): ClosetRow[] {
  return chunkIntoRows(items, density);
}

function baseProps(items: ClosetItem[], overrides: Record<string, unknown> = {}) {
  const density = 3 as const;
  return {
    isLoading: false,
    loadError: null as string | null,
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
    selectedCategory: null as string | null,
    filteredRows: flatRowsFor(items, density),
    filterModalVisible: false,
    onFilterPress: vi.fn(),
    onCategorySelect: vi.fn(),
    onFilterModalClose: vi.fn(),
    sortMode: 'category' as const,
    onToggleSort: vi.fn(),
    useFlatList: true,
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
    searchResults: [] as ClosetItem[],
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
    pairSelectedIds: [] as string[],
    onTogglePairItemSelected: vi.fn(),
    onCreatePair: vi.fn(),
    isCreatingPair: false,
    pairError: null as string | null,
    activeWardrobeId: null as string | null,
    wardrobes: [] as WardrobeCollection[],
    wardrobesLoading: false,
    onWardrobePress: vi.fn(),
    onAddToWardrobePress: vi.fn(),
    onAddItemsToWardrobe: vi.fn(),
    isBulkSelectMode: false,
    bulkSelectedIds: [] as string[],
    onToggleBulkItemSelected: vi.fn(),
    bulkTargetWardrobeName: null as string | null,
    bulkMemberItemIds: null as Set<string> | null,
    onAddBulkItems: vi.fn(),
    onRemoveBulkItems: vi.fn(),
    onCommitBulk: vi.fn(),
    onExitBulkSelectMode: vi.fn(),
    isCommittingBulk: false,
    bulkError: null as string | null,
    ...overrides,
  };
}

describe('F4: five distinct empty states', () => {
  it('load-failed renders a retry state, not an empty closet', () => {
    const onRetryLoad = vi.fn();
    render(<ClosetScreenView {...baseProps([], { loadError: 'Could not load your closet.', onRetryLoad })} />);
    expect(screen.getByText("Couldn't load your closet")).toBeTruthy();
    expect(screen.getByText('Check your connection and try again.')).toBeTruthy();
    expect(screen.queryByText('Your closet is empty')).toBeNull();
    fireEvent.click(screen.getByText('Try again'));
    expect(onRetryLoad).toHaveBeenCalledTimes(1);
  });

  it('load-failed does not hide items that are already on screen', () => {
    const items = inventory(4);
    render(<ClosetScreenView {...baseProps(items, { loadError: 'Could not load your closet.' })} />);
    expect(screen.queryByTestId('empty-state')).toBeNull();
    expect(screen.getByText('Item 1')).toBeTruthy();
  });

  it('entire closet empty renders "Your closet is empty"', () => {
    render(<ClosetScreenView {...baseProps([])} />);
    expect(screen.getByText('Your closet is empty')).toBeTruthy();
    expect(screen.getByText('Add your first pieces to start cataloguing your wardrobe.')).toBeTruthy();
    expect(screen.getByText('Add a piece')).toBeTruthy();
  });

  it('a custom collection with no members names the wardrobe and its 0-piece count', () => {
    const items = inventory(4);
    render(
      <ClosetScreenView
        {...baseProps(items, {
          activeWardrobeId: 'w-business',
          wardrobes: [BUSINESS],
          itemCount: 0,
          fullItemCount: 4,
          filteredRows: [],
          sections: [],
        })}
      />,
    );
    expect(screen.getByText('Business wardrobe')).toBeTruthy();
    expect(screen.getByText('0 pieces. Choose from my closet.')).toBeTruthy();
    expect(screen.queryByText('This wardrobe is empty')).toBeNull();
    expect(screen.queryByText('Your closet is empty')).toBeNull();
  });

  it('the wardrobe-empty state never also shows the filtered no-match line', () => {
    const items = inventory(4);
    render(
      <ClosetScreenView
        {...baseProps(items, {
          activeWardrobeId: 'w-business',
          wardrobes: [BUSINESS],
          itemCount: 0,
          fullItemCount: 4,
          filteredRows: [],
          sections: [],
        })}
      />,
    );
    expect(screen.getByText('Business wardrobe')).toBeTruthy();
    expect(screen.queryByText('No items in this category.')).toBeNull();
  });

  it('a wardrobe id that has not resolved yet renders no false empty state', () => {
    const items = inventory(4);
    render(
      <ClosetScreenView
        {...baseProps(items, {
          activeWardrobeId: 'w-business',
          wardrobes: [],
          wardrobesLoading: true,
          itemCount: 0,
          fullItemCount: 4,
          filteredRows: [],
          sections: [],
        })}
      />,
    );
    expect(screen.queryByTestId('empty-state')).toBeNull();
  });

  it('filtered no-matches renders only the category line, never an EmptyState', () => {
    const items = inventory(4);
    render(
      <ClosetScreenView
        {...baseProps(items, {
          selectedCategory: 'Knitwear',
          filteredRows: [],
          sections: [],
        })}
      />,
    );
    expect(screen.getByText('No items in this category.')).toBeTruthy();
    expect(screen.queryByTestId('empty-state')).toBeNull();
  });

  it('the filtered no-match also renders in the SectionList branch', () => {
    const items = inventory(4);
    render(
      <ClosetScreenView
        {...baseProps(items, {
          useFlatList: false,
          selectedCategory: 'Knitwear',
          filteredRows: [],
          sections: [],
        })}
      />,
    );
    expect(screen.getByText('No items in this category.')).toBeTruthy();
    expect(screen.queryByTestId('empty-state')).toBeNull();
  });

  it('bulk mode suppresses the browsing empty state: an empty grid means the whole closet is empty', () => {
    render(
      <ClosetScreenView
        {...baseProps([], {
          isBulkSelectMode: true,
          bulkTargetWardrobeName: 'Business',
          activeWardrobeId: 'w-business',
          wardrobes: [BUSINESS],
        })}
      />,
    );
    expect(screen.getByText('Your closet is empty')).toBeTruthy();
    expect(screen.queryByText('Business wardrobe')).toBeNull();
  });
});

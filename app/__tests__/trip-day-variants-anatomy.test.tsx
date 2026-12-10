// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { cleanup, render } from '@testing-library/react';

import type { TripOutfitDay } from '@/services/trip-outfits/trip-outfit-types';
import type { ClosetItem } from '@/types/closet';

// ── Why this file exists ─────────────────────────────────────────────────────
//
/// CP02 (Phase 06): a variant card used to render its pieces as a bare
// thumbnail row and its rationale as a plain muted paragraph — a bespoke
// rendering of an outfit's pieces + stylist rationale. Both now go through
// the shared Anatomy components: `PiecesGrid` (direct-reference captions
// when every piece resolved to a known closet item id) and `StylistsNote`.
// This file pins that per variant: the grid receives the variant's
// `LabeledPiece[]` with the correct direct-reference flag, and the note
// renders the rationale. The "Swapping Out" row above the variants stays a
// thumbnail row on purpose — it is a list of items being removed, not an
// outfit breakdown (tracker §25). `PiecesGrid` is stubbed (its own tests
// cover it); `StylistsNote` is real; `buildTripDayLabeledPieces` is real.

const variantsState = vi.hoisted(() => ({
  variants: [] as TripOutfitDay[],
  closetItems: [] as ClosetItem[],
  swappedItems: [] as { id: string; title: string; imageUrl?: string }[],
}));

vi.mock('react-native', () => {
  function flattenStyle(style: unknown): Record<string, unknown> {
    if (!style) return {};
    if (Array.isArray(style)) return Object.assign({}, ...style.map(flattenStyle));
    if (typeof style === 'object') return style as Record<string, unknown>;
    return {};
  }
  class Value {
    interpolate() {
      return 'interpolated';
    }
    setValue() {
      // No-op: the test never runs an animation.
    }
  }
  const host = (testId: string) => (props: { children?: unknown; style?: unknown }) => (
    <div data-testid={testId} data-style={JSON.stringify(flattenStyle(props.style))}>
      {props.children as never}
    </div>
  );
  return {
    AccessibilityInfo: {
      isReduceMotionEnabled: () => Promise.resolve(false),
      addEventListener: () => ({ remove: () => undefined }),
    },
    Animated: {
      Value,
      View: host('animated-view'),
      timing: () => ({ start: (cb?: (r: { finished: boolean }) => void) => cb?.({ finished: true }) }),
    },
    Platform: { OS: 'ios' },
    View: host('rn-view'),
    Pressable: (props: { children?: unknown; style?: unknown }) => (
      <div role="button" data-testid="rn-pressable" data-style={JSON.stringify(flattenStyle(props.style))}>
        {props.children as never}
      </div>
    ),
  };
});

vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => <>{props.children}</> }));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/app-screen', () => ({
  AppScreen: (props: { children?: unknown }) => <>{props.children}</>,
}));
vi.mock('@/components/ui/screen-header', () => ({ ScreenHeader: () => null }));
vi.mock('@/components/ui/error-state', () => ({ ErrorState: () => null }));
vi.mock('@/components/ui/loading-state', () => ({ LoadingState: () => null }));
// GEN_CONSOLIDATION: the variants wait renders the canonical
// GenerationLoader, which pulls in SartorialWit (StyleSheet at module
// scope) — this file's hand-rolled react-native mock has no StyleSheet,
// and the loader is not what this Anatomy test is pinning (the canonical
// safeguard covers the loader). Stub it at the boundary.
vi.mock('@/components/ui/generation-loader', () => ({ GenerationLoader: () => null }));
vi.mock('@/components/ui/pressable-scale', () => ({
  // A div, not a button: the variant card PressableScale nests the note's
  // own PressableScale ("Read more"), and a button-in-button warns on
  // every render (see week-day-card-structure.test.tsx).
  PressableScale: (props: { children?: unknown; onPress?: () => void }) => (
    <div role="button" onClick={() => props.onPress?.()}>
      {props.children as never}
    </div>
  ),
}));
vi.mock('@/components/ui/primary-button', () => ({
  PrimaryButton: (props: { label?: string }) => <button type="button">{props.label}</button>,
}));
vi.mock('@/components/cards/OutfitItemThumbnailRow', () => ({
  OutfitItemThumbnailRow: () => <div data-testid="thumbnail-row" />,
}));
vi.mock('@/components/outfit-anatomy/PiecesGrid', () => ({
  PiecesGrid: (props: { pieces: unknown[]; isDirectWardrobeReference?: boolean }) => (
    <div
      data-testid="pieces-grid"
      data-pieces={props.pieces.length}
      data-direct={String(props.isDirectWardrobeReference ?? false)}
    />
  ),
}));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#1C1C1E',
        background: '#FFFFFF',
        border: '#E5E5EA',
        brandAccent: '#C83B32',
        card: '#FFFFFF',
        danger: '#FF3B30',
        inverseText: '#FFFFFF',
        mutedText: '#6E6E73',
        subtleSurface: '#F7F7F7',
        subtleText: '#8E8E93',
        surface: '#FFFFFF',
        text: '#1C1C1E',
      },
      fonts: { sans: 'Switzer-Regular', sansMedium: 'Switzer-Medium', serif: 'Switzer-Regular' },
    },
  }),
}));
vi.mock('@/app/useTripDayVariants', () => ({
  useTripDayVariants: () => ({
    isLoading: false,
    errorMessage: null,
    variants: variantsState.variants,
    closetItems: variantsState.closetItems,
    swappedItems: variantsState.swappedItems,
    selectVariant: vi.fn(),
  }),
}));

const { TripDayVariantsScreen } = await import('@/app/TripDayVariantsScreen');

afterEach(() => {
  cleanup();
  variantsState.variants = [];
  variantsState.closetItems = [];
  variantsState.swappedItems = [];
});

// See trip-day-card-anatomy.test.tsx: the AppText fragment mock merges
// sibling texts into one div's direct text, so match on substrings.
const containsText = (text: string) => (content: string) => content.includes(text);

const closetItems = [
  { id: 'item-1', title: 'Navy blazer', category: 'Blazer' },
  { id: 'item-2', title: 'White sneakers', category: 'Sneakers' },
] as unknown as ClosetItem[];

const variantA: TripOutfitDay = {
  id: 'v-a',
  tripId: 'trip-1',
  dayIndex: 0,
  date: '2026-12-10',
  title: 'Gallery afternoon, alternative one.',
  dayType: 'sightseeing',
  rationale: 'The navy blazer sharpens the look. The white tee keeps it relaxed.',
  pieces: ['Navy blazer'],
  shoes: 'White sneakers',
  bag: null,
  accessories: [],
  contextTags: [],
  closetItemIds: ['item-1', 'item-2'],
  sketchStatus: 'ready',
};

const variantB: TripOutfitDay = {
  ...variantA,
  id: 'v-b',
  title: 'Gallery afternoon, alternative two.',
  rationale: 'The linen shirt breathes better. The loafers dress it up.',
  pieces: ['Linen shirt'],
  shoes: 'Brown loafers',
  closetItemIds: undefined,
};

describe('TripDayVariantsScreen — CP02 Anatomy', () => {
  it('renders each variant through PiecesGrid + StylistsNote, with direct-reference captions only when every piece resolved by id', () => {
    variantsState.variants = [variantA, variantB];
    variantsState.closetItems = closetItems;

    const { getAllByTestId, getAllByText, getByText } = render(<TripDayVariantsScreen />);

    const grids = getAllByTestId('pieces-grid');
    expect(grids).toHaveLength(2);
    // Variant A: 2 slots (blazer + sneakers), both resolved by id.
    expect(grids[0]!.getAttribute('data-pieces')).toBe('2');
    expect(grids[0]!.getAttribute('data-direct')).toBe('true');
    // Variant B: no closetItemIds — never claims direct references.
    expect(grids[1]!.getAttribute('data-direct')).toBe('false');

    // One shared note per variant, each with its own rationale excerpt.
    expect(getAllByText(containsText("The stylist's note."))).toHaveLength(2);
    expect(getByText(containsText('The navy blazer sharpens the look.'))).toBeTruthy();
    expect(getByText(containsText('The linen shirt breathes better.'))).toBeTruthy();
  });
});

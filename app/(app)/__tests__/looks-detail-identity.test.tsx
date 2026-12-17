// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

// Project Swiss Package 07 — identity (#60, AC 3). Opening a look from
// Looks must open THAT look: the route carries the tapped record's own
// recommendation and (for a favourite) its own saved id, whatever the
// filter/sort order puts around it — no index drift. The tab tells the
// detail which state the look is in (favourite vs history). The tile
// menus are unchanged (Add to week stays as it was — planner actions are
// out of scope, O-2). Fixture data only.

const state = vi.hoisted(() => ({
  tiles: [] as { id: string; onPress: () => void; actions: { key: string; label: string; icon?: string; destructive?: boolean }[] }[],
  push: vi.fn(),
}));

vi.mock('expo-router', () => ({ router: { push: state.push } }));
vi.mock('react-native', () => ({ View: (props: { children?: unknown }) => <div>{props.children as never}</div> }));
vi.mock('@/components/cards/looks-gallery-grid', () => ({
  LooksGalleryGrid: (props: { tiles: typeof state.tiles }) => {
    state.tiles = props.tiles;
    return <div data-testid="grid" />;
  },
}));
vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => <span>{props.children as never}</span> }));
vi.mock('@/components/ui/empty-state', () => ({ EmptyState: () => null }));
vi.mock('@/components/ui/error-state', () => ({ ErrorState: () => null }));
vi.mock('@/components/ui/loading-state', () => ({ LoadingState: () => null }));
vi.mock('@/components/ui/skeleton', () => ({ SkeletonOutfitCards: () => null }));
vi.mock('@/contexts/immersive-viewer-context', () => ({ useImmersiveViewer: () => ({ open: vi.fn() }) }));

const { LooksFavouritesTab } = await import('@/app/(app)/LooksFavouritesTab');
const { LooksHistoryTab } = await import('@/app/(app)/LooksHistoryTab');
const { DEFAULT_LOOKS_FILTER_STATE } = await import('@/lib/looks-filters');
const { parseLookDetailContext } = await import('@/lib/look-detail-actions');
const { parseLookRecommendation } = await import('@/lib/look-route');

afterEach(() => {
  cleanup();
  state.tiles = [];
  vi.clearAllMocks();
});

function recommendation(tier: string, title: string) {
  return {
    tier, title, anchorItem: title, keyPieces: [], shoes: [], accessories: [], fitNotes: [], whyItWorks: '', stylingDirection: '', detailNotes: [],
    sketchStatus: 'ready', sketchImageUrl: null,
  };
}

const input = { anchorItems: [], anchorItemDescription: '', anchorImage: null, uploadedAnchorImage: null, photoPending: false, selectedTiers: ['casual'], weatherContext: null };

function favourite(id: string, requestId: string, tier: string, title: string, savedAt: string) {
  return { id, requestId, savedAt, input, recommendation: recommendation(tier, title) };
}

function pushedParams(): Record<string, string> {
  return (state.push.mock.calls.at(-1)![0] as { params: Record<string, string> }).params;
}

describe('Favourites — identity end to end', () => {
  const favourites = [
    favourite('req-a:casual', 'req-a', 'casual', 'Olive layers', '2026-12-10T10:00:00.000Z'),
    favourite('req-b:smart-casual:g2', 'req-b', 'smart-casual', 'Brown corduroy layers', '2026-12-12T10:00:00.000Z'),
    favourite('req-c:business', 'req-c', 'business', 'Navy herringbone', '2026-12-11T10:00:00.000Z'),
  ];

  function renderFavourites(filters = DEFAULT_LOOKS_FILTER_STATE) {
    const onNavigateToDetails = vi.fn();
    const data = {
      favourites, favouritesLoading: false, favouritesError: null, handleDelete: vi.fn(),
      closetFavourites: [], handleDeleteClosetFavourite: vi.fn(),
    };
    render(<LooksFavouritesTab data={data as never} filters={filters as never} onAddToWeek={vi.fn()} onNavigateToDetails={onNavigateToDetails} />);
    return { onNavigateToDetails };
  }

  it('every tile opens its own look, with its own saved id, whatever the order', () => {
    const { onNavigateToDetails } = renderFavourites();
    expect(state.tiles.length).toBe(3);
    for (const tile of state.tiles) {
      const source = favourites.find((f) => f.id === tile.id)!;
      tile.onPress();
      const params = pushedParams();
      expect(params.requestId).toBe(source.requestId);
      expect(params.tier).toBe(source.recommendation.tier);
      expect(parseLookRecommendation(params as never)?.title).toBe(source.recommendation.title);
      expect(parseLookDetailContext(params)).toEqual({ source: 'favourite', savedOutfitId: source.id });
    }
    // The return-preservation flag is set before every push.
    expect(onNavigateToDetails).toHaveBeenCalledTimes(3);
  });

  it('a filtered view still opens the tapped look (no index drift)', () => {
    renderFavourites({ ...DEFAULT_LOOKS_FILTER_STATE, tier: 'smart-casual' } as never);
    expect(state.tiles.map((t) => t.id)).toEqual(['req-b:smart-casual:g2']);
    state.tiles[0]!.onPress();
    expect(parseLookDetailContext(pushedParams())).toEqual({ source: 'favourite', savedOutfitId: 'req-b:smart-casual:g2' });
    expect(pushedParams().requestId).toBe('req-b');
  });

  // Project Swiss ER05: Remove from favourites is reversible un-favouriting,
  // not a delete — no longer styled as destructive (a heart icon instead of
  // trash, see LooksFavouritesTab.tsx).
  it('the tile menu is unchanged: Add to week, then a non-destructive, heart-iconed Remove from favourites', () => {
    renderFavourites();
    expect(state.tiles[0]!.actions.map((a) => [a.label, a.icon, Boolean(a.destructive)])).toEqual([
      ['Add to week', 'calendar', false],
      ['Remove from favourites', 'heart', false],
    ]);
  });
});

describe('History — identity end to end', () => {
  function card(requestId: string, tier: string, title: string) {
    return { id: `${requestId}:${tier}`, requestId, createdAt: '2026-12-13T10:00:00.000Z', input, recommendation: recommendation(tier, title) };
  }

  it('every tile opens its own look and marks it as a History record', () => {
    const historyCards = [card('req-1', 'casual', 'Olive layers'), card('req-1', 'business', 'Navy herringbone'), card('req-2', 'casual', 'Stone bomber')];
    const data = {
      historyCards, historyLoading: false, historyError: null, historyLoadingMore: false, historyHasMore: false,
      deletingHistoryRequestId: null, handleDelete: vi.fn(),
    };
    render(<LooksHistoryTab data={data as never} filters={DEFAULT_LOOKS_FILTER_STATE as never} onAddToWeek={vi.fn()} onNavigateToDetails={vi.fn()} />);
    for (const tile of state.tiles) {
      const source = historyCards.find((c) => c.id === tile.id)!;
      tile.onPress();
      const params = pushedParams();
      expect(params.requestId).toBe(source.requestId);
      expect(params.tier).toBe(source.recommendation.tier);
      expect(parseLookRecommendation(params as never)?.title).toBe(source.recommendation.title);
      expect(parseLookDetailContext(params)).toEqual({ source: 'history' });
    }
    // History's tile menu is unchanged.
    expect(state.tiles[0]!.actions.map((a) => a.label)).toEqual(['Add to week', 'Delete from history']);
  });
});

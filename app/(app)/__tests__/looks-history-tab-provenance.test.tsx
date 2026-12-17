// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

// Project Swiss Package 04 — History tiles: provenance leads the metadata
// line (#57), same-tier variations of one brief are related by their real
// request ids (#59), no internal placeholder is ever a title (#61), and the
// retention notice + "All looks loaded" end state are untouched (DNT-R6).

const gridState = vi.hoisted(() => ({ tiles: [] as { id: string; title: string; metadata: string }[] }));

vi.mock('react-native', () => ({ Alert: { alert: vi.fn() } }));
vi.mock('expo-router', () => ({ router: { push: vi.fn() } }));
vi.mock('@/components/cards/looks-gallery-grid', () => ({
  LooksGalleryGrid: (props: { tiles: { id: string; title: string; metadata: string }[] }) => {
    gridState.tiles = props.tiles;
    return <div data-testid="grid" />;
  },
}));
vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => <span>{props.children as never}</span> }));
vi.mock('@/components/ui/empty-state', () => ({ EmptyState: () => null }));
vi.mock('@/components/ui/error-state', () => ({ ErrorState: () => null }));
vi.mock('@/components/ui/loading-state', () => ({ LoadingState: () => null }));
vi.mock('@/components/ui/skeleton', () => ({ SkeletonOutfitCards: () => null }));
vi.mock('@/lib/look-route', () => ({ buildTierHref: () => '/tier/casual' }));

const { LooksHistoryTab } = await import('@/app/(app)/LooksHistoryTab');
const { DEFAULT_LOOKS_FILTER_STATE } = await import('@/lib/looks-filters');

afterEach(cleanup);

function card(requestId: string, title: string, anchorItem = '', tier = 'casual') {
  return {
    id: `${requestId}:${tier}`,
    requestId,
    createdAt: '2026-12-13T10:00:00.000Z',
    input: { anchorItems: [], anchorItemDescription: '', selectedTiers: [tier], weatherContext: null },
    recommendation: {
      tier, title, anchorItem, keyPieces: [], shoes: [], accessories: [], fitNotes: [], whyItWorks: '', stylingDirection: '', detailNotes: [],
      sketchStatus: 'ready', sketchImageUrl: null,
    },
  };
}

function renderTab(historyCards: ReturnType<typeof card>[]) {
  const data = {
    historyCards, historyLoading: false, historyError: null, historyLoadingMore: false, historyHasMore: false,
    deletingHistoryRequestId: null, handleDelete: vi.fn(),
  };
  const filters = DEFAULT_LOOKS_FILTER_STATE;
  render(<LooksHistoryTab data={data as never} filters={filters as never} onAddToWeek={vi.fn()} onNavigateToDetails={vi.fn()} />);
  return gridState.tiles;
}

describe('LooksHistoryTab — Package 04', () => {
  // Project Swiss ER05: the per-tile provenance segment was dropped — the
  // whole History tab is already scoped to one provenance (generated
  // looks), so repeating "Generated look" on every tile was redundant copy.
  it('leads every tile’s metadata with the tier, no redundant provenance segment', () => {
    const tiles = renderTab([card('request-1', 'Olive Layers')]);
    expect(tiles[0]!.metadata.startsWith('Casual')).toBe(true);
    expect(tiles[0]!.metadata).not.toContain('Generated look');
  });

  it('relates same-tier variations by request id and keeps their titles distinct (#59)', () => {
    const tiles = renderTab([
      card('request-7-v3', 'Navy herringbone - neo 2 suit & navy herringbone trousers', 'Navy herringbone - neo 2 suit & navy herringbone trousers'),
      card('request-7-v2', 'Navy herringbone - neo 2', 'Navy herringbone - neo 2 suit & navy herringbone trousers'),
      card('request-7', 'Navy herringbone', 'Navy herringbone - neo 2 suit & navy herringbone trousers'),
      card('request-8', 'Navy herringbone', 'Navy herringbone - neo 2 suit & navy herringbone trousers'),
    ]);
    expect(tiles.map((t) => /Variation (\d)/.exec(t.metadata)?.[1] ?? null)).toEqual(['3', '2', '1', null]);
    // request-8 has the same title as request-7 but is a different brief —
    // it is never related to it (no title-similarity grouping).
    expect(tiles[3]!.metadata).not.toMatch(/Variation/);
  });

  it('never shows "No text description provided." as a title (#61)', () => {
    const tiles = renderTab([card('request-3', 'No text description provided.', 'No text description provided.')]);
    expect(tiles[0]!.title).toBe('Untitled look');
  });

  it('keeps the retention notice and the "All looks loaded" end state (DNT-R6)', () => {
    renderTab([card('request-1', 'Olive Layers')]);
    expect(screen.getByText(/Only your 50 most recent generated looks are kept/)).toBeTruthy();
    expect(screen.getByText('All looks loaded')).toBeTruthy();
  });
});

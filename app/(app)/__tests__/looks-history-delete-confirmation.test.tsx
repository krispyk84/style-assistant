// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

// Follow-up B, FIX 2 — History's "Delete from history" tile action is gated
// by a native confirmation naming its scope (every version of the look).
// Nothing is deleted until the user confirms; Cancel leaves data untouched.
// The delete itself (all tiers of the request) is unchanged. Fixture data
// only — handleDelete is a mock, nothing real is deleted.

type Action = { key: string; label: string; destructive?: boolean; onPress: () => void };
type AlertButton = { text: string; style?: string; onPress?: () => void };

const state = vi.hoisted(() => ({
  tiles: [] as { id: string; title: string; actions: Action[] }[],
  alert: vi.fn(),
}));

vi.mock('react-native', () => ({ Alert: { alert: state.alert } }));
vi.mock('expo-router', () => ({ router: { push: vi.fn() } }));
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
vi.mock('@/lib/look-route', () => ({ buildTierHref: () => '/tier/casual' }));

const { LooksHistoryTab } = await import('@/app/(app)/LooksHistoryTab');
const { DEFAULT_LOOKS_FILTER_STATE } = await import('@/lib/looks-filters');

afterEach(() => {
  cleanup();
  state.tiles = [];
  vi.clearAllMocks();
});

function card(requestId: string, tier: string, title: string) {
  return {
    id: `${requestId}:${tier}`,
    requestId,
    createdAt: '2026-12-13T10:00:00.000Z',
    input: { anchorItems: [], anchorItemDescription: '', selectedTiers: [tier], weatherContext: null },
    recommendation: {
      tier, title, anchorItem: '', keyPieces: [], shoes: [], accessories: [], fitNotes: [], whyItWorks: '', stylingDirection: '', detailNotes: [],
      sketchStatus: 'ready', sketchImageUrl: null,
    },
  };
}

function renderTab(historyCards: ReturnType<typeof card>[]) {
  const handleDelete = vi.fn(async () => undefined);
  const data = {
    historyCards, historyLoading: false, historyError: null, historyLoadingMore: false, historyHasMore: false,
    deletingHistoryRequestId: null, handleDelete,
  };
  render(<LooksHistoryTab data={data as never} filters={DEFAULT_LOOKS_FILTER_STATE as never} onAddToWeek={vi.fn()} onNavigateToDetails={vi.fn()} />);
  return { handleDelete, data };
}

function deleteAction(tileId: string): Action {
  const tile = state.tiles.find((t) => t.id === tileId)!;
  return tile.actions.find((a) => a.key === 'delete')!;
}

function lastAlert() {
  const [title, message, buttons] = state.alert.mock.calls.at(-1)! as [string, string, AlertButton[]];
  return { title, message, buttons };
}

const cards = [card('req-1', 'casual', 'Olive layers'), card('req-1', 'business', 'Navy herringbone'), card('req-2', 'casual', 'Stone bomber')];

describe('History — Delete from history is confirmed first', () => {
  it('keeps the menu pattern: same label, destructive', () => {
    renderTab(cards);
    const action = deleteAction('req-1:casual');
    expect(action.label).toBe('Delete from history');
    expect(action.destructive).toBe(true);
  });

  it('tapping the menu action asks for confirmation and deletes nothing yet', () => {
    const { handleDelete } = renderTab(cards);
    deleteAction('req-1:casual').onPress();
    expect(state.alert).toHaveBeenCalledTimes(1);
    expect(handleDelete).not.toHaveBeenCalled();
  });

  it('names the consequence: every version of the look is removed', () => {
    renderTab(cards);
    const tile = state.tiles.find((t) => t.id === 'req-1:casual')!;
    deleteAction(tile.id).onPress();
    const { title, message, buttons } = lastAlert();
    expect(title).toBe('Delete from history?');
    expect(message).toBe(`All 2 versions of this look, including “${tile.title}”, will be removed from History.`);
    expect(buttons.map((b) => [b.text, b.style])).toEqual([
      ['Cancel', 'cancel'],
      ['Delete', 'destructive'],
    ]);
  });

  it('Cancel leaves the data untouched', () => {
    const { handleDelete, data } = renderTab(cards);
    const before = JSON.stringify(data.historyCards);
    deleteAction('req-1:casual').onPress();
    const cancel = lastAlert().buttons.find((b) => b.text === 'Cancel')!;
    cancel.onPress?.();
    expect(handleDelete).not.toHaveBeenCalled();
    expect(JSON.stringify(data.historyCards)).toBe(before);
    expect(state.tiles.length).toBe(3);
  });

  it('Delete runs the unchanged request-scoped delete exactly once', () => {
    const { handleDelete } = renderTab(cards);
    deleteAction('req-1:business').onPress();
    lastAlert().buttons.find((b) => b.text === 'Delete')!.onPress!();
    expect(handleDelete).toHaveBeenCalledTimes(1);
    expect(handleDelete).toHaveBeenCalledWith('req-1');
  });

  it('a single-version look is named on its own', () => {
    renderTab(cards);
    const tile = state.tiles.find((t) => t.id === 'req-2:casual')!;
    deleteAction(tile.id).onPress();
    expect(lastAlert().message).toBe(`“${tile.title}” will be removed from History.`);
  });
});

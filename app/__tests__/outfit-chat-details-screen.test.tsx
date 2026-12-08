// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { cleanup, render, fireEvent, waitFor } from '@testing-library/react';

import { outfitChatFlow, type OutfitChatContext } from '@/lib/outfit-chat-flow';
import type { ClosetItem } from '@/types/closet';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// CP01b (Phase 06 follow-up): the chat-scoped details destination
// (/outfit-chat-details) is the real destination the viewer's "Outfit
// details" action navigates to for a chat-context outfit — no more silent
// dismiss. This file pins that screen's wiring —
//   1. with a stashed context it renders the illustration, the PiecesGrid
//      (pieces built from the context and resolved against the real
//      closet) and the StylistsNote (the why-it-works rationale);
//   2. with no stashed context (a stale deep link) it renders the
//      not-found ErrorState instead of a wrong outfit;
//   3. tapping the illustration opens the viewer with `openedFromLookIds`
//      for this look — this screen IS its full details, so "Outfit
//      details" from that viewer dismisses back onto it, never pushing a
//      duplicate.
// Module-boundary mocks follow the CompareScreen test pattern; the
// `outfitChatFlow` handoff itself is the real module, so the stash →
// consume round-trip is exercised for real.

const { openMock, getItemsMock } = vi.hoisted(() => ({
  openMock: vi.fn(),
  getItemsMock: vi.fn(),
}));

vi.mock('react-native', () => {
  const host = (testId: string) => (props: { children?: unknown }) => (
    <div data-testid={testId}>{props.children as never}</div>
  );
  return {
    View: host('rn-view'),
  };
});

vi.mock('@/components/ui/app-screen', () => ({
  AppScreen: (props: { children?: unknown }) => <>{props.children}</>,
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown }) => <>{props.children}</>,
}));
vi.mock('@/components/ui/screen-header', () => ({ ScreenHeader: () => null }));
vi.mock('@/components/ui/error-state', () => ({
  ErrorState: (props: { title?: string; message?: string }) => (
    <div data-testid="error-state">
      <div>{props.title}</div>
      <div>{props.message}</div>
    </div>
  ),
}));
vi.mock('@/components/ui/remote-image-panel', () => ({
  RemoteImagePanel: (props: { uri?: string | null; onPressImage?: () => void; imageAccessibilityLabel?: string }) => (
    <button
      type="button"
      data-testid="remote-image-panel"
      data-uri={props.uri ?? ''}
      onClick={() => props.onPressImage?.()}>
      {props.imageAccessibilityLabel}
    </button>
  ),
}));
vi.mock('@/components/outfit-anatomy/PiecesGrid', () => ({
  PiecesGrid: (props: {
    pieces?: Array<{ label?: string; value?: string; matchedClosetItem?: { id?: string } | null }>;
  }) => (
    <div
      data-testid="pieces-grid"
      data-pieces={JSON.stringify(
        (props.pieces ?? []).map((p) => `${p.label}:${p.value}:${p.matchedClosetItem?.id ?? ''}`),
      )}
    />
  ),
}));
vi.mock('@/components/outfit-anatomy/StylistsNote', () => ({
  StylistsNote: (props: { whyItWorks?: string | null }) => (
    <div data-testid="stylists-note" data-why={props.whyItWorks ?? ''} />
  ),
}));
vi.mock('@/contexts/immersive-viewer-context', () => ({
  useImmersiveViewer: () => ({ open: openMock }),
}));
vi.mock('@/services/closet', () => ({
  closetService: { getItems: (...args: unknown[]) => getItemsMock(...args) },
}));

const { OutfitChatDetailsScreen } = await import('@/app/OutfitChatDetailsScreen');

// The AppText mock is a fragment, so sibling texts (title + tier) land as
// direct text children of one div and Testing Library's exact getByText
// cannot match either alone — match on the node's direct text instead
// (trip-day-card-anatomy.test.tsx's established pattern).
const containsText = (text: string) => (content: string) => content.includes(text);

function fakeItem(partial: Partial<ClosetItem> & { id: string; category: string }): ClosetItem {
  return {
    title: 'Item',
    brand: '',
    size: '',
    uploadedImageUrl: null,
    sketchImageUrl: null,
    sketchStatus: 'ready',
    savedAt: '',
    ...partial,
  } as ClosetItem;
}

const CONTEXT: OutfitChatContext = {
  outfitTitle: 'Stone bomber, styled.',
  tier: 'smart-casual',
  anchorItem: 'Stone bomber jacket',
  keyPieces: ['Navy wool blazer', 'White crewneck t-shirt'],
  shoes: ['White leather sneakers'],
  accessories: [],
  whyItWorks: 'The bomber carries the look.',
  stylingDirection: 'Keep it tonal.',
  fitNotes: ['Tailored, not tight.'],
  sketchImageUrl: 'https://example.com/sketch.png',
} as OutfitChatContext;

afterEach(() => {
  cleanup();
  openMock.mockClear();
  getItemsMock.mockReset();
  // Drain any stashed context so tests cannot leak into each other.
  outfitChatFlow.consumePendingDetailsContext();
});

describe('OutfitChatDetailsScreen — CP01b chat details destination', () => {
  it('renders the illustration, pieces resolved against the closet, and the stylist note', async () => {
    getItemsMock.mockResolvedValue({
      success: true,
      data: { items: [fakeItem({ id: 'blazer-1', category: 'Blazer', title: 'Navy wool blazer' })] },
    });
    outfitChatFlow.setPendingDetailsContext(CONTEXT);

    const { getByTestId, getByText, getAllByText } = render(<OutfitChatDetailsScreen />);

    // The title appears twice — the header and the illustration's
    // accessibility label — so match all and assert the count.
    expect(getAllByText(containsText('Stone bomber, styled.'))).toHaveLength(2);
    expect(getByText(containsText('Smart Casual'))).toBeTruthy();
    const panel = getByTestId('remote-image-panel');
    expect(panel.getAttribute('data-uri')).toBe('https://example.com/sketch.png');
    expect(getByTestId('stylists-note').getAttribute('data-why')).toBe('The bomber carries the look.');

    // The closet load resolves async — the blazer piece only carries its
    // matched id once that load lands.
    await waitFor(() => {
      const pieces = JSON.parse(getByTestId('pieces-grid').getAttribute('data-pieces') ?? '[]') as string[];
      expect(pieces).toContain('Outerwear:Navy wool blazer:blazer-1');
    });
    const pieces = JSON.parse(getByTestId('pieces-grid').getAttribute('data-pieces') ?? '[]') as string[];
    expect(pieces).toContain('Starting Piece:Stone bomber jacket:');
    expect(pieces).toContain('Top:White crewneck t-shirt:');
    expect(pieces).toContain('Shoes:White leather sneakers:');
  });

  it('renders the not-found state when no details context was stashed', () => {
    const { getByTestId, queryByTestId } = render(<OutfitChatDetailsScreen />);
    expect(getByTestId('error-state')).toBeTruthy();
    expect(queryByTestId('pieces-grid')).toBeNull();
    expect(queryByTestId('remote-image-panel')).toBeNull();
    expect(openMock).not.toHaveBeenCalled();
  });

  it('opens the viewer from the illustration with openedFromLookIds for this look', async () => {
    getItemsMock.mockResolvedValue({ success: true, data: { items: [] } });
    outfitChatFlow.setPendingDetailsContext(CONTEXT);

    const { getByTestId } = render(<OutfitChatDetailsScreen />);
    fireEvent.click(getByTestId('remote-image-panel'));

    expect(openMock).toHaveBeenCalledTimes(1);
    expect(openMock).toHaveBeenCalledWith({
      looks: [
        {
          id: 'https://example.com/sketch.png',
          imageUrl: 'https://example.com/sketch.png',
          accessibilityLabel: 'Stone bomber, styled.',
          detail: {
            title: 'Stone bomber, styled.',
            whyItWorks: 'The bomber carries the look.',
            stylingDirection: 'Keep it tonal.',
            fitNotes: ['Tailored, not tight.'],
          },
        },
      ],
      openedFromLookIds: ['https://example.com/sketch.png'],
    });
  });
});

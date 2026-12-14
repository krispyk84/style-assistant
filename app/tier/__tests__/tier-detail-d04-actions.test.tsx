// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

// Project Swiss Package 07 — D04 (#60) at the screen level. Tier Detail is
// the one canonical Outfit Details for Looks (Favourites + History), Week
// and Home. Only the Looks collections pass a detail context; every other
// origin must render exactly as before (no Save, no overflow). Planner
// actions are gated on O-2 / Round 7: `onAddToWeek` is never passed.
// Fixture data only.

const state = vi.hoisted(() => ({
  params: {} as Record<string, string | undefined>,
  cardProps: null as Record<string, unknown> | null,
  menuProps: null as { title: string; actions: { key: string; label: string; destructive?: boolean; onPress: () => void }[] } | null,
  runOverflowAction: vi.fn(),
  handleSave: vi.fn(async () => undefined),
}));

const recommendation = {
  tier: 'smart-casual',
  title: 'Brown corduroy layers',
  anchorItem: 'Brown corduroy jacket',
  keyPieces: [],
  shoes: [],
  accessories: [],
  fitNotes: [],
  whyItWorks: '',
  stylingDirection: '',
  detailNotes: [],
  sketchStatus: 'ready',
  sketchImageUrl: 'file:///fixture.png',
};

vi.mock('react-native', () => ({ View: (props: { children?: unknown }) => <div>{props.children as never}</div> }));
vi.mock('@/app/tier/useTierDetailData', () => ({
  useTierDetailData: () => ({
    stableParams: state.params,
    requestInput: { anchorItems: [], selectedTiers: ['smart-casual'] },
    matchedTier: { bestFor: ['Dinner'] },
    liveRecommendation: recommendation,
    closetItems: [],
  }),
}));
vi.mock('@/app/tier/useTierDetailMatching', () => ({
  useTierDetailMatching: () => ({ matchMap: {}, matchFeedbackMap: {}, regeneratingMatches: new Set(), handleMatchThumbsUp: vi.fn(), handleMatchThumbsDown: vi.fn() }),
}));
vi.mock('@/app/tier/useTierDetailActions', () => ({
  useTierDetailActions: () => ({ secondOpinionVisible: false, setSecondOpinionVisible: vi.fn(), outfitFeedback: null, handleOutfitFeedback: vi.fn() }),
}));
// The real hook is covered by use-tier-detail-look-actions.test.tsx; here
// only its model (resolveLookDetailActions, real) drives the screen.
vi.mock('@/app/tier/useTierDetailLookActions', async () => {
  const { resolveLookDetailActions } = await import('@/lib/look-detail-actions');
  return {
    useTierDetailLookActions: ({ context }: { context: Parameters<typeof resolveLookDetailActions>[0] }) => ({
      ...resolveLookDetailActions(context),
      isSaved: false,
      isSaving: false,
      handleSave: state.handleSave,
      runOverflowAction: state.runOverflowAction,
    }),
  };
});
vi.mock('@/components/cards/look-result-card', () => ({
  LookResultCard: (props: Record<string, unknown>) => {
    state.cardProps = props;
    return props.onSave ? <button onClick={props.onSave as () => void}>{props.saveLabel as string}</button> : <div data-testid="card" />;
  },
}));
vi.mock('@/components/cards/looks-gallery-item-menu', () => ({
  LooksGalleryItemMenu: (props: NonNullable<typeof state.menuProps>) => {
    state.menuProps = props;
    return <div data-testid="overflow-menu" />;
  },
}));
vi.mock('@/components/cards/look-result-card-helpers', () => ({ anchorClosetItemIdFrom: () => null }));
vi.mock('@/components/second-opinion/stylist-chooser-modal', () => ({ StylistChooserModal: () => null }));
vi.mock('@/components/ui/app-screen', () => ({ AppScreen: (props: { children?: unknown }) => <div>{props.children as never}</div> }));
vi.mock('@/components/ui/error-state', () => ({ ErrorState: () => null }));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: (props: { name: string }) => <i data-icon={props.name} /> }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: () => void; accessibilityLabel?: string }) => (
    <div role="button" aria-label={props.accessibilityLabel} onClick={() => props.onPress?.()}>{props.children as never}</div>
  ),
}));
vi.mock('@/components/ui/screen-header', () => ({
  ScreenHeader: (props: { rightAction?: unknown }) => <header data-testid="header">{(props.rightAction ?? null) as never}</header>,
}));
vi.mock('@/contexts/immersive-viewer-context', () => ({ useImmersiveViewer: () => ({ open: vi.fn() }) }));
vi.mock('@/contexts/theme-context', () => ({ useTheme: () => ({ theme: { colors: { text: '#111' } } }) }));
vi.mock('@/lib/analytics', () => ({ trackClosetMatchThumbDown: vi.fn(), trackClosetMatchThumbUp: vi.fn() }));
vi.mock('@/lib/immersive-viewer-helpers', () => ({ buildViewerDetailFromRecommendation: () => ({ title: 'x' }) }));
vi.mock('@/lib/look-route', () => ({ buildSelfieReviewHref: () => '/selfie-review' }));

const { TierDetailScreen } = await import('@/app/tier/TierDetailScreen');
const { buildOutfitHeadline } = await import('@/lib/outfit-utils');

afterEach(() => {
  cleanup();
  state.cardProps = null;
  state.menuProps = null;
  vi.clearAllMocks();
});

function renderWith(params: Record<string, string | undefined>) {
  state.params = { tier: 'smart-casual', requestId: 'req-1', ...params };
  return render(<TierDetailScreen />);
}

describe('Tier Detail — D04 actions by origin', () => {
  it('Week / Home (no context): unchanged — no Save, no overflow, no Add to week', () => {
    renderWith({});
    expect(state.cardProps).not.toBeNull();
    expect(state.cardProps!.onSave).toBeUndefined();
    expect(state.cardProps!.onAddToWeek).toBeUndefined();
    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
  });

  it('History: primary "Save to favourites" through the card’s own Save seam; no overflow', () => {
    renderWith({ lookSource: 'history' });
    expect(state.cardProps!.saveLabel).toBe('Save to favourites');
    expect(state.cardProps!.savedLabel).toBe('Saved to favourites');
    expect(state.cardProps!.onAddToWeek).toBeUndefined();
    fireEvent.click(screen.getByText('Save to favourites'));
    expect(state.handleSave).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
  });

  it('Favourite: no Save button; the overflow holds only a destructive "Remove from favourites"', () => {
    renderWith({ lookSource: 'favourite', savedOutfitId: 'req-1:smart-casual' });
    expect(state.cardProps!.onSave).toBeUndefined();
    expect(state.cardProps!.onAddToWeek).toBeUndefined();
    expect(screen.queryByText(/^Save/)).toBeNull();
    expect(screen.queryByTestId('overflow-menu')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByTestId('overflow-menu')).toBeTruthy();
    // The menu is titled with the same canonical headline the card shows.
    expect(state.menuProps!.title).toBe(buildOutfitHeadline(recommendation as never));
    expect(state.menuProps!.actions.map((a) => [a.label, a.destructive])).toEqual([['Remove from favourites', true]]);

    // The menu defers its action to after the sheet has gone; the action
    // itself only asks for confirmation (the hook owns the Alert).
    state.menuProps!.actions[0]!.onPress();
    expect(state.runOverflowAction).toHaveBeenCalledWith('remove-favourite');
  });

  it('a favourite context without its saved id falls back to no actions (never an untargeted remove)', () => {
    renderWith({ lookSource: 'favourite' });
    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
    expect(state.cardProps!.onSave).toBeUndefined();
  });
});

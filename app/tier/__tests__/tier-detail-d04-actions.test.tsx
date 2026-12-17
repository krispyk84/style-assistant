// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

// Project Swiss Package 07 — D04 (#60) at the screen level. Tier Detail is
// the one canonical Outfit Details for Looks (Favourites + History), Week
// and Home. Only the Looks collections pass a detail context; every other
// origin must render exactly as before (no Save, no Add to week, no
// Remove). Fixture data only.

const state = vi.hoisted(() => ({
  params: {} as Record<string, string | undefined>,
  cardProps: null as Record<string, unknown> | null,
  weekPickerModalProps: null as { visible: boolean; onClose: () => void; onSelectDay: (dayKey: string, dayLabel: string) => void } | null,
  confirmRemoveFavourite: vi.fn(),
  openWeekPicker: vi.fn(),
  closeWeekPicker: vi.fn(),
  handleAssignToWeek: vi.fn(),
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
      confirmRemoveFavourite: state.confirmRemoveFavourite,
      weekPickerVisible: false,
      openWeekPicker: state.openWeekPicker,
      closeWeekPicker: state.closeWeekPicker,
      handleAssignToWeek: state.handleAssignToWeek,
    }),
  };
});
vi.mock('@/components/cards/look-result-card', () => ({
  LookResultCard: (props: Record<string, unknown>) => {
    state.cardProps = props;
    return props.onSave ? <button onClick={props.onSave as () => void}>{props.saveLabel as string}</button> : <div data-testid="card" />;
  },
}));
vi.mock('@/components/week/week-picker-modal', () => ({
  WeekPickerModal: (props: NonNullable<typeof state.weekPickerModalProps>) => {
    state.weekPickerModalProps = props;
    return null;
  },
}));
vi.mock('@/components/cards/look-result-card-helpers', () => ({ anchorClosetItemIdFrom: () => null }));
vi.mock('@/components/second-opinion/stylist-chooser-modal', () => ({ StylistChooserModal: () => null }));
vi.mock('@/components/ui/app-screen', () => ({ AppScreen: (props: { children?: unknown }) => <div>{props.children as never}</div> }));
vi.mock('@/components/ui/error-state', () => ({ ErrorState: () => null }));
vi.mock('@/components/ui/screen-header', () => ({
  ScreenHeader: () => <header data-testid="header" />,
}));
vi.mock('@/contexts/immersive-viewer-context', () => ({ useImmersiveViewer: () => ({ open: vi.fn() }) }));
vi.mock('@/contexts/theme-context', () => ({ useTheme: () => ({ theme: { colors: { text: '#111' } } }) }));
vi.mock('@/lib/analytics', () => ({ trackClosetMatchThumbDown: vi.fn(), trackClosetMatchThumbUp: vi.fn() }));
vi.mock('@/lib/immersive-viewer-helpers', () => ({ buildViewerDetailFromRecommendation: () => ({ title: 'x' }) }));
vi.mock('@/lib/look-route', () => ({ buildSelfieReviewHref: () => '/selfie-review' }));

const { TierDetailScreen } = await import('@/app/tier/TierDetailScreen');

afterEach(() => {
  cleanup();
  state.cardProps = null;
  state.weekPickerModalProps = null;
  vi.clearAllMocks();
});

function renderWith(params: Record<string, string | undefined>) {
  state.params = { tier: 'smart-casual', requestId: 'req-1', ...params };
  return render(<TierDetailScreen />);
}

describe('Tier Detail — D04 actions by origin', () => {
  it('no detailContext at all: unchanged — no Save, no Add to week, no Remove; full-width illustration', () => {
    renderWith({});
    expect(state.cardProps).not.toBeNull();
    expect(state.cardProps!.onSave).toBeUndefined();
    expect(state.cardProps!.onAddToWeek).toBeUndefined();
    expect(state.cardProps!.onRemoveFromFavourites).toBeUndefined();
    expect(state.cardProps!.illustrationPresentation).toBe('full');
    expect(state.cardProps!.metadataTags).toEqual(['Dinner']);
  });

  it('Home (ER03 — a home detailContext): no Save, no Add to week, no Remove; reduced-preview illustration (already seen full-bleed on Home\'s hero)', () => {
    renderWith({ lookSource: 'home' });
    expect(state.cardProps!.onSave).toBeUndefined();
    expect(state.cardProps!.onAddToWeek).toBeUndefined();
    expect(state.cardProps!.onRemoveFromFavourites).toBeUndefined();
    expect(state.cardProps!.illustrationPresentation).toBe('preview');
  });

  it('Week (ER06 — a week detailContext): no Save, no Add to week, no Remove; full-width illustration (only a 56pt thumbnail, never seen full-bleed); the planned day leads metadataTags', () => {
    renderWith({ lookSource: 'week', dayLabel: 'Tuesday, December 16' });
    expect(state.cardProps!.onSave).toBeUndefined();
    expect(state.cardProps!.onAddToWeek).toBeUndefined();
    expect(state.cardProps!.onRemoveFromFavourites).toBeUndefined();
    expect(state.cardProps!.illustrationPresentation).toBe('full');
    expect(state.cardProps!.metadataTags).toEqual(['Tuesday, December 16', 'Dinner']);
  });

  it('History: primary "Save to favourites" through the card’s own Save seam; no Add to week, no Remove', () => {
    renderWith({ lookSource: 'history' });
    expect(state.cardProps!.saveLabel).toBe('Save to favourites');
    expect(state.cardProps!.savedLabel).toBe('Saved to favourites');
    expect(state.cardProps!.onAddToWeek).toBeUndefined();
    expect(state.cardProps!.onRemoveFromFavourites).toBeUndefined();
    fireEvent.click(screen.getByText('Save to favourites'));
    expect(state.handleSave).toHaveBeenCalledTimes(1);
  });

  it('Favourite: no Save button; Add to week and Remove from favourites are both direct actions; full-width illustration', () => {
    renderWith({ lookSource: 'favourite', savedOutfitId: 'req-1:smart-casual' });
    expect(state.cardProps!.onSave).toBeUndefined();
    expect(screen.queryByText(/^Save/)).toBeNull();
    expect(state.cardProps!.illustrationPresentation).toBe('full');

    expect(typeof state.cardProps!.onAddToWeek).toBe('function');
    (state.cardProps!.onAddToWeek as () => void)();
    expect(state.openWeekPicker).toHaveBeenCalledTimes(1);

    expect(typeof state.cardProps!.onRemoveFromFavourites).toBe('function');
    (state.cardProps!.onRemoveFromFavourites as () => void)();
    expect(state.confirmRemoveFavourite).toHaveBeenCalledTimes(1);

    // The WeekPickerModal is always mounted, visibility driven by the hook.
    expect(state.weekPickerModalProps).not.toBeNull();
    state.weekPickerModalProps!.onSelectDay('2026-01-05', 'Monday');
    expect(state.handleAssignToWeek).toHaveBeenCalledWith('2026-01-05', 'Monday');
  });

  it('a favourite context without its saved id falls back to no actions (never an untargeted remove)', () => {
    renderWith({ lookSource: 'favourite' });
    expect(state.cardProps!.onSave).toBeUndefined();
    expect(state.cardProps!.onAddToWeek).toBeUndefined();
    expect(state.cardProps!.onRemoveFromFavourites).toBeUndefined();
  });
});

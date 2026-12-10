// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// This is the core of the generation request model (sections 14/18 of the
// Ask a Stylist spec): proves inline validation, that exactly 3 looks are
// requested via the same variantRequestIds mechanism the original multi-look
// flow already uses, that anchor ids/brief/stylistId/closetOnly all reach
// the actual navigation params (buildSubmitRouteParams runs for REAL here,
// not mocked — that's what proves the request model, not a description of
// it), tier-inference failure handling, and duplicate-submission prevention.
//
// useAnchorItemsForm/useStylistOutfitForm are mocked at module scope so this
// file can drive StylistOutfitFormContainer's OWN submit/validation/
// navigation logic directly, without needing to interact with the real
// anchor-picker/mic UI (covered by their own component test files) just to
// get a populated fixture state.

const pushMock = vi.fn();
// Captures the callback the component registers via useFocusEffect without
// auto-invoking it (a real useEffect-based mock would fire on every mount,
// resetting isSubmitting before the duplicate-submission/error-state tests
// below get to observe it). The dedicated "regains focus" test below invokes
// the captured callback directly to simulate expo-router calling it when
// this screen becomes focused again — the actual trigger for the bug this
// hook fixes (see StylistOutfitFormContainer.tsx).
const { useFocusEffectMock } = vi.hoisted(() => ({ useFocusEffectMock: vi.fn() }));
vi.mock('expo-router', () => ({
  router: { push: pushMock },
  useFocusEffect: useFocusEffectMock,
}));

vi.mock('@/lib/weather-storage', () => ({ loadWeatherContext: vi.fn().mockResolvedValue(null) }));

const { inferStylistTierMock } = vi.hoisted(() => ({ inferStylistTierMock: vi.fn() }));
vi.mock('@/services/outfits', () => ({ outfitsService: { inferStylistTier: inferStylistTierMock } }));

// Package 03: the container now owns its AppScreen, title and pinned
// footer (inline summary / missing-input line + the primary action), like
// Style a piece. The view is mocked down to the submit error it renders;
// the footer is rendered for real through thin stand-ins below. The
// PrimaryButton stand-in deliberately ignores `disabled` (exposing it as
// data-disabled) so the container's own validation path stays testable.
vi.mock('@/components/forms/StylistOutfitFormView', () => ({
  StylistOutfitFormView: (props: { submitError: string | null }) => (
    <div>{props.submitError ? <div>{props.submitError}</div> : null}</div>
  ),
}));
vi.mock('react-native', () => ({ View: (props: { children?: unknown }) => <div>{props.children as any}</div> }));
vi.mock('@/components/ui/app-screen', () => ({
  AppScreen: (props: { children?: unknown; footer?: unknown }) => (
    <div>
      {props.children as any}
      <footer>{props.footer as any}</footer>
    </div>
  ),
}));
vi.mock('@/components/ui/screen-header', () => ({ ScreenHeader: () => null }));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown; testID?: string }) => <span data-testid={props.testID}>{props.children as any}</span>,
}));
vi.mock('@/components/ui/primary-button', () => ({
  PrimaryButton: (props: { label: string; onPress: () => void; disabled?: boolean; loading?: boolean }) => (
    <button data-testid="primary-button" data-disabled={props.disabled ? 'true' : 'false'} data-loading={props.loading ? 'true' : 'false'} onClick={props.onPress}>
      {props.label}
    </button>
  ),
}));
const { readiness } = vi.hoisted(() => ({ readiness: { current: { ready: true, missing: [] as string[] } } }));
vi.mock('@/lib/closet-readiness', () => ({ evaluateClosetReadiness: () => readiness.current }));

function primary() {
  return screen.getByTestId('primary-button') as HTMLButtonElement;
}
function footerNote() {
  return screen.queryByTestId('generation-footer-note')?.textContent ?? '';
}

// D01 confirmation sheet (Package 02) — a thin stand-in mirroring the real
// sheet's contract: Confirm dismisses first (onClose) and only then runs
// onConfirm; Keep editing dismisses with no action.
vi.mock('@/components/generation/GenerationConfirmSheet', () => ({
  GenerationConfirmSheet: (props: { summary: string; triggers: string[]; confirmLabel: string; onConfirm: () => void; onClose: () => void }) => (
    <div data-testid="confirm-sheet" data-triggers={props.triggers.join(',')}>
      <div data-testid="confirm-summary">{props.summary}</div>
      <button data-testid="confirm-sheet-confirm" onClick={() => { props.onClose(); props.onConfirm(); }}>{props.confirmLabel}</button>
      <button data-testid="confirm-sheet-cancel" onClick={props.onClose}>Keep editing</button>
    </div>
  ),
}));
vi.mock('@/lib/stylists', () => ({
  STYLISTS: [
    { id: 'vittorio', name: 'Vittorio' },
    { id: 'alessandra', name: 'Alessandra' },
  ],
}));

const { anchorFormMock } = vi.hoisted(() => ({
  anchorFormMock: vi.fn(() => ({
    populatedAnchorItems: [{ id: 'a1', description: 'navy blazer', image: null, uploadedImage: null }],
    shouldAddAnchorToCloset: false,
    anchorError: null as string | null,
    setAnchorError: vi.fn(),
    isAnchorOutsideWardrobe: false,
    acknowledgedOutsideWardrobe: false,
  })),
}));
vi.mock('@/components/forms/useAnchorItemsForm', () => ({ useAnchorItemsForm: anchorFormMock }));

const { stylistFormMock } = vi.hoisted(() => ({
  stylistFormMock: vi.fn(() => ({
    stylistId: 'alessandra' as 'vittorio' | 'alessandra' | null,
    stylistBrief: 'Dinner downtown, keep it current.',
    closetOnly: false,
    collectionId: null as string | null,
    stylistError: null as string | null,
    briefError: null as string | null,
    setStylistError: vi.fn(),
    setBriefError: vi.fn(),
    rememberCollection: vi.fn(),
  })),
}));
vi.mock('@/components/forms/useStylistOutfitForm', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/forms/useStylistOutfitForm')>()),
  useStylistOutfitForm: stylistFormMock,
}));

const { StylistOutfitForm } = await import('@/components/forms/StylistOutfitFormContainer');

beforeEach(() => {
  vi.clearAllMocks();
  readiness.current = { ready: true, missing: [] };
  anchorFormMock.mockReturnValue({
    populatedAnchorItems: [{ id: 'a1', description: 'navy blazer', image: null, uploadedImage: null }],
    shouldAddAnchorToCloset: false,
    anchorError: null,
    setAnchorError: vi.fn(),
    isAnchorOutsideWardrobe: false,
    acknowledgedOutsideWardrobe: false,
  });
  stylistFormMock.mockReturnValue({
    stylistId: 'alessandra',
    stylistBrief: 'Dinner downtown, keep it current.',
    // Closet-only ON: no D01 trigger (3 looks is not above the default),
    // so Generate submits directly — the pre-Package-02 path pinned here.
    closetOnly: true,
    collectionId: null,
    stylistError: null,
    briefError: null,
    setStylistError: vi.fn(),
    setBriefError: vi.fn(),
    rememberCollection: vi.fn(),
  });
});

afterEach(() => {
  cleanup();
});

describe('StylistOutfitFormContainer — validation', () => {
  it('blocks submission and reports an anchor error when no pieces are selected', () => {
    const setAnchorError = vi.fn();
    anchorFormMock.mockReturnValue({
      populatedAnchorItems: [], shouldAddAnchorToCloset: false, anchorError: null, setAnchorError,
      isAnchorOutsideWardrobe: false, acknowledgedOutsideWardrobe: false,
    });

    render(<StylistOutfitForm />);
    fireEvent.click(primary());

    expect(setAnchorError).toHaveBeenCalledWith('Add an image, a description, or both before continuing.');
    expect(inferStylistTierMock).not.toHaveBeenCalled();
    expect(pushMock).not.toHaveBeenCalled();
  });

  it('blocks submission and reports a stylist error when no stylist is selected', () => {
    const setStylistError = vi.fn();
    stylistFormMock.mockReturnValue({
      stylistId: null, stylistBrief: 'Dinner downtown.', closetOnly: false, collectionId: null,
      stylistError: null, briefError: null, setStylistError, setBriefError: vi.fn(), rememberCollection: vi.fn(),
    });

    render(<StylistOutfitForm />);
    fireEvent.click(primary());

    expect(setStylistError).toHaveBeenCalledWith('Choose a stylist to continue.');
    expect(inferStylistTierMock).not.toHaveBeenCalled();
  });

  it('blocks submission and reports a brief error when the brief is empty', () => {
    const setBriefError = vi.fn();
    stylistFormMock.mockReturnValue({
      stylistId: 'vittorio', stylistBrief: '   ', closetOnly: false, collectionId: null,
      stylistError: null, briefError: null, setStylistError: vi.fn(), setBriefError, rememberCollection: vi.fn(),
    });

    render(<StylistOutfitForm />);
    fireEvent.click(primary());

    expect(setBriefError).toHaveBeenCalledWith('Tell your stylist what you need before generating.');
    expect(inferStylistTierMock).not.toHaveBeenCalled();
  });
});

describe('StylistOutfitFormContainer — generation request', () => {
  it('requests exactly 3 looks, preserving anchor ids, the brief, the stylist, and closetOnly', async () => {
    inferStylistTierMock.mockResolvedValue({ success: true, data: { tier: 'smart-casual' }, error: null });
    stylistFormMock.mockReturnValue({
      stylistId: 'alessandra', stylistBrief: 'Dinner downtown, keep it current.', closetOnly: true, collectionId: null,
      stylistError: null, briefError: null, setStylistError: vi.fn(), setBriefError: vi.fn(), rememberCollection: vi.fn(),
    });

    render(<StylistOutfitForm />);
    fireEvent.click(primary());
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));

    expect(inferStylistTierMock).toHaveBeenCalledWith('Dinner downtown, keep it current.');

    const call = pushMock.mock.calls[0]![0];
    expect(call.pathname).toBe('/results/[requestId]');
    const params = call.params;

    expect(params.stylistId).toBe('alessandra');
    expect(params.tiers).toBe('smart-casual');
    expect(params.additionalDetails).toBe('Dinner downtown, keep it current.');
    expect(params.closetOnly).toBe('true');
    // 3 looks total = the primary requestId + 2 variant ids.
    expect(params.lookCount).toBe('3');
    expect(params.variantRequestIds.split(',')).toHaveLength(2);

    const anchorItems = JSON.parse(params.anchorItems);
    expect(anchorItems).toHaveLength(1);
    expect(anchorItems[0].description).toBe('navy blazer');
  });

  it('surfaces an error and does not navigate when tier inference fails', async () => {
    inferStylistTierMock.mockResolvedValue({ success: false, data: null, error: { code: 'X', message: 'Could not understand the brief.' } });

    render(<StylistOutfitForm />);
    fireEvent.click(primary());
    await screen.findByText('Could not understand the brief.');

    expect(pushMock).not.toHaveBeenCalled();
  });

  it('prevents a duplicate submission while a request is already in progress', async () => {
    let resolveTier!: (v: unknown) => void;
    inferStylistTierMock.mockReturnValue(new Promise((resolve) => { resolveTier = resolve; }));

    render(<StylistOutfitForm />);
    fireEvent.click(primary());
    fireEvent.click(primary());
    fireEvent.click(primary());

    resolveTier({ success: true, data: { tier: 'casual' }, error: null });
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));

    expect(inferStylistTierMock).toHaveBeenCalledTimes(1);
  });
});

// ── S3 fix: back-navigation from results left the form stuck mid-submission ─
//
// A successful submit deliberately never resets isSubmitting (it expected
// the screen to unmount on navigation — see the comment in
// StylistOutfitFormContainer.tsx). But expo-router's stack keeps this screen
// instance mounted, so navigating back re-focuses that same stuck state:
// a permanently disabled "Generating..." button with no way to submit again
// without leaving and re-entering the flow. Caught via physical-device
// testing, not the deterministic suite — this test locks in the fix.
describe('StylistOutfitFormContainer — regains focus after a successful submit', () => {
  it('resets isSubmitting and submitError so the form is usable again on back-navigation', async () => {
    inferStylistTierMock.mockResolvedValue({ success: true, data: { tier: 'smart-casual' }, error: null });

    render(<StylistOutfitForm />);
    fireEvent.click(primary());
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));

    // Mirrors the screenshot: still mounted, still stuck submitting, exactly
    // as if the user just navigated back from results.
    expect(primary().dataset.loading).toBe('true');

    const registeredFocusCallback = useFocusEffectMock.mock.calls.at(-1)![0] as () => void;
    act(() => {
      registeredFocusCallback();
    });

    expect(primary().dataset.loading).toBe('false');
  });
});

// ── Package 02 / D01: generation commitment boundary (#47) ──────────────────
//
// inferStylistTier is itself an AI call made on submit, so it counts as the
// start of the request here alongside router.push. Both are mocked.
describe('StylistOutfitFormContainer — D01 commitment boundary', () => {
  function setStylistForm(overrides: Record<string, unknown>) {
    stylistFormMock.mockReturnValue({ ...stylistFormMock(), ...overrides } as never);
  }

  it('passes the inline summary built from the pending request', () => {
    render(<StylistOutfitForm />);
    expect(footerNote()).toBe('Alessandra styles 3 looks around your starting piece. Only pieces you own.');
  });

  it('no trigger (3 looks, closet-only on): submits directly with no confirmation sheet', async () => {
    inferStylistTierMock.mockResolvedValue({ success: true, data: { tier: 'casual' }, error: null });
    render(<StylistOutfitForm />);
    fireEvent.click(primary());
    expect(screen.queryByTestId('confirm-sheet')).toBeNull();
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));
  });

  it('T2 (closet-only off): confirmation first; cancel starts nothing', () => {
    setStylistForm({ closetOnly: false });
    render(<StylistOutfitForm />);
    fireEvent.click(primary());
    expect(screen.getByTestId('confirm-sheet').dataset.triggers).toBe('closet-only-off');
    fireEvent.click(screen.getByTestId('confirm-sheet-cancel'));
    expect(inferStylistTierMock).not.toHaveBeenCalled();
    expect(pushMock).not.toHaveBeenCalled();
  });

  it('T2: confirming starts exactly one request', async () => {
    inferStylistTierMock.mockResolvedValue({ success: true, data: { tier: 'casual' }, error: null });
    setStylistForm({ closetOnly: false });
    render(<StylistOutfitForm />);
    fireEvent.click(primary());
    fireEvent.click(screen.getByTestId('confirm-sheet-confirm'));
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));
    expect(inferStylistTierMock).toHaveBeenCalledTimes(1);
  });

  it('validation still runs before any confirmation', () => {
    setStylistForm({ closetOnly: false, stylistId: null });
    render(<StylistOutfitForm />);
    fireEvent.click(primary());
    expect(screen.queryByTestId('confirm-sheet')).toBeNull();
    expect(inferStylistTierMock).not.toHaveBeenCalled();
  });

  it('double-submit: two taps in the same frame produce exactly one request', async () => {
    inferStylistTierMock.mockResolvedValue({ success: true, data: { tier: 'casual' }, error: null });
    render(<StylistOutfitForm />);
    act(() => {
      fireEvent.click(primary());
      fireEvent.click(primary());
    });
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));
    expect(inferStylistTierMock).toHaveBeenCalledTimes(1);
  });

  it('a failed tier inference re-arms the action for a retry', async () => {
    inferStylistTierMock.mockResolvedValueOnce({ success: false, data: null, error: { code: 'X', message: 'Could not understand the brief.' } });
    inferStylistTierMock.mockResolvedValueOnce({ success: true, data: { tier: 'casual' }, error: null });
    render(<StylistOutfitForm />);
    fireEvent.click(primary());
    await screen.findByText('Could not understand the brief.');
    fireEvent.click(primary());
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));
    expect(inferStylistTierMock).toHaveBeenCalledTimes(2);
  });

  it('names the missing starting piece when there is none', () => {
    anchorFormMock.mockReturnValue({
      populatedAnchorItems: [],
      shouldAddAnchorToCloset: false,
      anchorError: null,
      setAnchorError: vi.fn(),
      isAnchorOutsideWardrobe: false,
      acknowledgedOutsideWardrobe: false,
    });
    render(<StylistOutfitForm />);
    expect(footerNote()).toBe('Add a starting piece to continue.');
  });

  it('Trips swap entry keeps its previous behaviour: no summary, no confirmation', async () => {
    inferStylistTierMock.mockResolvedValue({ success: true, data: { tier: 'casual' }, error: null });
    setStylistForm({ closetOnly: false });
    render(<StylistOutfitForm swapDayTitle="Day 2" swapTripId="trip-fixture" />);
    expect(footerNote()).toBe('');
    fireEvent.click(primary());
    expect(screen.queryByTestId('confirm-sheet')).toBeNull();
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));
  });
});

// ── Package 03 — unified creation experience (#46, #52, #53) ────────────────
describe('StylistOutfitFormContainer — Package 03', () => {
  function setStylistForm(overrides: Record<string, unknown>) {
    stylistFormMock.mockReturnValue({ ...stylistFormMock(), ...overrides } as never);
  }
  function setAnchorForm(overrides: Record<string, unknown>) {
    anchorFormMock.mockReturnValue({ ...anchorFormMock(), ...overrides } as never);
  }

  it('#46: the primary action names the same intent as the entry and title', () => {
    render(<StylistOutfitForm />);
    expect(primary().textContent).toBe('Ask Alessandra for 3 looks');
  });

  it('#46: before a stylist is chosen it still reads as asking a stylist', () => {
    setStylistForm({ stylistId: null });
    render(<StylistOutfitForm />);
    expect(primary().textContent).toBe('Ask a stylist for 3 looks');
  });

  it('#53b: a missing stylist is named exactly and the action is disabled', () => {
    setStylistForm({ stylistId: null });
    render(<StylistOutfitForm />);
    expect(footerNote()).toBe('Choose a stylist to continue.');
    expect(primary().dataset.disabled).toBe('true');
  });

  it('#53b: a missing brief is named exactly and the action is disabled', () => {
    setStylistForm({ stylistBrief: '  ' });
    render(<StylistOutfitForm />);
    expect(footerNote()).toBe('Tell your stylist what you need to continue.');
    expect(primary().dataset.disabled).toBe('true');
  });

  it('#53b: every missing required input is listed together, optional ones never', () => {
    setAnchorForm({ populatedAnchorItems: [] });
    setStylistForm({ stylistId: null, stylistBrief: '' });
    render(<StylistOutfitForm />);
    expect(footerNote()).toBe('Add a starting piece, choose a stylist and tell your stylist what you need to continue.');
  });

  it('Trips swap keeps the old disabled rule (piece only) and no prerequisite line', () => {
    setStylistForm({ stylistId: null });
    render(<StylistOutfitForm swapDayTitle="Day 2" swapTripId="trip-fixture" />);
    expect(primary().dataset.disabled).toBe('false');
    expect(footerNote()).toBe('');
  });

  it('#53d: a chosen formality is used as-is — no tier-inference AI call', async () => {
    setStylistForm({ formality: 'business' });
    render(<StylistOutfitForm />);
    fireEvent.click(primary());
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));
    expect(inferStylistTierMock).not.toHaveBeenCalled();
    expect(pushMock.mock.calls[0]![0].params.tiers).toBe('business');
  });

  it('#53d: an occasion leads the brief sent to the stylist (and to tier inference)', async () => {
    inferStylistTierMock.mockResolvedValue({ success: true, data: { tier: 'smart-casual' }, error: null });
    setStylistForm({ occasion: 'Dinner' });
    render(<StylistOutfitForm />);
    fireEvent.click(primary());
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));
    const expected = 'Occasion: Dinner.\nDinner downtown, keep it current.';
    expect(inferStylistTierMock).toHaveBeenCalledWith(expected);
    expect(pushMock.mock.calls[0]![0].params.additionalDetails).toBe(expected);
  });

  it('wardrobe scope reaches the request while closet-only is on', async () => {
    inferStylistTierMock.mockResolvedValue({ success: true, data: { tier: 'casual' }, error: null });
    setStylistForm({ collectionId: 'w-business' });
    render(<StylistOutfitForm />);
    fireEvent.click(primary());
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));
    expect(pushMock.mock.calls[0]![0].params.collectionId).toBe('w-business');
  });

  it('#52: below closet readiness, closet-only is effectively OFF in the summary and the request', async () => {
    inferStylistTierMock.mockResolvedValue({ success: true, data: { tier: 'casual' }, error: null });
    readiness.current = { ready: false, missing: ['2 more bottoms'] };
    setAnchorForm({ closetItems: [], isClosetLoaded: true });
    setStylistForm({ closetOnly: true, collectionId: 'w-business' });
    render(<StylistOutfitForm />);
    // The summary states it; T2 then asks for confirmation as usual.
    expect(footerNote()).toBe("Alessandra styles 3 looks around your starting piece. May include pieces you don't own.");
    fireEvent.click(primary());
    fireEvent.click(screen.getByTestId('confirm-sheet-confirm'));
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));
    const params = pushMock.mock.calls[0]![0].params;
    expect(params.closetOnly).not.toBe('true');
    expect(params.collectionId).toBeUndefined();
  });

  it('AC8: opening and leaving the session without submitting makes no AI request and navigates nowhere', () => {
    const { unmount } = render(<StylistOutfitForm />);
    unmount();
    expect(inferStylistTierMock).not.toHaveBeenCalled();
    expect(pushMock).not.toHaveBeenCalled();
  });
});

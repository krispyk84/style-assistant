// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// Corrective Pass Phase 2, item 2.2 (P1): back-navigation from results left
// "Style a piece" stuck mid-submission — the primary button stayed on
// "Creating 2 looks" (disabled) because handleContinue sets isSubmitting
// true before router.push and nothing ever cleared it, while expo-router's
// stack keeps the form screen mounted under results. The fix is a
// useFocusEffect reset mirroring StylistOutfitFormContainer (commit
// a7485c0c, locked in by its :199-235 focus test). This file locks in the
// same fix here, and proves the reset touches ONLY the transient submit
// flag — never the brief — and never fires a submission itself.
//
// useStartingPieces/useCreateLookRequestForm are mocked at module scope so
// this file can drive CreateLookRequestFormContainer's OWN submit/
// navigation logic directly, without needing the real anchor-picker UI
// just to get a populated fixture state. buildSubmitRouteParams runs for
// REAL here, not mocked — that's what proves a fresh submit mints a fresh
// requestId, not a description of it.

const pushMock = vi.fn();
// Captures the callback the component registers via useFocusEffect without
// auto-invoking it (a real useEffect-based mock would fire on every mount,
// resetting isSubmitting before the tests below get to observe it). Each
// test invokes the captured callback directly to simulate expo-router
// calling it when this screen becomes focused again — the actual trigger
// for the bug this hook fixes (see CreateLookRequestFormContainer.tsx).
const { useFocusEffectMock } = vi.hoisted(() => ({ useFocusEffectMock: vi.fn() }));
vi.mock('expo-router', () => ({
  router: { push: pushMock },
  useFocusEffect: useFocusEffectMock,
}));

const { loadWeatherContextMock } = vi.hoisted(() => ({ loadWeatherContextMock: vi.fn() }));
vi.mock('@/lib/weather-storage', () => ({ loadWeatherContext: loadWeatherContextMock }));

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as any}</div>,
}));
vi.mock('@/components/ui/app-screen', () => ({
  AppScreen: (props: { children?: unknown; footer?: unknown }) => (
    <div>
      {props.children as any}
      {props.footer as any}
    </div>
  ),
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown; testID?: string }) => <span data-testid={props.testID}>{props.children as any}</span>,
}));
vi.mock('@/components/ui/screen-header', () => ({ ScreenHeader: () => null }));
vi.mock('@/components/closet/HelpMePickModal', () => ({ HelpMePickModal: () => null }));
// Latest PrimaryButton props — lets a test call onPress twice inside ONE
// act(), i.e. two taps landing in the same frame before any re-render.
const { primaryProps } = vi.hoisted(() => ({ primaryProps: { current: null as null | { onPress?: () => void } } }));
vi.mock('@/components/ui/primary-button', () => ({
  PrimaryButton: (props: { label: string; disabled?: boolean; loading?: boolean; onPress?: () => void; accessibilityHint?: string }) => (
    primaryProps.current = props,
    <button
      data-testid="primary-button"
      aria-description={props.accessibilityHint}
      disabled={props.disabled || props.loading}
      data-loading={props.loading ? 'true' : 'false'}
      onClick={props.onPress}>
      {props.label}
    </button>
  ),
}));
vi.mock('@/components/forms/CreateLookRequestFormView', () => ({
  CreateLookRequestFormView: (props: {
    startingPieces: { items: { description: string }[] };
    lookForm: { selectedTiers: string[]; lookCount: number };
    sourcing?: { effectiveClosetOnly: boolean; showToggle: boolean; note: string | null };
    onHelpMePick?: () => void;
  }) => (
    <div>
      <div data-testid="sourcing-note">{props.sourcing?.note ?? ''}</div>
      <div data-testid="sourcing-toggle">{props.sourcing?.showToggle ? 'shown' : 'hidden'}</div>
      <div data-testid="help-me-choose">{props.onHelpMePick ? 'offered' : 'absent'}</div>
      <div data-testid="starting-pieces">{props.startingPieces.items.map((item) => item.description).join(', ')}</div>
      <div data-testid="selected-tiers">{props.lookForm.selectedTiers.join(', ')}</div>
      <div data-testid="look-count">{String(props.lookForm.lookCount)}</div>
    </div>
  ),
}));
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

vi.mock('@/components/closet/useHelpMePick', () => ({ useHelpMePick: () => ({ open: vi.fn() }) }));

const { readiness } = vi.hoisted(() => ({ readiness: { current: { ready: true, missing: [] as string[] } } }));
vi.mock('@/lib/closet-readiness', () => ({ evaluateClosetReadiness: () => readiness.current }));

const { startingPiecesMock } = vi.hoisted(() => ({
  startingPiecesMock: vi.fn(() => ({
    items: [{ id: 'a1', description: 'navy blazer', image: null, uploadedImage: null }],
    isUploading: false,
    shouldAddAnchorToCloset: false,
    closetItems: [],
    setAnchorError: vi.fn(),
    handleClosetItemSelected: vi.fn(),
  })),
}));
vi.mock('@/components/forms/useStartingPieces', () => ({ useStartingPieces: startingPiecesMock }));

const { lookFormMock } = vi.hoisted(() => ({
  lookFormMock: vi.fn(() => ({
    vibeKeywords: '',
    selectedTiers: ['smart-casual'],
    setTierError: vi.fn(),
    selectedSeason: null,
    includeBag: false,
    includeHat: false,
    // Closet-only ON + 2 looks: no D01 trigger applies, so the primary
    // action submits directly (the pre-Package-02 path these tests pin).
    closetOnly: true,
    additionalDetails: '',
    lookCount: 2,
    totalLookCount: 2,
  })),
}));
vi.mock('@/components/forms/useCreateLookRequestForm', () => ({ useCreateLookRequestForm: lookFormMock }));

const { CreateLookRequestForm } = await import('@/components/forms/CreateLookRequestFormContainer');

function primaryButton() {
  return screen.getByTestId('primary-button') as HTMLButtonElement;
}

function fireFocusCallback() {
  const callback = useFocusEffectMock.mock.calls.at(-1)![0] as () => void;
  act(() => {
    callback();
  });
}

function submitAndWaitForPush() {
  fireEvent.click(primaryButton());
  return waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));
}

beforeEach(() => {
  vi.clearAllMocks();
  readiness.current = { ready: true, missing: [] };
  loadWeatherContextMock.mockResolvedValue(null);
  startingPiecesMock.mockReturnValue({
    items: [{ id: 'a1', description: 'navy blazer', image: null, uploadedImage: null }],
    isUploading: false,
    shouldAddAnchorToCloset: false,
    closetItems: [],
    setAnchorError: vi.fn(),
    handleClosetItemSelected: vi.fn(),
  });
  lookFormMock.mockReturnValue({
    vibeKeywords: '',
    selectedTiers: ['smart-casual'],
    setTierError: vi.fn(),
    selectedSeason: null,
    includeBag: false,
    includeHat: false,
    // Closet-only ON + 2 looks: no D01 trigger applies, so the primary
    // action submits directly (the pre-Package-02 path these tests pin).
    closetOnly: true,
    additionalDetails: '',
    lookCount: 2,
    totalLookCount: 2,
  });
});

afterEach(() => {
  cleanup();
});

// ── P1 fix: back-navigation from results left the form stuck mid-submission ─
//
// A successful submit deliberately never resets isSubmitting (it expected
// the screen to unmount on navigation — see the comment in
// CreateLookRequestFormContainer.tsx). But expo-router's stack keeps this
// screen instance mounted, so navigating back re-focuses that same stuck
// state: a permanently disabled "Creating 2 looks" button with no way to
// submit again without leaving and re-entering the flow. Caught via
// physical-device testing, not the deterministic suite — these tests lock
// in the fix.
describe('CreateLookRequestFormContainer — regains focus after a successful submit', () => {
  it('shows "Creating 2 looks" (disabled) after submit, then "Create 2 looks" (enabled) on back-navigation, with form inputs unchanged', async () => {
    render(<CreateLookRequestForm />);

    expect(primaryButton().textContent).toBe('Create 2 looks');
    expect(primaryButton().disabled).toBe(false);

    await submitAndWaitForPush();

    // Mirrors the device report: still mounted, still stuck submitting,
    // exactly as if the user just navigated back from results.
    expect(primaryButton().textContent).toBe('Creating 2 looks');
    expect(primaryButton().disabled).toBe(true);
    expect(primaryButton().dataset.loading).toBe('true');

    fireFocusCallback();

    expect(primaryButton().textContent).toBe('Create 2 looks');
    expect(primaryButton().disabled).toBe(false);
    expect(primaryButton().dataset.loading).toBe('false');

    // The reset touches ONLY the transient submit flag — the brief survives.
    expect(screen.getByTestId('starting-pieces').textContent).toBe('navy blazer');
    expect(screen.getByTestId('selected-tiers').textContent).toBe('smart-casual');
    expect(screen.getByTestId('look-count').textContent).toBe('2');

    // The return trip itself fired no second submission.
    expect(pushMock).toHaveBeenCalledTimes(1);
  });

  it('clears the loading state on return so a completed generation leaves a usable form', async () => {
    render(<CreateLookRequestForm />);

    await submitAndWaitForPush();
    expect(primaryButton().dataset.loading).toBe('true');

    fireFocusCallback();

    // Loading prop false + button not busy: the completed generation's
    // loading state is gone, not just relabelled.
    expect(primaryButton().dataset.loading).toBe('false');
    expect(primaryButton().disabled).toBe(false);
    expect(primaryButton().textContent).toBe('Create 2 looks');
  });

  it('prevents a duplicate submission while a request is already in progress, and the focus reset does not itself trigger a second push', async () => {
    let resolveWeather!: (v: unknown) => void;
    loadWeatherContextMock.mockReturnValue(new Promise((resolve) => { resolveWeather = resolve; }));

    render(<CreateLookRequestForm />);
    fireEvent.click(primaryButton());
    fireEvent.click(primaryButton());
    fireEvent.click(primaryButton());

    // Still awaiting the weather context: nothing navigated yet, and the
    // double-tap guard held — the weather load ran exactly once.
    expect(pushMock).not.toHaveBeenCalled();
    expect(loadWeatherContextMock).toHaveBeenCalledTimes(1);
    expect(primaryButton().textContent).toBe('Creating 2 looks');
    expect(primaryButton().disabled).toBe(true);

    resolveWeather(null);
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));

    fireFocusCallback();

    expect(pushMock).toHaveBeenCalledTimes(1);
    expect(primaryButton().textContent).toBe('Create 2 looks');
  });

  it('mints a new requestId on a fresh submit after returning, rather than reusing the completed one', async () => {
    // Deterministic ids: createMockRequestId is `request-${Date.now()}`,
    // so pin the clock to advance 1ms per call instead of hoping two
    // real submits land in different milliseconds.
    let now = 1_700_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => {
      now += 1;
      return now;
    });
    try {
      render(<CreateLookRequestForm />);

      await submitAndWaitForPush();
      const firstParams = pushMock.mock.calls[0]![0].params;
      const firstRequestId = firstParams.requestId as string;
      expect(firstRequestId).toMatch(/^request-/);
      expect(firstParams.variantRequestIds).toBe(`${firstRequestId}-v2`);

      fireFocusCallback();
      expect(primaryButton().textContent).toBe('Create 2 looks');

      fireEvent.click(primaryButton());
      await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(2));
      const secondParams = pushMock.mock.calls[1]![0].params;
      const secondRequestId = secondParams.requestId as string;

      expect(secondRequestId).toMatch(/^request-/);
      expect(secondRequestId).not.toBe(firstRequestId);
      expect(secondParams.variantRequestIds).toBe(`${secondRequestId}-v2`);
      // Same brief, new request — not a resume of the completed one.
      expect(JSON.parse(secondParams.anchorItems)[0].description).toBe('navy blazer');
      expect(secondParams.tiers).toBe('smart-casual');
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('backing out of results mid-generation leaves the form idle and fires no second request on the return trip', async () => {
    let resolveWeather!: (v: unknown) => void;
    loadWeatherContextMock.mockReturnValue(new Promise((resolve) => { resolveWeather = resolve; }));

    render(<CreateLookRequestForm />);
    fireEvent.click(primaryButton());

    // Still loading the weather context before navigation: busy, and no
    // generation request exists yet to cancel from this screen.
    expect(primaryButton().textContent).toBe('Creating 2 looks');
    expect(primaryButton().disabled).toBe(true);
    expect(pushMock).not.toHaveBeenCalled();

    resolveWeather(null);
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));
    // Generation is now in flight on the results screen; the user backs out.

    fireFocusCallback();

    expect(primaryButton().textContent).toBe('Create 2 looks');
    expect(primaryButton().disabled).toBe(false);
    expect(primaryButton().dataset.loading).toBe('false');
    // The return trip itself fired no second (paid) request.
    expect(pushMock).toHaveBeenCalledTimes(1);
  });
});

// ── Package 02 / D01: generation commitment boundary (#47) ──────────────────
//
// Inline summary always; the confirmation sheet only for T1/T2/T3 (Karim's
// O-1 policy); double-submit → one logical request; a disabled action names
// what's missing; a Trips swap keeps its pre-Package-02 behaviour. All
// generation is mocked — router.push here is the request boundary (the
// results screen it would open is what starts the paid call).
describe('CreateLookRequestFormContainer — D01 commitment boundary', () => {
  function setLookForm(overrides: Record<string, unknown>) {
    lookFormMock.mockReturnValue({ ...lookFormMock(), ...overrides } as never);
  }

  it('no trigger: shows the inline summary and submits directly, with no confirmation sheet', async () => {
    render(<CreateLookRequestForm />);
    expect(screen.getByTestId('generation-footer-note').textContent).toBe('2 looks around your starting piece. Only pieces you own.');
    await submitAndWaitForPush();
    expect(screen.queryByTestId('confirm-sheet')).toBeNull();
  });

  it('T2 (closet-only off): the primary action opens the confirmation sheet and submits nothing yet', () => {
    setLookForm({ closetOnly: false });
    render(<CreateLookRequestForm />);
    expect(screen.getByTestId('generation-footer-note').textContent).toBe("2 looks around your starting piece. May include pieces you don't own.");
    fireEvent.click(primaryButton());
    expect(screen.getByTestId('confirm-sheet').dataset.triggers).toBe('closet-only-off');
    expect(pushMock).not.toHaveBeenCalled();
    expect(loadWeatherContextMock).not.toHaveBeenCalled();
  });

  it('cancelling the confirmation submits nothing', () => {
    setLookForm({ closetOnly: false });
    render(<CreateLookRequestForm />);
    fireEvent.click(primaryButton());
    fireEvent.click(screen.getByTestId('confirm-sheet-cancel'));
    expect(screen.queryByTestId('confirm-sheet')).toBeNull();
    expect(pushMock).not.toHaveBeenCalled();
    expect(loadWeatherContextMock).not.toHaveBeenCalled();
  });

  it('confirming submits exactly one request', async () => {
    setLookForm({ closetOnly: false });
    render(<CreateLookRequestForm />);
    fireEvent.click(primaryButton());
    fireEvent.click(screen.getByTestId('confirm-sheet-confirm'));
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));
    expect(pushMock.mock.calls[0]![0].params.closetOnly).not.toBe('true');
  });

  it('repeated taps while the confirmation is open never submit twice', async () => {
    setLookForm({ closetOnly: false });
    render(<CreateLookRequestForm />);
    fireEvent.click(primaryButton());
    fireEvent.click(primaryButton());
    fireEvent.click(screen.getByTestId('confirm-sheet-confirm'));
    fireEvent.click(primaryButton());
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));
    expect(loadWeatherContextMock).toHaveBeenCalledTimes(1);
  });

  it('double-submit: two taps in the same frame produce exactly one request', async () => {
    render(<CreateLookRequestForm />);
    const { onPress } = primaryProps.current!;
    act(() => {
      onPress!();
      onPress!();
    });
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));
    expect(loadWeatherContextMock).toHaveBeenCalledTimes(1);
  });

  it('a disabled action names the missing prerequisite', () => {
    startingPiecesMock.mockReturnValue({ ...startingPiecesMock(), items: [] } as never);
    render(<CreateLookRequestForm />);
    expect(primaryButton().disabled).toBe(true);
    expect(screen.getByTestId('generation-footer-note').textContent).toBe('Add a starting piece to continue.');
    expect(primaryButton().getAttribute('aria-description')).toBe('Add a starting piece to continue.');
  });

  it('Trips swap entry keeps its previous behaviour: no summary, no confirmation, direct submit', async () => {
    setLookForm({ closetOnly: false, totalLookCount: 3, lookCount: 3 });
    render(<CreateLookRequestForm lockedTier="smart-casual" swapDayTitle="Day 2" swapTripId="trip-fixture" />);
    expect(screen.queryByTestId('generation-footer-note')).toBeNull();
    fireEvent.click(primaryButton());
    expect(screen.queryByTestId('confirm-sheet')).toBeNull();
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));
    expect(pushMock.mock.calls[0]![0].params.swapDayTitle).toBe('Day 2');
  });
});

// ── Package 03 — unified creation experience (D02, D03/#52, AC8) ────────────
describe('CreateLookRequestFormContainer — Package 03', () => {
  function setLookForm(overrides: Record<string, unknown>) {
    lookFormMock.mockReturnValue({ ...lookFormMock(), ...overrides } as never);
  }
  function setStartingPieces(overrides: Record<string, unknown>) {
    startingPiecesMock.mockReturnValue({ ...startingPiecesMock(), ...overrides } as never);
  }

  it('D02: at the default of 3 looks with closet-only on, no confirmation — submits directly', async () => {
    setLookForm({ lookCount: 3, totalLookCount: 3 });
    render(<CreateLookRequestForm />);
    expect(primaryButton().textContent).toBe('Create 3 looks');
    await submitAndWaitForPush();
    expect(screen.queryByTestId('confirm-sheet')).toBeNull();
    expect(pushMock.mock.calls[0]![0].params.lookCount).toBe('3');
  });

  it('#52: ready closet — the switch carries the state; no note', () => {
    setStartingPieces({ isClosetLoaded: true });
    render(<CreateLookRequestForm />);
    expect(screen.getByTestId('sourcing-toggle').textContent).toBe('shown');
    expect(screen.getByTestId('sourcing-note').textContent).toBe('');
    expect(screen.getByTestId('help-me-choose').textContent).toBe('offered');
  });

  it('#52: closet below readiness — closet-only is effectively OFF, stated in the form, and sent that way', async () => {
    readiness.current = { ready: false, missing: ['3 more tops'] };
    setStartingPieces({ isClosetLoaded: true });
    setLookForm({ closetOnly: true, collectionId: 'w-business' });
    render(<CreateLookRequestForm />);

    expect(screen.getByTestId('sourcing-toggle').textContent).toBe('hidden');
    expect(screen.getByTestId('sourcing-note').textContent).toBe(
      "Your closet is still small, so looks may include pieces you don't own. Add 3 more tops to style from your closet only.",
    );
    // The inline summary agrees with what is stated — not the hidden toggle.
    expect(screen.getByTestId('generation-footer-note').textContent).toBe("2 looks around your starting piece. May include pieces you don't own.");
    expect(screen.getByTestId('help-me-choose').textContent).toBe('absent');

    // T2 confirmation now concerns a state the user can see.
    fireEvent.click(primaryButton());
    expect(screen.getByTestId('confirm-sheet').dataset.triggers).toBe('closet-only-off');
    fireEvent.click(screen.getByTestId('confirm-sheet-confirm'));
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));
    const params = pushMock.mock.calls[0]![0].params;
    expect(params.closetOnly).not.toBe('true');
    expect(params.collectionId).toBeUndefined();
  });

  it('Trips swap keeps its pre-Package-03 closet-only behaviour even below readiness', async () => {
    readiness.current = { ready: false, missing: ['3 more tops'] };
    setStartingPieces({ isClosetLoaded: true });
    setLookForm({ closetOnly: true });
    render(<CreateLookRequestForm swapDayTitle="Day 2" swapTripId="trip-fixture" lockedTier="casual" />);
    expect(screen.getByTestId('sourcing-note').textContent).toBe('');
    await submitAndWaitForPush();
    expect(pushMock.mock.calls[0]![0].params.closetOnly).toBe('true');
  });

  it('a wardrobe scope reaches the request while closet-only is effectively on', async () => {
    setStartingPieces({ isClosetLoaded: true });
    setLookForm({ closetOnly: true, collectionId: 'w-business' });
    render(<CreateLookRequestForm />);
    await submitAndWaitForPush();
    expect(pushMock.mock.calls[0]![0].params.collectionId).toBe('w-business');
  });

  it('AC8: opening and leaving the session without submitting starts nothing', () => {
    const { unmount } = render(<CreateLookRequestForm />);
    unmount();
    expect(pushMock).not.toHaveBeenCalled();
    expect(loadWeatherContextMock).not.toHaveBeenCalled();
  });
});

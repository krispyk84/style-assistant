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
vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => <>{props.children}</> }));
vi.mock('@/components/ui/screen-header', () => ({ ScreenHeader: () => null }));
vi.mock('@/components/closet/HelpMePickModal', () => ({ HelpMePickModal: () => null }));
vi.mock('@/components/ui/primary-button', () => ({
  PrimaryButton: (props: { label: string; disabled?: boolean; loading?: boolean; onPress?: () => void }) => (
    <button
      data-testid="primary-button"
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
  }) => (
    <div>
      <div data-testid="starting-pieces">{props.startingPieces.items.map((item) => item.description).join(', ')}</div>
      <div data-testid="selected-tiers">{props.lookForm.selectedTiers.join(', ')}</div>
      <div data-testid="look-count">{String(props.lookForm.lookCount)}</div>
    </div>
  ),
}));
vi.mock('@/components/closet/useHelpMePick', () => ({ useHelpMePick: () => ({ open: vi.fn() }) }));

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
    closetOnly: false,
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
    closetOnly: false,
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

// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import type { CreateLookInput } from '@/types/look-request';
import type { GenerateOutfitsResponse } from '@/types/api';

// ── Why this file exists (CP06, Phase 06; CP06b diff view) ──────────────────
//
// app/results/CompareScreen.tsx cannot be rendered under this runner as-is:
// it (and every UI component it imports) transitively pulls in the real
// `react-native` package, whose source uses Flow syntax vitest/rolldown
// cannot parse. This file follows the established
// MultiLookResults.characterization.test.tsx pattern instead: every DIRECT
// import that would pull in react-native (or native-module-backed storage /
// analytics) is mocked at the module boundary, wrapping components render
// their children through, and leaf UI components are vi.fn captures so
// their exact PROPS are inspectable via .mock.calls. The screen's real
// handler closures (handleSave, handleAssignToWeek, openViewer, disclosure
// toggles) are tested exactly as they exist — by invoking the captured
// props — not reimplemented. lib/closet-match, lib/outfit-utils,
// lib/look-route and lib/immersive-viewer-helpers are deliberately left
// real (pure). lib/compare-diff is real too (pure) — the diff itself is
// pinned by its own unit tests; this file pins that the screen renders it.

const paramsState = vi.hoisted(() => ({ params: { a: 'req-a', b: 'req-b', tier: 'casual' } as Record<string, string | undefined> }));
const routerPush = vi.fn();
vi.mock('expo-router', () => ({
  router: { push: routerPush },
  useLocalSearchParams: () => paramsState.params,
}));

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => props.children ?? null,
  Pressable: (props: { children?: unknown }) => props.children ?? null,
}));

const PanelMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('@/components/generated/GeneratedSketchPanel', () => ({
  GeneratedSketchPanel: (props: unknown) => PanelMock(props as Record<string, unknown>),
}));
const PiecesGridMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('@/components/outfit-anatomy/PiecesGrid', () => ({
  PiecesGrid: (props: unknown) => PiecesGridMock(props as Record<string, unknown>),
}));
const StylistsNoteMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('@/components/outfit-anatomy/StylistsNote', () => ({
  StylistsNote: (props: unknown) => StylistsNoteMock(props as Record<string, unknown>),
}));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
const ButtonMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('@/components/ui/primary-button', () => ({ PrimaryButton: (props: unknown) => ButtonMock(props as Record<string, unknown>) }));
vi.mock('@/components/ui/app-screen', () => ({ AppScreen: (props: { children?: unknown }) => props.children ?? null }));
vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => props.children ?? null }));
const ErrorStateMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('@/components/ui/error-state', () => ({ ErrorState: (props: unknown) => ErrorStateMock(props as Record<string, unknown>) }));
vi.mock('@/components/ui/loading-state', () => ({ LoadingState: () => null }));
const PressableScaleMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('@/components/ui/pressable-scale', () => ({ PressableScale: (props: unknown) => PressableScaleMock(props as Record<string, unknown>) }));
vi.mock('@/components/ui/screen-header', () => ({ ScreenHeader: () => null }));
const WeekPickerModalMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('@/components/week/week-picker-modal', () => ({ WeekPickerModal: (props: unknown) => WeekPickerModalMock(props as Record<string, unknown>) }));

vi.mock('@/contexts/theme-context', () => ({ useTheme: () => ({ theme: { colors: { mutedText: '#000', text: '#000' } } }) }));
const viewerOpen = vi.fn();
vi.mock('@/contexts/immersive-viewer-context', () => ({ useImmersiveViewer: () => ({ open: viewerOpen }) }));

const showToast = vi.fn();
vi.mock('@/components/ui/toast-provider', () => ({ useToast: () => ({ showToast }) }));

const getItems = vi.fn();
vi.mock('@/services/closet', () => ({ closetService: { getItems: (...args: unknown[]) => getItems(...args) } }));

const getOutfitResult = vi.fn();
vi.mock('@/services/outfits', () => ({
  outfitsService: { getOutfitResult: (...args: unknown[]) => getOutfitResult(...args) },
}));

const saveSavedOutfit = vi.fn();
vi.mock('@/lib/saved-outfits-storage', () => ({
  buildSavedOutfitId: (requestId: string, tier: string, gen: number) => `${requestId}:${tier}:${gen}`,
  loadSavedOutfits: vi.fn().mockResolvedValue([]),
  saveSavedOutfit: (...args: unknown[]) => saveSavedOutfit(...args),
}));

const assignOutfitToWeekDay = vi.fn();
vi.mock('@/lib/week-plan-storage', () => ({ assignOutfitToWeekDay: (...args: unknown[]) => assignOutfitToWeekDay(...args) }));

vi.mock('@/lib/analytics', () => ({ trackSaveOutfit: vi.fn(), trackAddToWeek: vi.fn() }));
vi.mock('@/lib/crashlytics', () => ({ recordError: vi.fn(), log: vi.fn() }));

const { CompareScreen } = await import('@/app/results/CompareScreen');

// ── Fixtures ─────────────────────────────────────────────────────────────────

const BASE_INPUT: CreateLookInput = {
  selectedTiers: ['casual'],
  anchorItemDescription: 'olive chore jacket',
  anchorItems: [{ id: 'anchor-primary', description: 'olive chore jacket', image: null, uploadedImage: null }],
} as unknown as CreateLookInput;

function piece(display_name: string, category: 'Shirt' | 'Trousers' | 'Sneakers', color: string): { display_name: string; metadata: { category: typeof category; color: string; formality: 'Smart Casual' } } {
  return { display_name, metadata: { category, color, formality: 'Smart Casual' } };
}

function makeResponse(requestId: string): GenerateOutfitsResponse {
  return {
    requestId,
    status: 'completed',
    generatedAt: '2026-01-01T00:00:00Z',
    input: BASE_INPUT,
    recommendations: [
      {
        tier: 'casual' as const,
        title: `Look for ${requestId}`,
        anchorItem: 'chore jacket',
        keyPieces: [piece('Crisp white shirt', 'Shirt', 'white')],
        shoes: [piece('Clean white sneakers', 'Sneakers', 'white')],
        accessories: [],
        fitNotes: [],
        whyItWorks: `It works for ${requestId}.`,
        stylingDirection: 'Keep it clean.',
        detailNotes: [],
        sketchStatus: 'ready' as const,
        sketchImageUrl: `https://example.com/${requestId}.png`,
      },
    ],
  };
}

// A second look sharing the anchor but differing on top and shoes — the
// diff's "What changes" case.
function makeResponseB(requestId: string): GenerateOutfitsResponse {
  const response = makeResponse(requestId);
  const recommendation = response.recommendations[0]!;
  recommendation.keyPieces = [piece('Navy knit polo', 'Shirt', 'navy')];
  recommendation.shoes = [piece('Tan leather loafers', 'Sneakers', 'tan')];
  return response;
}

beforeEach(() => {
  vi.clearAllMocks();
  paramsState.params = { a: 'req-a', b: 'req-b', tier: 'casual' };
  getItems.mockResolvedValue({ success: true, data: { items: [] } });
  getOutfitResult.mockImplementation(async (requestId: string) => ({
    success: true,
    data: makeResponse(requestId),
  }));
  saveSavedOutfit.mockResolvedValue(undefined);
  assignOutfitToWeekDay.mockResolvedValue(undefined);
});

afterEach(cleanup);

async function renderLoaded() {
  render(<CompareScreen />);
  await waitFor(() => expect(PanelMock).toHaveBeenCalledTimes(2));
}

function lastCall(mock: ReturnType<typeof vi.fn>) {
  const calls = mock.mock.calls as [Record<string, unknown>][];
  return calls[calls.length - 1]![0];
}

function toggleWithLabel(label: string) {
  const call = PressableScaleMock.mock.calls.find(
    (c) => (c[0] as { accessibilityLabel: string }).accessibilityLabel === label,
  );
  if (!call) throw new Error(`no disclosure toggle with label "${label}"`);
  return call[0] as { onPress: () => void; accessibilityLabel: string };
}

describe('CompareScreen — CP06b diff view', () => {
  it('default view is the diff: pair + What changes / What stays + both notes, no Anatomy until expanded', async () => {
    await renderLoaded();

    // The pair: one panel per look, each with its own sketch.
    expect(PanelMock.mock.calls.map((c) => (c[0] as { imageUrl: string }).imageUrl)).toEqual([
      'https://example.com/req-a.png',
      'https://example.com/req-b.png',
    ]);
    // Identical pieces in the fixture: nothing changes, everything stays.
    expect(document.body.textContent).toContain('What changes.');
    expect(document.body.textContent).toContain('The two looks use the same pieces.');
    expect(document.body.textContent).toContain('What stays.');
    expect(document.body.textContent).toContain('chore jacket');
    expect(document.body.textContent).toContain('Crisp white shirt');
    // Both stylists' notes render in the notes section by default.
    expect(StylistsNoteMock.mock.calls.map((c) => (c[0] as { whyItWorks: string }).whyItWorks)).toEqual([
      'It works for req-a.',
      'It works for req-b.',
    ]);
    // Full Anatomy is behind disclosure: no grid, no Save / Add to week.
    expect(PiecesGridMock).not.toHaveBeenCalled();
    expect(ButtonMock.mock.calls.some((c) => (c[0] as { label: string }).label === 'Save')).toBe(false);
    expect(ButtonMock.mock.calls.some((c) => (c[0] as { label: string }).label === 'Add to week')).toBe(false);

    // Expanding Look 1 reveals its full Anatomy — grid + actions + note.
    act(() => toggleWithLabel('Show Look 1 details').onPress());
    await waitFor(() => expect(PiecesGridMock).toHaveBeenCalledTimes(1));
    expect((PiecesGridMock.mock.calls[0]![0] as { pieces: unknown[] }).pieces).toHaveLength(3);
    expect(ButtonMock.mock.calls.filter((c) => (c[0] as { label: string }).label === 'Save')).toHaveLength(1);
    expect(ButtonMock.mock.calls.filter((c) => (c[0] as { label: string }).label === 'Add to week')).toHaveLength(1);
    // The expanded section re-states Look 1's note (its complete detail);
    // the notes section above already showed it. The last render holds
    // three notes: both looks' notes, then Look 1's again in its detail.
    expect(
      StylistsNoteMock.mock.calls
        .slice(-3)
        .map((c) => (c[0] as { whyItWorks: string }).whyItWorks),
    ).toEqual(['It works for req-a.', 'It works for req-b.', 'It works for req-a.']);
    // Collapsing flips the toggle back to Show — the latest render's
    // toggles are the last two PressableScale calls, Look 1 first.
    act(() => toggleWithLabel('Hide Look 1 details').onPress());
    await waitFor(() => {
      const latest = PressableScaleMock.mock.calls
        .slice(-2)
        .map((c) => c[0] as { accessibilityLabel: string; accessibilityState: { expanded: boolean } });
      expect(latest[0]!.accessibilityLabel).toBe('Show Look 1 details');
      expect(latest[0]!.accessibilityState.expanded).toBe(false);
    });
  });

  it('differing pieces land in What changes with both sides; the shared anchor stays', async () => {
    getOutfitResult.mockImplementation(async (requestId: string) => ({
      success: true,
      data: requestId === 'req-b' ? makeResponseB(requestId) : makeResponse(requestId),
    }));
    await renderLoaded();

    expect(document.body.textContent).toContain('What changes.');
    expect(document.body.textContent).toContain('Crisp white shirt');
    expect(document.body.textContent).toContain('Navy knit polo');
    expect(document.body.textContent).toContain('Clean white sneakers');
    expect(document.body.textContent).toContain('Tan leather loafers');
    expect(document.body.textContent).toContain('What stays.');
    expect(document.body.textContent).toContain('chore jacket');
    expect(document.body.textContent).not.toContain('The two looks use the same pieces.');
  });

  it('tapping an illustration opens the viewer with both looks and openedFromLookIds for both', async () => {
    await renderLoaded();

    const firstPanel = PanelMock.mock.calls[0]![0] as { onPressImage: () => void };
    act(() => firstPanel.onPressImage());

    expect(viewerOpen).toHaveBeenCalledTimes(1);
    const args = viewerOpen.mock.calls[0]![0] as {
      looks: { id: string }[];
      initialIndex: number;
      openedFromLookIds: string[];
    };
    expect(args.looks.map((l) => l.id)).toEqual(['req-a', 'req-b']);
    expect(args.initialIndex).toBe(0);
    expect(args.openedFromLookIds).toEqual(['req-a', 'req-b']);
  });

  it('Save on the first look saves exactly that look and then shows Saved', async () => {
    await renderLoaded();
    act(() => toggleWithLabel('Show Look 1 details').onPress());
    await waitFor(() => expect(PiecesGridMock).toHaveBeenCalledTimes(1));

    const saveButton = ButtonMock.mock.calls.find(
      (c) => (c[0] as { label: string }).label === 'Save',
    )![0] as { onPress: () => void };
    await act(async () => {
      await saveButton.onPress();
    });

    expect(saveSavedOutfit).toHaveBeenCalledTimes(1);
    const [input, recommendation, requestId, tierGeneration] = saveSavedOutfit.mock.calls[0]!;
    expect(requestId).toBe('req-a');
    expect(tierGeneration).toBe(0);
    expect((recommendation as { title: string }).title).toBe('Look for req-a');
    expect(input).toBe(BASE_INPUT);
    await waitFor(() =>
      expect(
        ButtonMock.mock.calls.some((c) => (c[0] as { label: string }).label === 'Saved'),
      ).toBe(true),
    );
  });

  it('Add to week on the second look opens the week picker and assigns that look', async () => {
    await renderLoaded();
    act(() => toggleWithLabel('Show Look 2 details').onPress());
    await waitFor(() => expect(PiecesGridMock).toHaveBeenCalledTimes(1));

    const addButtons = ButtonMock.mock.calls.filter(
      (c) => (c[0] as { label: string }).label === 'Add to week',
    );
    expect(addButtons).toHaveLength(1);
    const secondAdd = addButtons[0]![0] as { onPress: () => void };
    act(() => secondAdd.onPress());

    expect(lastCall(WeekPickerModalMock).visible).toBe(true);
    const onSelectDay = lastCall(WeekPickerModalMock).onSelectDay as (dayKey: string, dayLabel: string) => void;
    await act(async () => {
      await onSelectDay('2026-12-07', 'Monday, December 7');
    });

    expect(assignOutfitToWeekDay).toHaveBeenCalledTimes(1);
    const [dayKey, dayLabel, , , requestId] = assignOutfitToWeekDay.mock.calls[0]!;
    expect(dayKey).toBe('2026-12-07');
    expect(dayLabel).toBe('Monday, December 7');
    expect(requestId).toBe('req-b');
  });

  it('missing tier renders the not-found ErrorState instead of fetching', async () => {
    paramsState.params = { a: 'req-a', b: 'req-b' };
    render(<CompareScreen />);

    await waitFor(() => expect(ErrorStateMock).toHaveBeenCalled());
    expect(lastCall(ErrorStateMock).title).toBe('Result not found');
    expect(getOutfitResult).not.toHaveBeenCalled();
  });
});

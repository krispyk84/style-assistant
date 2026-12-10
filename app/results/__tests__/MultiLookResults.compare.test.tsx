// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import type { CreateLookInput } from '@/types/look-request';
import type { ClosetItem } from '@/types/closet';
import type { GenerateOutfitsResponse } from '@/types/api';

// ── Why this file exists (CP06, Phase 06) ────────────────────────────────────
//
// Same module-boundary mocking pattern as
// MultiLookResults.characterization.test.tsx (see that file's header for
// why the real screen cannot be rendered under this runner): leaf UI
// components are vi.fn captures so their exact PROPS are inspectable.
// AppScreen renders its `footer` through as well as its children, since
// Compare mode's bar lives there. This file pins Compare mode end to end:
// the entry button (only with > 1 look, disabled until 2 are ready),
// selection (exactly 2, in order), the footer Compare button (disabled
// until 2 are selected), and the navigation to /compare with the two
// requestIds + tier. It also pins the negative: a single look has no entry.

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => props.children ?? null,
  Pressable: (props: { children?: unknown }) => props.children ?? null,
}));

const routerPush = vi.fn();
const routerDismissTo = vi.fn();
vi.mock('expo-router', () => ({ router: { push: routerPush, dismissTo: routerDismissTo } }));

const LookResultCardMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('@/components/cards/look-result-card', () => ({ LookResultCard: (props: unknown) => LookResultCardMock(props as Record<string, unknown>) }));
vi.mock('@/components/closet/save-to-closet-modal', () => ({ SaveToClosetModal: () => null }));
vi.mock('@/components/ui/app-screen', () => ({
  AppScreen: (props: { children?: unknown; footer?: unknown }) => (
    <>
      {props.children as never}
      {props.footer as never}
    </>
  ),
}));
vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => props.children ?? null }));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/error-state', () => ({ ErrorState: () => null }));
vi.mock('@/components/ui/loading-state', () => ({ LoadingState: () => null, extendedFashionLoadingMessages: [] }));
vi.mock('@/components/ui/generation-loader', () => ({ GenerationLoader: () => null }));
const ButtonMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('@/components/ui/primary-button', () => ({ PrimaryButton: (props: unknown) => ButtonMock(props as Record<string, unknown>) }));
const PressableScaleMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('@/components/ui/pressable-scale', () => ({ PressableScale: (props: unknown) => PressableScaleMock(props as Record<string, unknown>) }));
vi.mock('@/components/ui/screen-header', () => ({ ScreenHeader: () => null }));
vi.mock('@/components/second-opinion/stylist-chooser-modal', () => ({ StylistChooserModal: () => null }));
vi.mock('@/components/week/week-picker-modal', () => ({ WeekPickerModal: () => null }));
vi.mock('@/contexts/theme-context', () => ({ useTheme: () => ({ theme: { colors: { mutedText: '#000', text: '#000' } } }) }));
vi.mock('@/contexts/immersive-viewer-context', () => ({ useImmersiveViewer: () => ({ open: vi.fn() }) }));
vi.mock('@/hooks/use-trendiness', () => ({ useTrendiness: () => 50 }));
// C04: the results label resolves wardrobe names through the hook; stub
// it at the boundary — the DB-backed hook cannot load in this test env.
vi.mock('@/hooks/use-wardrobes', () => ({ useWardrobes: () => ({ wardrobes: [], getName: () => null }) }));
const showToast = vi.fn();
vi.mock('@/components/ui/toast-provider', () => ({ useToast: () => ({ showToast }) }));

const getItems = vi.fn();
vi.mock('@/services/closet', () => ({ closetService: { getItems: (...args: unknown[]) => getItems(...args) } }));
const generateOutfits = vi.fn();
const getOutfitResult = vi.fn();
vi.mock('@/services/outfits', () => ({
  outfitsService: {
    generateOutfits: (...args: unknown[]) => generateOutfits(...args),
    getOutfitResult: (...args: unknown[]) => getOutfitResult(...args),
  },
}));
const saveSavedOutfit = vi.fn();
vi.mock('@/lib/saved-outfits-storage', () => ({
  buildSavedOutfitId: (requestId: string, tier: string, gen: number) => `${requestId}:${tier}:${gen}`,
  loadSavedOutfits: vi.fn().mockResolvedValue([]),
  saveSavedOutfit: (...args: unknown[]) => saveSavedOutfit(...args),
}));
vi.mock('@/lib/week-plan-storage', () => ({ assignOutfitToWeekDay: vi.fn() }));
vi.mock('@/lib/recommendation-feedback-storage', () => ({
  loadRecommendationFeedback: vi.fn().mockResolvedValue([]),
  saveRecommendationFeedback: vi.fn(),
}));
vi.mock('@/lib/analytics', () => ({ trackSaveOutfit: vi.fn(), trackAddToWeek: vi.fn() }));
vi.mock('@/lib/crashlytics', () => ({ recordError: vi.fn(), log: vi.fn() }));

const { MultiLookResults } = await import('@/app/results/MultiLookResults');

// ── Fixtures ─────────────────────────────────────────────────────────────────

function piece(display_name: string, category: 'Shirt' | 'Trousers' | 'Sneakers', color: string): { display_name: string; metadata: { category: typeof category; color: string; formality: 'Smart Casual' } } {
  return { display_name, metadata: { category, color, formality: 'Smart Casual' } };
}

function makeResponse(requestId: string, sketchStatus: 'ready' | 'pending' | 'failed' = 'ready'): GenerateOutfitsResponse {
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
        whyItWorks: 'It works.',
        stylingDirection: 'Keep it clean.',
        detailNotes: [],
        sketchStatus,
        sketchImageUrl: sketchStatus === 'ready' ? `https://example.com/${requestId}.png` : undefined,
        sketchErrorMessage: sketchStatus === 'failed' ? 'The sketch could not be generated.' : undefined,
      },
    ],
  };
}

const BASE_INPUT: CreateLookInput = {
  selectedTiers: ['casual'],
  anchorItemDescription: 'olive chore jacket',
  anchorItems: [{ id: 'anchor-primary', description: 'olive chore jacket', image: null, uploadedImage: null }],
} as unknown as CreateLookInput;

function renderScreen(variantRequestIds: string[] = []) {
  return render(
    <MultiLookResults
      primaryRequestId="req-primary"
      variantRequestIds={variantRequestIds}
      parsedInput={BASE_INPUT}
      addAnchorToCloset={false}
    />,
  );
}

function lastButtonWithLabel(label: string) {
  const calls = ButtonMock.mock.calls as [Record<string, unknown>][];
  for (let i = calls.length - 1; i >= 0; i -= 1) {
    if (calls[i]![0].label === label) return calls[i]![0] as { onPress: () => void; disabled?: boolean };
  }
  throw new Error(`no PrimaryButton with label "${label}"`);
}

/** The selection rows from the latest render — PressableScale is only ever
    rendered by Compare mode's selection rows in this screen, two per pass. */
function currentSelectionRows() {
  const calls = PressableScaleMock.mock.calls as [Record<string, unknown>][];
  return calls.slice(-2).map((c) => c[0]) as { onPress: () => void; accessibilityLabel: string }[];
}

beforeEach(() => {
  vi.clearAllMocks();
  getItems.mockResolvedValue({ success: true, data: { items: [] as ClosetItem[] } });
  generateOutfits.mockImplementation(async (req: { requestId: string }) => ({
    success: true,
    data: makeResponse(req.requestId),
  }));
  getOutfitResult.mockResolvedValue({ success: false, data: null });
  saveSavedOutfit.mockResolvedValue(undefined);
});

afterEach(cleanup);

describe('MultiLookResults — CP06 Compare mode', () => {
  it('entering Compare mode, selecting 2 looks, and comparing navigates to /compare with both ids + tier', async () => {
    renderScreen(['req-b']);

    // Entry appears once both looks are ready, enabled.
    await waitFor(() => expect(lastButtonWithLabel('Compare looks').disabled).toBe(false));

    act(() => lastButtonWithLabel('Compare looks').onPress());

    // Two selection rows, one per ready slot.
    await waitFor(() => expect(currentSelectionRows()).toHaveLength(2));
    expect(currentSelectionRows().map((r) => r.accessibilityLabel)).toEqual([
      'Select this look to compare',
      'Select this look to compare',
    ]);

    // Footer Compare is disabled until exactly 2 are selected.
    expect(lastButtonWithLabel('Compare').disabled).toBe(true);

    act(() => currentSelectionRows()[0]!.onPress());
    await waitFor(() =>
      expect(currentSelectionRows()[0]!.accessibilityLabel).toBe('Look selected for comparison, position 1'),
    );
    expect(lastButtonWithLabel('Compare').disabled).toBe(true);

    act(() => currentSelectionRows()[1]!.onPress());
    await waitFor(() =>
      expect(currentSelectionRows()[1]!.accessibilityLabel).toBe('Look selected for comparison, position 2'),
    );
    expect(lastButtonWithLabel('Compare').disabled).toBe(false);

    act(() => lastButtonWithLabel('Compare').onPress());

    expect(routerPush).toHaveBeenCalledTimes(1);
    expect(routerPush).toHaveBeenCalledWith({
      pathname: '/compare',
      params: { a: 'req-primary', b: 'req-b', tier: 'casual' },
    });
  });

  it('a single look has no Compare entry', async () => {
    renderScreen();
    await waitFor(() => expect(LookResultCardMock).toHaveBeenCalled());

    expect(ButtonMock.mock.calls.some((c) => (c[0] as { label: string }).label === 'Compare looks')).toBe(false);
  });

  it('Cancel exits Compare mode and restores the entry button', async () => {
    renderScreen(['req-b']);
    await waitFor(() => expect(lastButtonWithLabel('Compare looks').disabled).toBe(false));
    act(() => lastButtonWithLabel('Compare looks').onPress());
    await waitFor(() => expect(currentSelectionRows()).toHaveLength(2));

    const entryCallsBefore = ButtonMock.mock.calls.filter(
      (c) => (c[0] as { label: string }).label === 'Compare looks',
    ).length;
    act(() => lastButtonWithLabel('Cancel').onPress());

    // The entry button renders again only once compare mode is off.
    await waitFor(() =>
      expect(
        ButtonMock.mock.calls.filter((c) => (c[0] as { label: string }).label === 'Compare looks').length,
      ).toBeGreaterThan(entryCallsBefore),
    );
    expect(routerPush).not.toHaveBeenCalled();
  });

  // ── CP06b unavailable-state refinements ──────────────────────────────────

  it('comparison is available as soon as 2 looks are ready while a third is still rendering its sketch', async () => {
    generateOutfits.mockImplementation(async (req: { requestId: string }) => ({
      success: true,
      data: makeResponse(req.requestId, req.requestId === 'req-c' ? 'pending' : 'ready'),
    }));
    renderScreen(['req-b', 'req-c']);

    // Entry enables with 2 ready — it does not wait for req-c.
    await waitFor(() => expect(lastButtonWithLabel('Compare looks').disabled).toBe(false));
    act(() => lastButtonWithLabel('Compare looks').onPress());

    // Two selection rows (the ready slots); the pending slot says so
    // instead of silently having no row.
    await waitFor(() => expect(currentSelectionRows()).toHaveLength(2));
    expect(document.body.textContent).toContain("Still generating — can't compare yet.");
  });

  it('a failed slot has no selection row in Compare mode and its Try again stays', async () => {
    generateOutfits.mockImplementation(async (req: { requestId: string }) => {
      if (req.requestId === 'req-c') {
        return {
          success: false,
          data: null,
          error: { code: 'OPENAI_TIMEOUT', message: 'The AI provider timed out.' },
        };
      }
      return { success: true, data: makeResponse(req.requestId) };
    });
    renderScreen(['req-b', 'req-c']);

    await waitFor(() => expect(lastButtonWithLabel('Compare looks').disabled).toBe(false));
    act(() => lastButtonWithLabel('Compare looks').onPress());

    // Only the two ready slots get selection rows; the failed slot's
    // Try again is still there — its own retry owns the row.
    await waitFor(() => expect(currentSelectionRows()).toHaveLength(2));
    expect(ButtonMock.mock.calls.some((c) => (c[0] as { label: string }).label === 'Try again')).toBe(true);
  });

  it('a slot whose sketch failed has no selection row and no "still generating" copy', async () => {
    generateOutfits.mockImplementation(async (req: { requestId: string }) => ({
      success: true,
      data: makeResponse(req.requestId, req.requestId === 'req-c' ? 'failed' : 'ready'),
    }));
    renderScreen(['req-b', 'req-c']);

    await waitFor(() => expect(lastButtonWithLabel('Compare looks').disabled).toBe(false));
    act(() => lastButtonWithLabel('Compare looks').onPress());

    await waitFor(() => expect(currentSelectionRows()).toHaveLength(2));
    // A failed sketch is not still generating — the card's own
    // "Retry sketch" owns that slot (GeneratedSketchPanel renders it
    // whenever its status is failed, independent of Compare mode).
    expect(document.body.textContent).not.toContain("Still generating — can't compare yet.");
  });
});

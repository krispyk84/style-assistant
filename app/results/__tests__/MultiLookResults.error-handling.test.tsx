// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreateLookInput } from '@/types/look-request';
import type { ClosetItem } from '@/types/closet';
import type { GenerateOutfitsResponse } from '@/types/api';

// WP5: MultiLookResults — a failed slot shows the classified message with a
// per-slot Try again (one paid call for exactly that look); an all-failed
// run shows the canonical ErrorState with a retry of just the failed
// slots. The existing characterization test (MultiLookResults
// .characterization.test.tsx) mocks PrimaryButton/ErrorState to null, so
// this file needs its own capturing mocks — same module-boundary mock
// block otherwise.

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
vi.mock('@/components/ui/app-screen', () => ({ AppScreen: (props: { children?: unknown }) => props.children ?? null }));
vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => props.children ?? null }));
// CP06: MultiLookResults now imports AppIcon for Compare mode's selection
// rows; the real module pulls in react-native-svg source this runner cannot
// parse, so it is mocked at the boundary like every other leaf UI import.
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/loading-state', () => ({ LoadingState: () => null, extendedFashionLoadingMessages: [] }));
vi.mock('@/components/ui/generation-loader', () => ({ GenerationLoader: () => null }));
vi.mock('@/components/ui/screen-header', () => ({ ScreenHeader: () => null }));
vi.mock('@/components/second-opinion/stylist-chooser-modal', () => ({ StylistChooserModal: () => null }));

const PrimaryButtonMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('@/components/ui/primary-button', () => ({ PrimaryButton: (props: unknown) => PrimaryButtonMock(props as Record<string, unknown>) }));
const ErrorStateMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('@/components/ui/error-state', () => ({ ErrorState: (props: unknown) => ErrorStateMock(props as Record<string, unknown>) }));

const WeekPickerModalMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('@/components/week/week-picker-modal', () => ({ WeekPickerModal: (props: unknown) => WeekPickerModalMock(props as Record<string, unknown>) }));

vi.mock('@/contexts/theme-context', () => ({ useTheme: () => ({ theme: { colors: { mutedText: '#000' } } }) }));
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

vi.mock('@/lib/saved-outfits-storage', () => ({
  buildSavedOutfitId: (requestId: string, tier: string, gen: number) => `${requestId}:${tier}:${gen}`,
  loadSavedOutfits: vi.fn().mockResolvedValue([]),
  saveSavedOutfit: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/week-plan-storage', () => ({ assignOutfitToWeekDay: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/lib/recommendation-feedback-storage', () => ({
  loadRecommendationFeedback: vi.fn().mockResolvedValue([]),
  saveRecommendationFeedback: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/analytics', () => ({ trackSaveOutfit: vi.fn(), trackAddToWeek: vi.fn() }));
vi.mock('@/lib/crashlytics', () => ({ recordError: vi.fn(), log: vi.fn() }));

const { MultiLookResults } = await import('@/app/results/MultiLookResults');

// ── Fixtures (same shapes as the characterization test) ─────────────────────

function piece(display_name: string, category: 'Shirt' | 'Trousers' | 'Sneakers', color: string): { display_name: string; metadata: { category: typeof category; color: string; formality: 'Smart Casual' } } {
  return { display_name, metadata: { category, color, formality: 'Smart Casual' } };
}

function makeRecommendation(requestId: string) {
  return {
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
    sketchStatus: 'ready' as const,
    sketchImageUrl: null,
  };
}

function makeResponse(requestId: string): GenerateOutfitsResponse {
  return {
    requestId,
    status: 'completed',
    generatedAt: '2026-01-01T00:00:00Z',
    input: BASE_INPUT,
    recommendations: [makeRecommendation(requestId)],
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

function cardPropsFor(requestId: string): Record<string, unknown> {
  const calls = LookResultCardMock.mock.calls as [Record<string, unknown>][];
  for (let i = calls.length - 1; i >= 0; i -= 1) {
    const props = calls[i]![0];
    if ((props as { recommendation?: { title?: string } }).recommendation?.title === `Look for ${requestId}`) {
      return props;
    }
  }
  throw new Error(`no LookResultCard render captured for ${requestId}`);
}

function tryAgainButton(): { onPress: () => void } {
  const calls = PrimaryButtonMock.mock.calls as [Record<string, unknown>][];
  const call = calls.find(([props]) => props.label === 'Try again');
  if (!call) throw new Error('no Try again button rendered');
  return call[0] as unknown as { onPress: () => void };
}

beforeEach(() => {
  vi.clearAllMocks();
  getItems.mockResolvedValue({ success: true, data: { items: [] as ClosetItem[] } });
  generateOutfits.mockImplementation(async (req: { requestId: string }) => ({
    success: true,
    data: makeResponse(req.requestId),
  }));
  getOutfitResult.mockResolvedValue({ success: false, data: null });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('MultiLookResults (WP5)', () => {
  it('a failed slot shows the classified message with a per-slot Try again that re-runs exactly that look', async () => {
    generateOutfits
      .mockResolvedValueOnce({
        success: false,
        data: null,
        error: { code: 'OPENAI_TIMEOUT', message: 'The AI provider timed out.' },
      })
      .mockImplementation(async (req: { requestId: string }) => ({
        success: true,
        data: makeResponse(req.requestId),
      }));
    renderScreen(['req-variant']);

    // The failed slot shows the classified copy — never the raw message —
    // while the succeeded slot still renders its look. (The mocked View
    // flattens all text into one div, so match on the body's textContent
    // rather than a per-element getByText.)
    await waitFor(() => {
      expect(document.body.textContent).toContain('The request took too long. Try again.');
    });
    expect(document.body.textContent).not.toContain('The AI provider timed out.');
    await waitFor(() => expect(cardPropsFor('req-variant').recommendation).toBeTruthy());
    expect(generateOutfits).toHaveBeenCalledTimes(2);

    // The targeted retry re-runs only the failed slot, carrying the
    // succeeded look's summary so the retry stays distinct from it.
    await act(async () => {
      tryAgainButton().onPress();
    });
    await waitFor(() => expect(cardPropsFor('req-primary').recommendation).toBeTruthy());
    expect(generateOutfits).toHaveBeenCalledTimes(3);
    const retryCall = generateOutfits.mock.calls[2]![0] as {
      requestId: string;
      variantContext?: { previousVariations?: { title?: string }[] };
    };
    expect(retryCall.requestId).toBe('req-primary');
    expect(retryCall.variantContext?.previousVariations).toHaveLength(1);
    expect(retryCall.variantContext?.previousVariations?.[0]?.title).toBe('Look for req-variant');
  });

  it('an all-failed run shows the canonical ErrorState and retries just the failed slots', async () => {
    generateOutfits
      .mockResolvedValueOnce({
        success: false,
        data: null,
        error: { code: 'OPENAI_UNAVAILABLE', message: 'The AI provider is currently unavailable.' },
      })
      .mockResolvedValueOnce({
        success: false,
        data: null,
        error: { code: 'OPENAI_UNAVAILABLE', message: 'The AI provider is currently unavailable.' },
      })
      .mockImplementation(async (req: { requestId: string }) => ({
        success: true,
        data: makeResponse(req.requestId),
      }));
    renderScreen(['req-variant']);

    await waitFor(() => expect(ErrorStateMock).toHaveBeenCalled());
    const errorProps = ErrorStateMock.mock.calls.at(-1)![0] as Record<string, unknown>;
    expect(errorProps.title).toBe("Couldn't reach the AI provider");
    expect(errorProps.message).toBe(
      'Check your connection — or your OpenAI API key in Settings — and try again.',
    );
    expect(errorProps.actionLabel).toBe('Go to history');
    expect(generateOutfits).toHaveBeenCalledTimes(2);

    await act(async () => {
      (errorProps.onRetry as () => void)();
    });
    await waitFor(() => expect(cardPropsFor('req-primary').recommendation).toBeTruthy());
    await waitFor(() => expect(cardPropsFor('req-variant').recommendation).toBeTruthy());
    // Exactly one retry per failed slot — no duplicates.
    expect(generateOutfits).toHaveBeenCalledTimes(4);
  });
});

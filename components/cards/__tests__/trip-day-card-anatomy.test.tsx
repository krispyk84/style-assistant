// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { cleanup, render } from '@testing-library/react';

import type { TripOutfitDay } from '@/services/trip-outfits/trip-outfit-types';

// ── Why this file exists ─────────────────────────────────────────────────────
//
/// CP02 (Phase 06): a trip day's rationale used to render as a plain muted
// paragraph in the day header, above the pieces. The Anatomy hierarchy is
// illustration → title → pieces → stylist's note → actions, so the rationale
// now renders through the shared `StylistsNote` after the pieces grid. This
// file pins that: the note's heading + first-sentence excerpt render, the
// full rationale is no longer one contiguous paragraph, and the pieces grid
// still renders beneath the title. `PiecesGrid` is stubbed (its own tests
// cover it); `StylistsNote` is real, so the heading/excerpt assertions prove
// the shared component is what renders. `react-native` is a recording
// stand-in in the established style of week-day-card-structure.test.tsx.

vi.mock('react-native', () => {
  function flattenStyle(style: unknown): Record<string, unknown> {
    if (!style) return {};
    if (Array.isArray(style)) return Object.assign({}, ...style.map(flattenStyle));
    if (typeof style === 'object') return style as Record<string, unknown>;
    return {};
  }
  class Value {
    interpolate() {
      return 'interpolated';
    }
    setValue() {
      // No-op: the test never runs an animation.
    }
  }
  const host = (testId: string) => (props: { children?: unknown; style?: unknown }) => (
    <div data-testid={testId} data-style={JSON.stringify(flattenStyle(props.style))}>
      {props.children as never}
    </div>
  );
  return {
    AccessibilityInfo: {
      isReduceMotionEnabled: () => Promise.resolve(false),
      addEventListener: () => ({ remove: () => undefined }),
    },
    Animated: {
      Value,
      View: host('animated-view'),
      timing: () => ({ start: (cb?: (r: { finished: boolean }) => void) => cb?.({ finished: true }) }),
    },
    LayoutAnimation: {},
    Platform: { OS: 'ios' },
    UIManager: { setLayoutAnimationEnabledExperimental: () => undefined },
    View: host('rn-view'),
    Pressable: (props: { children?: unknown; style?: unknown }) => (
      <div role="button" data-testid="rn-pressable" data-style={JSON.stringify(flattenStyle(props.style))}>
        {props.children as never}
      </div>
    ),
  };
});

vi.mock('expo-router', () => ({ router: { push: vi.fn() } }));
vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => <>{props.children}</> }));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: () => void }) => (
    <div role="button" onClick={() => props.onPress?.()}>
      {props.children as never}
    </div>
  ),
}));
vi.mock('@/components/ui/primary-button', () => ({ PrimaryButton: () => null }));
vi.mock('@/components/generated/GeneratedSketchPanel', () => ({
  GeneratedSketchPanel: () => <div data-testid="sketch-panel" />,
}));
vi.mock('@/components/closet/closet-item-sheet', () => ({ ClosetItemSheet: () => null }));
vi.mock('@/components/cards/FragranceRecommendationCard', () => ({ FragranceRecommendationCard: () => null }));
vi.mock('@/components/cards/OutfitActionsAccordion', () => ({
  OutfitActionsAccordion: (props: { children?: unknown }) => <>{props.children}</>,
}));
vi.mock('@/components/cards/SwapOutfitChooserSheet', () => ({ SwapOutfitChooserSheet: () => null }));
vi.mock('@/components/cards/OutfitItemThumbnailRow', () => ({ OutfitItemThumbnailRow: () => null }));
vi.mock('@/components/outfit-anatomy/PiecesGrid', () => ({
  PiecesGrid: (props: { pieces: unknown[] }) => (
    <div data-testid="pieces-grid" data-pieces={props.pieces.length} />
  ),
}));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#1C1C1E',
        background: '#FFFFFF',
        border: '#E5E5EA',
        brandAccent: '#C83B32',
        card: '#FFFFFF',
        danger: '#FF3B30',
        inverseText: '#FFFFFF',
        mutedText: '#6E6E73',
        subtleSurface: '#F7F7F7',
        subtleText: '#8E8E93',
        surface: '#FFFFFF',
        text: '#1C1C1E',
      },
      fonts: { sans: 'Switzer-Regular', sansMedium: 'Switzer-Medium', serif: 'Switzer-Regular' },
    },
  }),
}));
vi.mock('@/contexts/immersive-viewer-context', () => ({ useImmersiveViewer: () => ({ open: vi.fn() }) }));
vi.mock('@/lib/outfit-chat-flow', () => ({ outfitChatFlow: { setPendingContext: vi.fn() } }));

const { TripDayCard } = await import('@/components/cards/trip-day-card');

afterEach(cleanup);

// The AppText mock is a fragment, so sibling texts (heading + excerpt) land
// as direct text children of one div and Testing Library's exact getByText
// cannot match either alone — match on the node's direct text instead.
const containsText = (text: string) => (content: string) => content.includes(text);

const day: TripOutfitDay = {
  id: 'day-1',
  tripId: 'trip-1',
  dayIndex: 0,
  date: '2026-12-10',
  title: 'Gallery afternoon, styled.',
  dayType: 'sightseeing',
  rationale: 'The linen shirt keeps you cool. The tailored trousers dress it up just enough.',
  pieces: ['Linen shirt', 'Tailored trousers'],
  shoes: 'White sneakers',
  bag: null,
  accessories: [],
  contextTags: [],
  sketchStatus: 'ready',
  sketchUrl: 'https://example.com/day.png',
  feedback: null,
};

describe('TripDayCard — CP02 stylist note', () => {
  it('renders the rationale through StylistsNote after the pieces, not as a header paragraph', () => {
    const { getByTestId, getByText, queryByText } = render(
      <TripDayCard
        day={day}
        isRegenerating={false}
        onGenerateSketch={() => undefined}
        onLove={() => undefined}
        onHate={() => undefined}
      />,
    );

    // Pieces still render beneath the title.
    expect(getByTestId('pieces-grid').getAttribute('data-pieces')).toBe('3');
    // The shared note renders: heading + first-sentence excerpt + toggle.
    expect(getByText(containsText("The stylist's note."))).toBeTruthy();
    expect(getByText(containsText('The linen shirt keeps you cool.'))).toBeTruthy();
    expect(getByText('Read more')).toBeTruthy();
    // The old rendering put the whole rationale in one contiguous paragraph.
    expect(
      queryByText('The linen shirt keeps you cool. The tailored trousers dress it up just enough.'),
    ).toBeNull();
  });

  it('renders nothing for the note when the day carries no rationale', () => {
    const { queryByText } = render(
      <TripDayCard
        day={{ ...day, rationale: '' }}
        isRegenerating={false}
        onGenerateSketch={() => undefined}
        onLove={() => undefined}
        onHate={() => undefined}
      />,
    );
    expect(queryByText(containsText("The stylist's note."))).toBeNull();
  });
});

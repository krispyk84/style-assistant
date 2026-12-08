// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { cleanup, render, fireEvent } from '@testing-library/react';

import type { OutfitChatContext } from '@/lib/outfit-chat-flow';

// ── Why this file exists ─────────────────────────────────────────────────────
//
/// CP01 (Phase 06): OutfitChatScreen used to render its own bespoke lightbox
// (a core RN `Modal` with a black scrim) for the outfit sketch. The
// canonical Immersive Outfit Viewer is now the only fullscreen viewer: the
// sketch renders through `RemoteImagePanel` and its tap opens
// `useImmersiveViewer()`. This file pins that wiring —
//   1. tapping the image calls `viewer.open` with the sketch URL, the
//      outfit title, and the why-it-works note;
//   2. the look carries NO details signal (no `openedFromLookIds`, no
//      `detailHref`): a chat-context outfit has no canonical Outfit Details
//      route — the context carries no request or trip identity — so the
//      viewer's "Outfit details" action dismisses back to the chat, the
//      documented safe degradation, never a dead button;
//   3. no image panel renders when the outfit has no sketch.
// `react-native` is a recording stand-in in the established style of
// week-day-card-structure.test.tsx; `Modal` is deliberately NOT provided by
// the mock, so rendering any bespoke lightbox would throw here.

const { openMock } = vi.hoisted(() => ({ openMock: vi.fn() }));
const chatState = vi.hoisted(() => ({
  context: null as OutfitChatContext | null,
}));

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
    KeyboardAvoidingView: host('keyboard-avoiding-view'),
    Platform: { OS: 'ios' },
    ScrollView: host('scroll-view'),
    TextInput: host('text-input'),
    View: host('rn-view'),
    Pressable: (props: { children?: unknown; style?: unknown }) => (
      <div role="button" data-testid="rn-pressable" data-style={JSON.stringify(flattenStyle(props.style))}>
        {props.children as never}
      </div>
    ),
  };
});

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: { children?: unknown }) => <>{props.children}</>,
}));

vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown }) => <>{props.children}</>,
  textRoleStyle: () => ({}),
}));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/screen-header', () => ({ ScreenHeader: () => null }));
vi.mock('@/components/ui/vesture-orbit', () => ({ VestureOrbit: () => null }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: () => void }) => (
    <button type="button" onClick={() => props.onPress?.()}>
      {props.children as never}
    </button>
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
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: {
      colors: {
        background: '#FFFFFF',
        border: '#E5E5EA',
        card: '#FFFFFF',
        danger: '#FF3B30',
        inverseText: '#FFFFFF',
        mutedText: '#6E6E73',
        subtleSurface: '#F7F7F7',
        subtleText: '#8E8E93',
        surface: '#FFFFFF',
        text: '#1C1C1E',
      },
    },
  }),
}));
vi.mock('@/contexts/immersive-viewer-context', () => ({
  useImmersiveViewer: () => ({ open: openMock }),
}));
vi.mock('@/app/useOutfitChat', () => ({
  useOutfitChat: () => ({
    context: chatState.context,
    messages: [],
    isSending: false,
    errorMessage: null,
    sendQuestion: vi.fn(),
  }),
}));

const { OutfitChatScreen } = await import('@/app/OutfitChatScreen');

afterEach(() => {
  cleanup();
  openMock.mockClear();
  chatState.context = null;
});

describe('OutfitChatScreen — CP01 canonical viewer', () => {
  it('opens the Immersive Outfit Viewer with the sketch when the image is tapped', () => {
    chatState.context = {
      outfitTitle: 'Stone bomber, styled.',
      whyItWorks: 'The bomber carries the look.',
      sketchImageUrl: 'https://example.com/sketch.png',
    } as OutfitChatContext;

    const { getByTestId } = render(<OutfitChatScreen />);
    const panel = getByTestId('remote-image-panel');
    expect(panel.getAttribute('data-uri')).toBe('https://example.com/sketch.png');

    fireEvent.click(panel);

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
          },
        },
      ],
    });
  });

  it('renders no image panel when the outfit has no sketch', () => {
    chatState.context = {
      outfitTitle: 'Stone bomber, styled.',
      whyItWorks: 'The bomber carries the look.',
      sketchImageUrl: null,
    } as OutfitChatContext;

    const { queryByTestId } = render(<OutfitChatScreen />);
    expect(queryByTestId('remote-image-panel')).toBeNull();
    expect(openMock).not.toHaveBeenCalled();
  });
});

// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SARTORIAL_WIT } from '@/lib/sartorial-wit';

// P1 decoupling (Corrective Pass Phase 2, item 2.3b) — GeneratedSketchPanel.
//
// The panel's pending composition is the in-canvas placeholder a card
// shows while its illustration is still Queued/Generating, and its
// large-mode failed state is where a failed illustration offers its
// per-illustration "Retry sketch". These tests pin both, plus the
// ready path, without mounting the real image/theme stacks.
//
// Note: the mocked View/AppText return children unwrapped, so text
// lands as bare text nodes — assertions read document.body.textContent
// instead of getByText (which only matches text inside an element).

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => props.children ?? null,
}));

const ImageMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('expo-image', () => ({ Image: (props: unknown) => ImageMock(props as Record<string, unknown>) }));

vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => props.children ?? null }));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
const PressableScaleMock = vi.fn((props: { children?: unknown }) => props.children ?? null);
vi.mock('@/components/ui/pressable-scale', () => ({ PressableScale: (props: unknown) => PressableScaleMock(props as { children?: unknown }) }));
const RemoteImagePanelMock = vi.fn((_props: Record<string, unknown>) => null);
vi.mock('@/components/ui/remote-image-panel', () => ({
  RemoteImagePanel: (props: unknown) => RemoteImagePanelMock(props as Record<string, unknown>),
  SKETCH_ASPECT_RATIO: 1,
}));
vi.mock('@/components/ui/vesture-orbit', () => ({ VestureOrbit: () => null }));
vi.mock('@/lib/api/authenticated-image-source', () => ({
  buildAuthenticatedImageSource: (url: string) => ({ uri: url }),
}));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: { colors: { card: '#fff', border: '#ddd', text: '#111', inverseText: '#fff', subtleSurface: '#f5f5f5', subtleText: '#888' } },
  }),
}));
vi.mock('@/constants/theme', () => ({
  motion: { duration: { crossfade: 220 } },
  radius: { lg: 16, sm: 6 },
  spacing: { xs: 4, sm: 8, md: 16, lg: 24 },
}));

const { GeneratedSketchPanel } = await import('../GeneratedSketchPanel');

function bodyText() {
  return document.body.textContent ?? '';
}

function pressRetryButton() {
  const call = PressableScaleMock.mock.calls.find((c) => (c[0] as { accessibilityRole?: string }).accessibilityRole === 'button');
  if (!call) throw new Error('no retry button rendered');
  (call[0] as { onPress: () => void }).onPress();
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe('GeneratedSketchPanel — decoupling: pending and failed states', () => {
  it('large-mode pending renders the P1 copy when the caller passes it', () => {
    render(
      <GeneratedSketchPanel
        status="pending"
        pendingTitle="Illustrating your look."
        pendingMessage="This illustration will appear automatically when it is ready."
      />,
    );
    expect(bodyText()).toContain('Illustrating your look.');
    expect(bodyText()).toContain('This illustration will appear automatically when it is ready.');
    expect(bodyText()).not.toContain('Retry sketch');
  });

  it('large-mode pending falls back to the default copy', () => {
    render(<GeneratedSketchPanel status="pending" />);
    expect(bodyText()).toContain('Visualizing your outfit.');
    expect(bodyText()).toContain('This illustration will appear automatically when it is ready.');
  });

  it('large-mode failed with onAction renders "Retry sketch" and pressing it calls onAction once', () => {
    const onAction = vi.fn();
    render(<GeneratedSketchPanel status="failed" onAction={onAction} />);
    expect(bodyText()).toContain('Sketch unavailable');
    expect(bodyText()).toContain('Retry sketch');
    pressRetryButton();
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('large-mode failed without onAction shows no retry button', () => {
    render(<GeneratedSketchPanel status="failed" />);
    expect(bodyText()).toContain('Sketch unavailable');
    expect(bodyText()).not.toContain('Retry sketch');
    expect(PressableScaleMock).not.toHaveBeenCalled();
  });

  it('large-mode failed renders the failure detail when one is supplied', () => {
    render(
      <GeneratedSketchPanel
        status="failed"
        failedDetail="Illustration interrupted. Retry to generate it."
        onAction={vi.fn()}
      />,
    );
    expect(bodyText()).toContain('Illustration interrupted. Retry to generate it.');
    expect(bodyText()).toContain('Retry sketch');
  });

  it('large-mode ready renders the illustration through RemoteImagePanel', () => {
    render(<GeneratedSketchPanel status="ready" imageUrl="https://example.test/look.png" />);
    expect(RemoteImagePanelMock).toHaveBeenCalledTimes(1);
    expect(RemoteImagePanelMock.mock.calls[0]![0]).toMatchObject({ uri: 'https://example.test/look.png' });
    expect(bodyText()).not.toContain('Visualizing your outfit.');
  });

  it('compact-mode pending shows the orbit only — no pending copy', () => {
    render(<GeneratedSketchPanel mode="compact" status="pending" pendingTitle="Illustrating your look." />);
    expect(bodyText()).not.toContain('Illustrating your look.');
    expect(bodyText()).not.toContain('Visualizing your outfit.');
    expect(bodyText()).not.toContain('Retry sketch');
  });

  it('compact-mode failed with onAction renders "Retry sketch" and pressing it calls onAction once', () => {
    const onAction = vi.fn();
    render(<GeneratedSketchPanel mode="compact" status="failed" onAction={onAction} />);
    expect(bodyText()).toContain('Sketch failed. Try again.');
    expect(bodyText()).toContain('Retry sketch');
    pressRetryButton();
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('compact-mode ready renders the image with the authenticated source', () => {
    render(<GeneratedSketchPanel mode="compact" status="ready" imageUrl="https://example.test/look.png" />);
    expect(ImageMock).toHaveBeenCalledTimes(1);
    expect(ImageMock.mock.calls[0]![0]).toMatchObject({ source: { uri: 'https://example.test/look.png' }, contentFit: 'contain' });
  });
});

describe('GeneratedSketchPanel — no decorative quotation in per-slot pending state', () => {
  // Per-slot/per-look pending panels (e.g. a multi-look results carousel)
  // can mount several of these at once; each independently drawing a
  // quote from the shared library reads to a user swiping between cards
  // as "rotating" even though no single card's own quote ever changes —
  // removed outright rather than kept as a once-per-mount pick. Sartorial
  // Wit's one rotating instance lives only in the full-screen
  // GenerationLoader (components/ui/generation-loader.tsx).

  it('large-mode pending shows no quotation', () => {
    render(<GeneratedSketchPanel status="pending" />);
    const text = bodyText();
    expect(SARTORIAL_WIT.some((entry) => text.includes(entry.text))).toBe(false);
  });

  it('compact-mode pending shows no quotation', () => {
    render(<GeneratedSketchPanel mode="compact" status="pending" />);
    const text = bodyText();
    expect(SARTORIAL_WIT.some((entry) => text.includes(entry.text))).toBe(false);
  });
});

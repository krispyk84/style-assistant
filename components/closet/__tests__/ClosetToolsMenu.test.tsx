// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// WP3 replaced the Closet's full-screen Options accordion with this compact
// tools sheet. This file protects: all five actions stay reachable (under
// their adopted homes — Styling / Analysis / Wardrobe tools),
// the "Generate 5 outfits" label is gone for good, the ≥10-eligible gating
// and unlock hint survive, Help Me Pick is NOT here (it moved into Style a
// piece), and a tapped action runs only after the sheet dismisses — never
// over a leaving sheet (the CreateSheet deferred-action pattern).
//
// WP4 folded the separate "Wardrobe Score" row into the unified Wardrobe
// intelligence destination, so five rows remain — the score content is
// still reachable, through the Wardrobe intelligence row, not a second row.
// That is a deliberate unification, not a lost action.

// RN's Pressable onPress is a non-bubbling gesture-responder callback —
// nesting a real DOM <button>/<span onClick> reintroduces DOM event bubbling
// that has no RN equivalent. stopPropagation on every mock keeps the
// simulated tree's behavior faithful to RN's actual (non-bubbling) touch model.
vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as any}</div>,
  Text: (props: { children?: unknown; onPress?: () => void; accessibilityRole?: string }) => (
    <span
      role={props.accessibilityRole}
      onClick={props.onPress ? (e: { stopPropagation: () => void }) => { e.stopPropagation(); props.onPress!(); } : undefined}>
      {props.children as any}
    </span>
  ),
  Pressable: (props: { children?: unknown; onPress?: () => void; accessibilityLabel?: string }) => (
    <button
      aria-label={props.accessibilityLabel}
      onClick={(e: { stopPropagation: () => void }) => { e.stopPropagation(); props.onPress?.(); }}>
      {props.children as any}
    </button>
  ),
}));

// Captures the last BottomSheetModal props so tests can simulate the
// dismissal (onDismissed) that runs a deferred action.
let lastSheetProps: { visible: boolean; onClose: () => void; onDismissed?: () => void } | null = null;
vi.mock('@/components/ui/bottom-sheet-modal', () => ({
  BottomSheetModal: (props: { visible: boolean; onClose: () => void; onDismissed?: () => void; children?: unknown }) => {
    lastSheetProps = props;
    return props.visible ? <div>{props.children as any}</div> : null;
  },
}));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: () => void; disabled?: boolean; accessibilityLabel?: string }) => (
    <button
      aria-label={props.accessibilityLabel}
      onClick={(e: { stopPropagation: () => void }) => { e.stopPropagation(); if (!props.disabled) props.onPress?.(); }}
      disabled={props.disabled}>
      {props.children as any}
    </button>
  ),
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown }) => <>{props.children}</>,
}));
vi.mock('@/constants/theme', () => ({
  spacing: { xs: 6, sm: 10, md: 16, lg: 20, xl: 28, xxl: 36 },
}));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({ theme: { colors: {}, fonts: { sansMedium: 'System' } } }),
}));

const { ClosetToolsMenu } = await import('@/components/closet/ClosetToolsMenu');

function baseProps(overrides: Record<string, unknown> = {}) {
  return {
    visible: true,
    onClose: vi.fn(),
    eligibleItemCount: 12,
    itemCount: 15,
    isPairSelectMode: false,
    onStyleAPiece: vi.fn(),
    onBuildFromCloset: vi.fn(),
    onWardrobeIntelligence: vi.fn(),
    onFitCheck: vi.fn(),
    onTogglePairSelectMode: vi.fn(),
    ...overrides,
  };
}

function textOf(container: HTMLElement) {
  return (container.textContent ?? '').replace(/\s+/g, ' ').trim();
}

beforeEach(() => {
  lastSheetProps = null;
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ClosetToolsMenu — all five actions reachable', () => {
  it('renders every action under its adopted home, with no legacy labels', () => {
    const { container } = render(<ClosetToolsMenu {...(baseProps() as any)} />);
    const text = textOf(container);
    expect(text).toContain('Style a piece');
    expect(text).toContain('Build from closet');
    expect(text).toContain('Wardrobe intelligence');
    expect(text).toContain('Does this work in my closet?');
    expect(text).toContain('Pair two items');
    expect(text).not.toContain('Wardrobe Score');
    expect(text).not.toContain('Generate 5 outfits');
    expect(text).not.toContain('Help me pick');
    expect(text).not.toContain('Analyse my closet');
  });

  it('hides the gated rows and shows the unlock hint below 10 eligible items', () => {
    const { container } = render(<ClosetToolsMenu {...(baseProps({ eligibleItemCount: 7 }) as any)} />);
    const text = textOf(container);
    // The unlock hint itself still names the locked actions — what must
    // be gone is the tappable row for each.
    expect(screen.queryByLabelText('Build from closet')).toBeNull();
    expect(screen.queryByLabelText('Wardrobe intelligence')).toBeNull();
    expect(text).toContain('Add 3 more tops, bottoms, or outerwear to unlock Build from closet and Wardrobe intelligence.');
    // Ungated actions stay reachable.
    expect(text).toContain('Style a piece');
    expect(text).toContain('Does this work in my closet?');
    expect(text).toContain('Pair two items');
  });

  it('hides the Wardrobe tools section entirely when the closet is empty', () => {
    const { container } = render(<ClosetToolsMenu {...(baseProps({ eligibleItemCount: 0, itemCount: 0 }) as any)} />);
    const text = textOf(container);
    expect(text).not.toContain('Does this work in my closet?');
    expect(text).not.toContain('Pair two items');
    expect(text).not.toContain('Add 10 more');
  });

  it('shows "Cancel pairing" while pair-select mode is active', () => {
    const { container } = render(<ClosetToolsMenu {...(baseProps({ isPairSelectMode: true }) as any)} />);
    expect(textOf(container)).toContain('Cancel pairing');
    expect(textOf(container)).not.toContain('Pair two items');
  });
});

describe('ClosetToolsMenu — deferred actions (CreateSheet pattern)', () => {
  it('tapping a row closes the sheet but defers the action until dismissal', () => {
    const props = baseProps();
    render(<ClosetToolsMenu {...(props as any)} />);
    fireEvent.click(screen.getByLabelText('Style a piece'));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(props.onStyleAPiece).not.toHaveBeenCalled();
    lastSheetProps!.onDismissed!();
    expect(props.onStyleAPiece).toHaveBeenCalledTimes(1);
  });

  it('tapping "Pair two items" defers the pairing-mode toggle the same way', () => {
    const props = baseProps();
    render(<ClosetToolsMenu {...(props as any)} />);
    fireEvent.click(screen.getByLabelText('Pair two items'));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(props.onTogglePairSelectMode).not.toHaveBeenCalled();
    lastSheetProps!.onDismissed!();
    expect(props.onTogglePairSelectMode).toHaveBeenCalledTimes(1);
  });
});

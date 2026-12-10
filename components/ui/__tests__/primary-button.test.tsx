// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render } from '@testing-library/react';

import { lightTheme } from '@/constants/themes';
import { motion } from '@/constants/theme';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// Pins PrimaryButton's Phase 02A interaction contract (DESIGN.md → Component
// anatomy → Buttons): it is announced as a button, the `danger` variant uses
// the semantic `danger` colour (never Swiss Vermilion / `brandAccent`),
// `compact` sits at the 44pt touch-target floor, and `loading` swaps the
// icon for the Orbit rather than adding a second leading element (a
// processing button never resizes).

const captured = vi.hoisted(() => ({ props: null as any, icons: [] as any[], orbits: 0 }));

vi.mock('react-native', () => ({
  Text: (props: { children?: unknown; style?: unknown }) => (
    <span data-style={JSON.stringify(props.style)}>{props.children as any}</span>
  ),
}));
vi.mock('expo-router', () => ({ Link: (props: { children?: unknown }) => <>{props.children}</> }));
vi.mock('@/contexts/theme-context', async () => {
  const { lightTheme: t } = await import('@/constants/themes');
  return { useTheme: () => ({ theme: t }) };
});
vi.mock('@/components/ui/app-icon', () => ({
  AppIcon: (props: unknown) => {
    captured.icons.push(props);
    return null;
  },
}));
vi.mock('@/components/ui/vesture-orbit', () => ({
  VestureOrbit: () => {
    captured.orbits += 1;
    return null;
  },
}));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown }) => {
    captured.props = props;
    return <div>{props.children as any}</div>;
  },
}));

const { PrimaryButton } = await import('@/components/ui/primary-button');

function flatStyle(): Record<string, unknown> {
  return Object.assign({}, ...(captured.props.style as object[]).filter(Boolean));
}

function flatContainerStyle(): Record<string, unknown> {
  return Object.assign({}, ...((captured.props.containerStyle as object[]) ?? []).filter(Boolean));
}

afterEach(() => {
  cleanup();
  captured.props = null;
  captured.icons = [];
  captured.orbits = 0;
});

describe('PrimaryButton — interaction contract', () => {
  it('is announced as a button, labelled by its visible text by default', () => {
    render(<PrimaryButton label="Save profile" onPress={() => undefined} />);
    expect(captured.props.accessibilityRole).toBe('button');
    expect(captured.props.accessibilityLabel).toBe('Save profile');
    expect(captured.props.accessibilityState).toEqual({ disabled: false, busy: false });
  });

  it('danger uses the semantic danger colour, never brandAccent', () => {
    const { container } = render(<PrimaryButton label="Remove" variant="danger" onPress={() => undefined} />);
    const style = flatStyle();
    expect(style.borderColor).toBe(lightTheme.colors.danger);
    expect(style.borderColor).not.toBe(lightTheme.colors.brandAccent);
    expect(style.backgroundColor).toBe(lightTheme.colors.surface);
    expect(container.innerHTML).toContain(lightTheme.colors.danger);
    expect(container.innerHTML).not.toContain(lightTheme.colors.brandAccent);
  });

  it('compact sits at the 44pt touch-target floor; regular stays 50pt', () => {
    render(<PrimaryButton label="Add" size="compact" />);
    expect(flatStyle().minHeight).toBe(44);
    cleanup();
    render(<PrimaryButton label="Add" />);
    expect(flatStyle().minHeight).toBe(50);
  });

  it('renders a leading icon, replaced (not joined) by the Orbit while loading', () => {
    render(<PrimaryButton label="Camera" icon="camera" />);
    expect(captured.icons).toHaveLength(1);
    expect(captured.orbits).toBe(0);
    cleanup();
    captured.icons = [];
    render(<PrimaryButton label="Opening" icon="camera" loading />);
    expect(captured.icons).toHaveLength(0);
    expect(captured.orbits).toBe(1);
    expect(captured.props.disabled).toBe(true);
    expect(captured.props.accessibilityState).toEqual({ disabled: true, busy: true });
  });

  it('containerStyle reaches PressableScale so flex: 1 equalises row buttons', () => {
    render(<PrimaryButton label="Save" containerStyle={{ flex: 1 }} />);
    expect(flatContainerStyle().flex).toBe(1);
    // The layout flex must NOT also land on the inner node, where it
    // would do nothing for the row.
    expect(flatStyle().flex).toBeUndefined();
  });

  it('disabled and loading dim the OUTER node (the inner dim never rendered)', () => {
    // 02C: the 02A-era dim lived in `style` (the inner animated node),
    // whose opacity is `undefined` while disabled (PressableScale) --
    // the dim was swallowed and a disabled button looked enabled. The
    // dim now lives on containerStyle, after the caller's layout.
    render(<PrimaryButton label="Save" disabled />);
    expect(flatContainerStyle().opacity).toBe(motion.press.opacityDisabled);
    expect(flatStyle().opacity).toBeUndefined();
    cleanup();
    render(<PrimaryButton label="Saving" loading />);
    expect(flatContainerStyle().opacity).toBe(motion.press.opacityDisabled);
    cleanup();
    render(<PrimaryButton label="Save" />);
    expect(flatContainerStyle().opacity).toBeUndefined();
  });
});

// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// WP3 (Craft Pass 08) moved Closet density, organization, and filtering into
// this compact View options sheet. This file protects: the three density
// rows (2 detailed editorial / 3 everyday / 4 rapid scanning) with the
// checkmark on the effective density, 4 columns disabled with its note when
// not permitted, density applying immediately and closing the sheet,
// organization toggling sort, and the category filter opening deferred from
// dismissal — never over this leaving sheet.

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

let lastSheetProps: { visible: boolean; onClose: () => void; onDismissed?: () => void } | null = null;
vi.mock('@/components/ui/bottom-sheet-modal', () => ({
  BottomSheetModal: (props: { visible: boolean; onClose: () => void; onDismissed?: () => void; children?: unknown }) => {
    lastSheetProps = props;
    return props.visible ? <div>{props.children as any}</div> : null;
  },
}));
// The checkmark is the selected state's only visual signal, so the icon mock
// renders its name as text — otherwise selection is unobservable in jsdom.
vi.mock('@/components/ui/app-icon', () => ({
  AppIcon: (props: { name: string }) => <span data-icon={props.name}>{props.name}</span>,
}));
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

const { ClosetViewOptions } = await import('@/components/closet/ClosetViewOptions');

function baseProps(overrides: Record<string, unknown> = {}) {
  return {
    visible: true,
    onClose: vi.fn(),
    density: 3 as const,
    effectiveDensity: 3 as const,
    isFourAllowed: true,
    sortMode: 'category' as const,
    onToggleSort: vi.fn(),
    onDensityChange: vi.fn(),
    selectedCategory: null as string | null,
    onFilterPress: vi.fn(),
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

describe('ClosetViewOptions — density (Craft Pass 08)', () => {
  it('renders all three density rows with the checkmark on the effective density', () => {
    const { container } = render(<ClosetViewOptions {...(baseProps() as any)} />);
    const text = textOf(container);
    expect(text).toContain('2 columns');
    expect(text).toContain('Detailed editorial');
    expect(text).toContain('3 columns');
    expect(text).toContain('Everyday');
    expect(text).toContain('4 columns');
    expect(text).toContain('Compact — rapid scanning');
    // Exactly one density checkmark, on the 3-column row (the Organization
    // section carries its own checkmark on the selected sort — asserted
    // separately — so scope the count to the density rows).
    expect(screen.getByLabelText('3 columns, Everyday').querySelector('[data-icon="check"]')).toBeTruthy();
    expect(screen.getByLabelText('2 columns, Detailed editorial').querySelector('[data-icon="check"]')).toBeNull();
    expect(screen.getByLabelText('4 columns, Compact — rapid scanning').querySelector('[data-icon="check"]')).toBeNull();
  });

  it('tapping a different density applies it immediately and closes the sheet', () => {
    const props = baseProps();
    render(<ClosetViewOptions {...(props as any)} />);
    fireEvent.click(screen.getByLabelText('2 columns, Detailed editorial'));
    expect(props.onDensityChange).toHaveBeenCalledWith(2);
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('tapping the already-selected density closes without re-applying', () => {
    const props = baseProps();
    render(<ClosetViewOptions {...(props as any)} />);
    fireEvent.click(screen.getByLabelText('3 columns, Everyday'));
    expect(props.onDensityChange).not.toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('disables 4 columns with its note when not permitted, and never applies it', () => {
    const props = baseProps({ density: 4, effectiveDensity: 3, isFourAllowed: false });
    const { container } = render(<ClosetViewOptions {...(props as any)} />);
    expect(textOf(container)).toContain('4 columns needs a wider screen or smaller text size.');
    const row = screen.getByLabelText('4 columns, Compact — rapid scanning');
    expect((row as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(row);
    expect(props.onDensityChange).not.toHaveBeenCalled();
  });
});

describe('ClosetViewOptions — organization and filter', () => {
  it('tapping "Most recent first" toggles sort and closes the sheet', () => {
    const props = baseProps();
    render(<ClosetViewOptions {...(props as any)} />);
    fireEvent.click(screen.getByLabelText('Most recent first'));
    expect(props.onToggleSort).toHaveBeenCalledTimes(1);
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('tapping the already-selected organization closes without toggling', () => {
    const props = baseProps();
    render(<ClosetViewOptions {...(props as any)} />);
    fireEvent.click(screen.getByLabelText('Grouped by category'));
    expect(props.onToggleSort).not.toHaveBeenCalled();
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('the filter row defers opening the category picker until this sheet dismisses', () => {
    const props = baseProps({ selectedCategory: 'Blazers' });
    const { container } = render(<ClosetViewOptions {...(props as any)} />);
    expect(textOf(container)).toContain('Blazers');
    fireEvent.click(screen.getByLabelText('Filter by category, currently Blazers'));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(props.onFilterPress).not.toHaveBeenCalled();
    lastSheetProps!.onDismissed!();
    expect(props.onFilterPress).toHaveBeenCalledTimes(1);
  });
});

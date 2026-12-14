// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { forwardRef, useImperativeHandle } from 'react';

// Project Swiss Package 01 / finding #37 (part a) — the category filter used
// to auto-scroll the selected category to the top of the list on open,
// pushing "All Items" (the reset action) off-screen. It must now open with
// no programmatic scroll at all, "All Items" first.

const state = vi.hoisted(() => ({
  scrollTo: vi.fn(),
  sheetProps: null as Record<string, any> | null,
}));

vi.mock('react-native', () => ({
  View: (props: any) => <div>{props.children}</div>,
  ScrollView: forwardRef(function ScrollView(props: any, ref) {
    useImperativeHandle(ref, () => ({ scrollTo: state.scrollTo }));
    return <div data-testid="category-scroll">{props.children}</div>;
  }),
  useWindowDimensions: () => ({ height: 844, width: 390 }),
}));
vi.mock('@/components/ui/bottom-sheet-modal', () => ({
  BottomSheetModal: (props: any) => {
    state.sheetProps = props;
    return props.visible ? <div>{props.children}</div> : null;
  },
}));
vi.mock('@/components/ui/app-icon', () => ({
  AppIcon: (props: any) => <i data-icon={props.name} />,
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: any) => <span>{props.children}</span>,
}));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: any) => (
    <button type="button" onClick={props.onPress} aria-label={props.accessibilityLabel} aria-pressed={props.accessibilityState?.selected}>
      {props.children}
    </button>
  ),
}));
vi.mock('@/components/ui/primary-button', () => ({
  PrimaryButton: (props: any) => <button type="button" onClick={props.onPress}>{props.label}</button>,
}));
vi.mock('@/contexts/theme-context', async () => {
  const { lightTheme: t } = await import('@/constants/themes');
  return { useTheme: () => ({ theme: t }) };
});

const { CategoryFilterModal } = await import('@/components/closet/CategoryFilterModal');

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  state.scrollTo.mockClear();
  state.sheetProps = null;
});

const categories = Array.from({ length: 14 }, (_, i) => ({ label: `Category ${String(i + 1).padStart(2, '0')}`, count: i + 1 }));

describe('CategoryFilterModal — no scroll-to-selected on open (#37a)', () => {
  it('opening with a category deep in the list never scrolls the list', () => {
    vi.useFakeTimers();
    const props = { categories, onSelect: vi.fn(), onClose: vi.fn() };
    const { rerender } = render(<CategoryFilterModal {...props} visible={false} selected="Category 12" />);
    rerender(<CategoryFilterModal {...props} visible selected="Category 12" />);
    act(() => { vi.advanceTimersByTime(500); });
    expect(state.scrollTo).not.toHaveBeenCalled();
  });

  it('"All items" is the first row, ahead of every category', () => {
    render(<CategoryFilterModal categories={categories} selected="Category 12" visible onSelect={vi.fn()} onClose={vi.fn()} />);
    const rows = screen.getAllByRole('button').map((b) => b.textContent ?? '');
    expect(rows[0]).toContain('All items');
    expect(rows.findIndex((r) => r.includes('Category 12'))).toBeGreaterThan(0);
  });

  it('passes onDismissed through to the sheet, for the Closet\'s scroll restore (#33)', () => {
    const onDismissed = vi.fn();
    render(<CategoryFilterModal categories={categories} selected={null} visible onSelect={vi.fn()} onClose={vi.fn()} onDismissed={onDismissed} />);
    state.sheetProps!.onDismissed();
    expect(onDismissed).toHaveBeenCalledTimes(1);
  });
});

// Project Swiss Package 05 — #24 / #28: the capsule dialect is replaced by
// the restrained rows of the Looks Filter sheet — label, count, a discreet
// checkmark on the selection — and labels read plural for display while
// the value handed back is always the stored category string.
describe('CategoryFilterModal — restrained rows with counts (#24, #28)', () => {
  const wardrobe = [
    { label: 'Bag', count: 3 },
    { label: 'Blazer', count: 12 },
    { label: 'Shoes', count: 7 },
    { label: 'Watch', count: 1 },
  ];

  it('shows every category as a row with its count, plus All items with the total', () => {
    render(<CategoryFilterModal categories={wardrobe} selected={null} visible onSelect={vi.fn()} onClose={vi.fn()} />);
    const rows = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(rows).toEqual(['All items, 23', 'Bags, 3', 'Blazers, 12', 'Shoes, 7', 'Watches, 1']);
  });

  it('pluralizes labels for display only — onSelect receives the stored value', () => {
    const onSelect = vi.fn();
    render(<CategoryFilterModal categories={wardrobe} selected={null} visible onSelect={onSelect} onClose={vi.fn()} />);
    screen.getByLabelText('Bags, 3').click();
    expect(onSelect).toHaveBeenCalledWith('Bag');
    screen.getByLabelText('All items, 23').click();
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });

  it('marks only the selected row, with a checkmark', () => {
    render(<CategoryFilterModal categories={wardrobe} selected="Blazer" visible onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByLabelText('Blazers, 12').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByLabelText('All items, 23').getAttribute('aria-pressed')).toBe('false');
    expect(document.querySelectorAll('[data-icon="check"]').length).toBe(1);
  });

  it('has a plain sentence-case title and no capsule-era Cancel button or uppercase eyebrow', () => {
    render(<CategoryFilterModal categories={wardrobe} selected={null} visible onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('Category')).toBeTruthy();
    expect(screen.queryByText('Filter by Category')).toBeNull();
    expect(screen.queryByText('Cancel')).toBeNull();
  });
});

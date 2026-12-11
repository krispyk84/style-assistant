// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { WardrobeCollection } from '@/hooks/use-wardrobes';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// F6 / header-display case (Collections membership defect): the Closet
// header's wardrobe selector shows the wardrobe's name when the active id
// is in the list, and NEVER shows "All my closet" for a non-null active
// id. The stale-list case (the id is not in the list yet) renders a
// neutral placeholder, not the false "All my closet" fallback — that
// false fallback was the defect Karim reported (the header said
// "All my closet" while presenting an empty wardrobe state).

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as never}</div>,
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown }) => <span>{props.children as never}</span>,
}));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: (e: unknown) => void; accessibilityLabel?: string }) => (
    <div role="button" aria-label={props.accessibilityLabel} onClick={(e) => props.onPress?.(e)}>
      {props.children as never}
    </div>
  ),
}));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: { colors: { border: '#E5E5EA', subtleText: '#8E8E93' } },
  }),
}));

const { WardrobeSelector } = await import('@/components/closet/WardrobeSelector');

afterEach(() => {
  cleanup();
});

const BUSINESS: WardrobeCollection = {
  id: 'w-business',
  name: 'Business',
  description: null,
  createdAt: '2026-12-09T00:00:00.000Z',
  updatedAt: '2026-12-09T00:00:00.000Z',
  memberCount: 0,
};

const WEEKEND: WardrobeCollection = {
  ...BUSINESS,
  id: 'w-weekend',
  name: 'Weekend',
  memberCount: 5,
};

describe('F6: header display — the selector never lies about the scope', () => {
  it('null value renders "All my closet"', () => {
    render(<WardrobeSelector value={null} wardrobes={[BUSINESS, WEEKEND]} onPress={vi.fn()} />);
    expect(screen.getByText('All my closet')).toBeTruthy();
  });

  it('a non-null id in the list renders that wardrobe’s name', () => {
    render(<WardrobeSelector value="w-business" wardrobes={[BUSINESS, WEEKEND]} onPress={vi.fn()} />);
    expect(screen.getByText('Business')).toBeTruthy();
    expect(screen.queryByText('All my closet')).toBeNull();
  });

  it('a non-null id NOT in the list (stale store, still loading) renders the placeholder, never "All my closet"', () => {
    render(<WardrobeSelector value="w-business" wardrobes={[]} isLoading onPress={vi.fn()} />);
    expect(screen.queryByText('All my closet')).toBeNull();
    expect(screen.getByText('…')).toBeTruthy();
  });

  it('a non-null id NOT in the list after loading still never renders "All my closet"', () => {
    render(<WardrobeSelector value="w-business" wardrobes={[WEEKEND]} isLoading={false} onPress={vi.fn()} />);
    expect(screen.queryByText('All my closet')).toBeNull();
    expect(screen.getByText('…')).toBeTruthy();
  });

  it('tapping the row opens the picker', () => {
    const onPress = vi.fn();
    render(<WardrobeSelector value="w-business" wardrobes={[BUSINESS]} onPress={onPress} />);
    fireEvent.click(screen.getByRole('button', { name: /Wardrobe, Business/ }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('F7: the "+" add-items affordance — closes the "can\'t easily add more" gap', () => {
  it('omitted by default (e.g. the Generate Outfits scope picker) — no second button renders', () => {
    render(<WardrobeSelector value="w-business" wardrobes={[BUSINESS]} onPress={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Add items/ })).toBeNull();
  });

  it('renders and fires independently of the row\'s own onPress when provided', () => {
    const onPress = vi.fn();
    const onAddItems = vi.fn();
    render(<WardrobeSelector value="w-business" wardrobes={[BUSINESS]} onPress={onPress} onAddItems={onAddItems} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add items to Business' }));
    expect(onAddItems).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
  });
});

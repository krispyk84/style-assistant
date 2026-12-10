// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { WardrobeCollection } from '@/hooks/use-wardrobes';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// Device QA (e2e/device-qa/wardrobe-add-items.js) finds its elements by
// testID (accessibility id) or by stable accessibility labels. These tests
// pin the hooks on the small wardrobe surfaces that the F6 harness mocks
// out (the picker/manager sheets and the selector row), so a refactor
// that moves or drops a hook fails here instead of on Karim's phone.
// The Closet-screen hooks (bulk banner/bar/tiles/count) are pinned in
// app/(app)/__tests__/closet-wardrobe-bulk.test.tsx, which renders the
// real ClosetScreenView.

vi.mock('react-native', () => ({
  View: (props: { children?: unknown; testID?: string }) => <div data-testid={props.testID}>{props.children as never}</div>,
  Alert: { alert: vi.fn() },
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown; testID?: string }) => <span data-testid={props.testID}>{props.children as never}</span>,
  textRoleStyle: () => ({ fontFamily: 'Switzer-Regular', fontSize: 16 }),
}));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: (e: unknown) => void; accessibilityLabel?: string; testID?: string }) => (
    <div role="button" aria-label={props.accessibilityLabel} data-testid={props.testID} onClick={(e) => props.onPress?.(e)}>
      {props.children as never}
    </div>
  ),
}));
vi.mock('@/components/ui/primary-button', () => ({
  PrimaryButton: (props: { label: string; onPress?: () => void; disabled?: boolean; testID?: string }) => (
    <button data-testid={props.testID} disabled={props.disabled} onClick={() => props.onPress?.()}>
      {props.label}
    </button>
  ),
}));
vi.mock('@/components/ui/text-input', () => ({
  TextInput: (props: { testID?: string; value?: string; onChangeText?: (t: string) => void; placeholder?: string }) => (
    <input
      data-testid={props.testID}
      value={props.value ?? ''}
      placeholder={props.placeholder}
      onChange={(e) => props.onChangeText?.((e.target as HTMLInputElement).value)}
    />
  ),
}));
vi.mock('@/components/ui/bottom-sheet-modal', () => ({
  BottomSheetModal: (props: { visible?: boolean; children?: unknown }) =>
    props.visible ? <div data-testid="bottom-sheet-surface">{props.children as never}</div> : null,
}));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#C83B32',
        background: '#FFFFFF',
        border: '#E5E5EA',
        card: '#FFFFFF',
        danger: '#FF3B30',
        inverseText: '#FFFFFF',
        mutedText: '#6E6E73',
        subtleText: '#8E8E93',
        surface: '#FFFFFF',
        text: '#1C1C1E',
      },
    },
  }),
}));
vi.mock('@/hooks/use-wardrobes', () => ({
  useWardrobes: () => ({
    wardrobes: [],
    create: vi.fn(),
    rename: vi.fn(),
    remove: vi.fn(),
  }),
}));

const { WardrobeSelector } = await import('@/components/closet/WardrobeSelector');
const { EmptyState } = await import('@/components/ui/empty-state');
const { WardrobePickerSheet } = await import('@/components/closet/WardrobePickerSheet');
const { WardrobeManagerSheet } = await import('@/components/closet/WardrobeManagerSheet');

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

describe('Device QA: sheet + selector hooks', () => {
  it('the wardrobe selector row carries its hook', () => {
    render(
      <WardrobeSelector value="w-business" wardrobes={[BUSINESS]} isLoading={false} onPress={vi.fn()} />,
    );
    const row = screen.getByTestId('wardrobe-selector');
    expect(row.getAttribute('aria-label')).toContain('Business');
  });

  it('EmptyState forwards its title/action hooks', () => {
    render(
      <EmptyState
        title="Business wardrobe"
        message="0 pieces. Choose from my closet."
        actionLabel="Add items"
        onAction={vi.fn()}
        titleTestID="closet-empty-title"
        actionTestID="closet-empty-add-items"
      />,
    );
    expect(screen.getByTestId('closet-empty-title').textContent).toBe('Business wardrobe');
    expect(screen.getByTestId('closet-empty-add-items').textContent).toBe('Add items');
  });

  it('the picker create row exposes the name input and create button', () => {
    render(
      <WardrobePickerSheet mode="browse" value={null} onSelect={vi.fn()} onClose={vi.fn()} onManageWardrobes={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'New wardrobe' }));
    expect(screen.getByTestId('wardrobe-picker-new-name')).toBeTruthy();
    expect(screen.getByTestId('wardrobe-picker-create').textContent).toBe('Create wardrobe');
  });

  it('the manager create row exposes the name input and create button', () => {
    render(<WardrobeManagerSheet onClose={vi.fn()} />);
    expect(screen.getByTestId('wardrobe-manager-new-name')).toBeTruthy();
    expect(screen.getByTestId('wardrobe-manager-create').textContent).toBe('Create wardrobe');
  });
});

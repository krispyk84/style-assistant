// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { WardrobeCollection } from '@/hooks/use-wardrobes';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// Project Swiss Package 02, D05 (#42, resolves #35): the per-item Wardrobes
// sheet used to add/remove membership on a single unconfirmed tap — a
// standing automation hazard. It is now a temporary selection: saved
// membership is shown before any interaction, rows toggle pending
// checkmarks, a single Done commits exactly the difference, and Cancel /
// dismiss writes nothing. The wardrobe store is mocked at the boundary
// with DISPOSABLE FIXTURE data — never a live wardrobe.

vi.mock('react-native', () => ({
  View: (props: { children?: unknown; testID?: string }) => <div data-testid={props.testID}>{props.children as never}</div>,
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown }) => <span>{props.children as never}</span>,
}));
vi.mock('@/components/ui/app-icon', () => ({
  AppIcon: (props: { name: string }) => <i data-icon={props.name} />,
}));
vi.mock('@/components/ui/vesture-orbit', () => ({ VestureOrbit: () => null }));
// The sheet's dismissal contract: onClose (backdrop / drag) asks the sheet
// to hide; once hidden, onDismissed fires. The stand-in renders a backdrop
// button for the user-initiated path and calls onDismissed on hide.
vi.mock('@/components/ui/bottom-sheet-modal', async () => {
  const { useEffect, useRef } = await import('react');
  return {
    BottomSheetModal: (props: { visible: boolean; onClose: () => void; onDismissed?: () => void; children?: unknown }) => {
      const wasVisible = useRef(props.visible);
      useEffect(() => {
        if (wasVisible.current && !props.visible) props.onDismissed?.();
        wasVisible.current = props.visible;
      }, [props.visible]);
      return props.visible ? (
        <div>
          <button aria-label="Backdrop" onClick={props.onClose} />
          {props.children as never}
        </div>
      ) : null;
    },
  };
});
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: {
    children?: unknown;
    onPress?: () => void;
    disabled?: boolean;
    accessibilityLabel?: string;
    accessibilityState?: { checked?: boolean };
  }) => (
    <div
      role="button"
      aria-label={props.accessibilityLabel}
      aria-checked={props.accessibilityState?.checked}
      onClick={() => {
        if (!props.disabled) props.onPress?.();
      }}>
      {props.children as never}
    </div>
  ),
}));
vi.mock('@/components/ui/primary-button', () => ({
  PrimaryButton: (props: { label: string; onPress?: () => void; disabled?: boolean; loading?: boolean }) => (
    <button disabled={props.disabled || props.loading} onClick={props.onPress}>
      {props.label}
    </button>
  ),
}));
vi.mock('@/components/ui/text-input', () => ({ TextInput: () => <input /> }));
vi.mock('@/contexts/theme-context', () => ({ useTheme: () => ({ theme: { colors: {} } }) }));

function fixtureWardrobe(id: string, name: string): WardrobeCollection {
  return { id, name, description: null, createdAt: '2026-12-14T00:00:00.000Z', updatedAt: '2026-12-14T00:00:00.000Z', memberCount: 0 };
}
const FIXTURE_A = fixtureWardrobe('w-fixture-a', 'Fixture A');
const FIXTURE_B = fixtureWardrobe('w-fixture-b', 'Fixture B');
const FIXTURE_C = fixtureWardrobe('w-fixture-c', 'Fixture C');

const store = vi.hoisted(() => ({
  getWardrobesForItem: vi.fn(),
  addMembers: vi.fn(),
  removeMembers: vi.fn(),
  create: vi.fn(),
}));
vi.mock('@/hooks/use-wardrobes', () => ({
  useWardrobes: () => ({ wardrobes: [FIXTURE_A, FIXTURE_B, FIXTURE_C], ...store }),
}));

const { ItemWardrobesSheet } = await import('@/components/closet/ItemWardrobesSheet');

const ITEM_ID = 'fixture-item-1';

beforeEach(() => {
  vi.clearAllMocks();
  // Fixture: the item is already in Fixture A only.
  store.getWardrobesForItem.mockResolvedValue([FIXTURE_A]);
  store.addMembers.mockResolvedValue(1);
  store.removeMembers.mockResolvedValue(1);
});

afterEach(() => {
  cleanup();
});

function row(name: string) {
  return screen.getByRole('button', { name: new RegExp(`^${name}`) });
}

async function renderLoaded(onClose = vi.fn()) {
  render(<ItemWardrobesSheet itemId={ITEM_ID} itemTitle="Fixture shirt" onClose={onClose} />);
  await waitFor(() => expect(row('Fixture A').getAttribute('aria-checked')).toBe('true'));
  return onClose;
}

describe('D05 — saved membership is shown before any interaction', () => {
  it('renders the item’s existing membership as checked, the rest unchecked, with no writes', async () => {
    await renderLoaded();
    expect(row('Fixture A').getAttribute('aria-checked')).toBe('true');
    expect(row('Fixture B').getAttribute('aria-checked')).toBe('false');
    expect(row('Fixture C').getAttribute('aria-checked')).toBe('false');
    expect(store.addMembers).not.toHaveBeenCalled();
    expect(store.removeMembers).not.toHaveBeenCalled();
  });

  it('shows no rows (only a loading state) until membership has loaded', () => {
    store.getWardrobesForItem.mockReturnValue(new Promise(() => {}));
    render(<ItemWardrobesSheet itemId={ITEM_ID} itemTitle="Fixture shirt" onClose={vi.fn()} />);
    expect(screen.getByTestId('item-wardrobes-loading')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Fixture A/ })).toBeNull();
  });
});

describe('D05 — toggle then cancel leaves membership unchanged', () => {
  it('Cancel after toggling writes nothing and closes', async () => {
    const onClose = await renderLoaded();
    fireEvent.click(row('Fixture A'));
    fireEvent.click(row('Fixture B'));
    expect(row('Fixture A').getAttribute('aria-checked')).toBe('false');
    expect(row('Fixture B').getAttribute('aria-checked')).toBe('true');

    fireEvent.click(screen.getByText('Cancel'));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(store.addMembers).not.toHaveBeenCalled();
    expect(store.removeMembers).not.toHaveBeenCalled();
  });

  it('dismissing (backdrop / drag) after toggling writes nothing', async () => {
    const onClose = await renderLoaded();
    fireEvent.click(row('Fixture C'));
    fireEvent.click(screen.getByLabelText('Backdrop'));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(store.addMembers).not.toHaveBeenCalled();
    expect(store.removeMembers).not.toHaveBeenCalled();
  });

  it('a toggled row says what will change; toggling back clears it', async () => {
    await renderLoaded();
    fireEvent.click(row('Fixture B'));
    expect(row('Fixture B').textContent).toContain('Adding');
    fireEvent.click(row('Fixture A'));
    expect(row('Fixture A').textContent).toContain('Removing');
    fireEvent.click(row('Fixture B'));
    expect(row('Fixture B').textContent).not.toContain('Adding');
  });
});

describe('D05 — toggle then Done commits exactly the intended change', () => {
  it('one added wardrobe → exactly one add, no removes', async () => {
    const onClose = await renderLoaded();
    fireEvent.click(row('Fixture B'));
    fireEvent.click(screen.getByText('Done'));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(store.addMembers).toHaveBeenCalledTimes(1);
    expect(store.addMembers).toHaveBeenCalledWith('w-fixture-b', [ITEM_ID]);
    expect(store.removeMembers).not.toHaveBeenCalled();
  });

  it('one add + one remove → exactly those two writes', async () => {
    const onClose = await renderLoaded();
    fireEvent.click(row('Fixture A'));
    fireEvent.click(row('Fixture C'));
    fireEvent.click(screen.getByText('Done'));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(store.addMembers).toHaveBeenCalledTimes(1);
    expect(store.addMembers).toHaveBeenCalledWith('w-fixture-c', [ITEM_ID]);
    expect(store.removeMembers).toHaveBeenCalledTimes(1);
    expect(store.removeMembers).toHaveBeenCalledWith('w-fixture-a', [ITEM_ID]);
  });

  it('a row toggled twice is no change at all — Done writes nothing', async () => {
    const onClose = await renderLoaded();
    fireEvent.click(row('Fixture B'));
    fireEvent.click(row('Fixture B'));
    fireEvent.click(screen.getByText('Done'));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(store.addMembers).not.toHaveBeenCalled();
    expect(store.removeMembers).not.toHaveBeenCalled();
  });

  it('a repeated Done tap commits once', async () => {
    let resolveAdd!: (n: number) => void;
    store.addMembers.mockReturnValue(new Promise((resolve) => { resolveAdd = resolve; }));
    const onClose = await renderLoaded();
    fireEvent.click(row('Fixture B'));
    fireEvent.click(screen.getByText('Done'));
    fireEvent.click(screen.getByText('Done'));
    resolveAdd(1);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(store.addMembers).toHaveBeenCalledTimes(1);
  });

  it('a failed commit keeps the sheet open with the selection, and shows the error', async () => {
    store.addMembers.mockRejectedValue(new Error('Could not update wardrobes.'));
    const onClose = await renderLoaded();
    fireEvent.click(row('Fixture B'));
    fireEvent.click(screen.getByText('Done'));
    await screen.findByText('Could not update wardrobes.');
    expect(onClose).not.toHaveBeenCalled();
    expect(row('Fixture B').getAttribute('aria-checked')).toBe('true');
  });
});

describe('#42 — wording separates the closet from wardrobes', () => {
  it('says the piece stays in the closet either way', async () => {
    await renderLoaded();
    expect(screen.getByText('It stays in your closet either way.')).toBeTruthy();
  });
});

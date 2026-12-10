// @vitest-environment jsdom
import { useEffect } from 'react';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ── What this file is ───────────────────────────────────────────────────────
//
// C02 + F0: proves the shared wardrobe store loads the list on mount,
// refreshes after every mutation, resolves display names from the loaded
// list, and — the F0 invariant — is ONE store: every `useWardrobes()`
// consumer reads the same list, so a mutation through one surface is
// visible to every other surface without a remount. The service itself
// is unit-tested in lib/wardrobes/__tests__/wardrobe-service.test.ts;
// this file pins only the store's glue.

const listWardrobesMock = vi.fn();
const createWardrobeMock = vi.fn();
const renameWardrobeMock = vi.fn();
const deleteWardrobeMock = vi.fn();
const addWardrobeMembersMock = vi.fn();
const removeWardrobeMembersMock = vi.fn();
const getWardrobeMemberIdsMock = vi.fn();
const getWardrobesForItemMock = vi.fn();

vi.mock('@/lib/db/client', () => ({ db: {} }));
vi.mock('@/lib/wardrobes/wardrobe-service', () => ({
  listWardrobes: listWardrobesMock,
  createWardrobe: createWardrobeMock,
  renameWardrobe: renameWardrobeMock,
  deleteWardrobe: deleteWardrobeMock,
  addWardrobeMembers: addWardrobeMembersMock,
  removeWardrobeMembers: removeWardrobeMembersMock,
  getWardrobeMemberIds: getWardrobeMemberIdsMock,
  getWardrobesForItem: getWardrobesForItemMock,
}));

const { useWardrobes, WardrobeProvider } = await import('@/hooks/use-wardrobes');

const BUSINESS = { id: 'w-1', name: 'Business wardrobe', description: null, createdAt: '2026-12-09T00:00:00.000Z', updatedAt: '2026-12-09T00:00:00.000Z', memberCount: 12 };
const WEEKEND = { id: 'w-2', name: 'Weekend', description: null, createdAt: '2026-12-09T00:00:00.000Z', updatedAt: '2026-12-09T00:00:00.000Z', memberCount: 4 };

function renderWardrobesHook() {
  return renderHook(() => useWardrobes(), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <WardrobeProvider>{children}</WardrobeProvider>
    ),
  });
}

beforeEach(() => {
  for (const mock of [
    listWardrobesMock,
    createWardrobeMock,
    renameWardrobeMock,
    deleteWardrobeMock,
    addWardrobeMembersMock,
    removeWardrobeMembersMock,
    getWardrobeMemberIdsMock,
    getWardrobesForItemMock,
  ]) {
    mock.mockReset();
  }
  listWardrobesMock.mockResolvedValue([BUSINESS, WEEKEND]);
});

describe('useWardrobes (shared store)', () => {
  it('loads the wardrobe list on mount', async () => {
    const { result } = renderWardrobesHook();
    expect(result.current.isLoading).toBe(true);
    await act(async () => {});
    expect(listWardrobesMock).toHaveBeenCalledTimes(1);
    expect(result.current.wardrobes).toEqual([BUSINESS, WEEKEND]);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('create refreshes the list and returns the created wardrobe', async () => {
    const created = { ...BUSINESS, id: 'w-3', name: 'Travel', memberCount: 0 };
    createWardrobeMock.mockResolvedValue(created);
    listWardrobesMock.mockResolvedValueOnce([BUSINESS, WEEKEND]).mockResolvedValueOnce([BUSINESS, WEEKEND, created]);

    const { result } = renderWardrobesHook();
    await act(async () => {});
    let returned: unknown;
    await act(async () => {
      returned = await result.current.create('Travel');
    });
    expect(createWardrobeMock).toHaveBeenCalledWith('Travel', null, expect.anything());
    expect(returned).toEqual(created);
    expect(listWardrobesMock).toHaveBeenCalledTimes(2);
    expect(result.current.wardrobes).toHaveLength(3);
  });

  it('remove deletes and refreshes', async () => {
    deleteWardrobeMock.mockResolvedValue(undefined);
    listWardrobesMock.mockResolvedValueOnce([BUSINESS, WEEKEND]).mockResolvedValueOnce([WEEKEND]);

    const { result } = renderWardrobesHook();
    await act(async () => {});
    await act(async () => {
      await result.current.remove('w-1');
    });
    expect(deleteWardrobeMock).toHaveBeenCalledWith('w-1', expect.anything());
    expect(result.current.wardrobes).toEqual([WEEKEND]);
  });

  it('addMembers / removeMembers delegate and refresh', async () => {
    addWardrobeMembersMock.mockResolvedValue(2);
    removeWardrobeMembersMock.mockResolvedValue(1);

    const { result } = renderWardrobesHook();
    await act(async () => {});
    let added: unknown;
    await act(async () => {
      added = await result.current.addMembers('w-1', ['a', 'b']);
    });
    expect(added).toBe(2);
    await act(async () => {
      await result.current.removeMembers('w-1', ['a']);
    });
    expect(removeWardrobeMembersMock).toHaveBeenCalledWith('w-1', ['a'], expect.anything());
    expect(listWardrobesMock).toHaveBeenCalledTimes(3);
  });

  it('getName resolves from the loaded list; null and unknown ids give null', async () => {
    const { result } = renderWardrobesHook();
    await act(async () => {});
    expect(result.current.getName('w-1')).toBe('Business wardrobe');
    expect(result.current.getName(null)).toBeNull();
    expect(result.current.getName(undefined)).toBeNull();
    expect(result.current.getName('gone')).toBeNull();
  });

  it('a failed load surfaces error and clears the loading flag', async () => {
    listWardrobesMock.mockRejectedValue(new Error('Database unavailable.'));
    const { result } = renderWardrobesHook();
    await act(async () => {});
    expect(result.current.wardrobes).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBe('Database unavailable.');
  });

  it('throws outside the provider', () => {
    expect(() => renderHook(() => useWardrobes())).toThrow(
      'useWardrobes must be used inside <WardrobeProvider>.',
    );
  });

  it('F0: two consumers share one store — a create through one is visible to the other', async () => {
    // This is the F0 defect in test form: before the shared store, the
    // picker sheet's create refreshed only its own instance, so the
    // Closet screen's selector kept a stale list and fell back to
    // "All my closet" for the just-created wardrobe. Two consumers must
    // mount under ONE provider to share the store (two separate
    // providers are two separate stores).
    const created = { ...BUSINESS, id: 'w-3', name: 'Travel', memberCount: 0 };
    createWardrobeMock.mockResolvedValue(created);
    listWardrobesMock
      .mockResolvedValueOnce([BUSINESS, WEEKEND])
      .mockResolvedValueOnce([BUSINESS, WEEKEND, created]);

    const seen: Array<import('@/hooks/use-wardrobes').WardrobeStoreValue> = [];
    function Consumer() {
      const value = useWardrobes();
      useEffect(() => {
        seen.push(value);
      });
      return null;
    }
    const { render } = await import('@testing-library/react');
    render(
      <WardrobeProvider>
        <Consumer />
        <Consumer />
      </WardrobeProvider>,
    );
    await act(async () => {});
    // Both consumers see the same initial list from a single load.
    // (`seen` captures every render; the last two entries are the
    // post-load renders of the two consumers.)
    const afterLoad = seen.slice(-2);
    expect(afterLoad).toHaveLength(2);
    for (const value of afterLoad) {
      expect(value.wardrobes).toEqual([BUSINESS, WEEKEND]);
    }
    expect(listWardrobesMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      await seen[0]!.create('Travel');
    });
    // The second consumer — a different mount, like the Closet screen
    // versus the picker sheet — sees the new wardrobe without a remount.
    const latest = seen[seen.length - 1]!;
    expect(latest.wardrobes).toHaveLength(3);
    expect(latest.getName('w-3')).toBe('Travel');
    // One refresh served both consumers.
    expect(listWardrobesMock).toHaveBeenCalledTimes(2);
  });

  it('F0: a delete through one consumer is visible to the other', async () => {
    deleteWardrobeMock.mockResolvedValue(undefined);
    listWardrobesMock.mockResolvedValueOnce([BUSINESS, WEEKEND]).mockResolvedValueOnce([WEEKEND]);

    const seen: Array<import('@/hooks/use-wardrobes').WardrobeStoreValue> = [];
    function Consumer() {
      const value = useWardrobes();
      useEffect(() => {
        seen.push(value);
      });
      return null;
    }
    const { render } = await import('@testing-library/react');
    render(
      <WardrobeProvider>
        <Consumer />
        <Consumer />
      </WardrobeProvider>,
    );
    await act(async () => {});
    await act(async () => {
      await seen[0]!.remove('w-1');
    });
    const latest = seen[seen.length - 1]!;
    expect(latest.wardrobes).toEqual([WEEKEND]);
    expect(latest.getName('w-1')).toBeNull();
  });
});

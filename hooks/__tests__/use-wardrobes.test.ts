// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ── What this file is ───────────────────────────────────────────────────────
//
// C02: proves useWardrobes loads the list on mount, refreshes after every
// mutation, and resolves display names from the loaded list. The service
// itself is unit-tested in lib/wardrobes/__tests__/wardrobe-service.test.ts;
// this file pins only the hook's glue.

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

const { useWardrobes } = await import('@/hooks/use-wardrobes');

const BUSINESS = { id: 'w-1', name: 'Business wardrobe', description: null, createdAt: '2026-12-09T00:00:00.000Z', updatedAt: '2026-12-09T00:00:00.000Z', memberCount: 12 };
const WEEKEND = { id: 'w-2', name: 'Weekend', description: null, createdAt: '2026-12-09T00:00:00.000Z', updatedAt: '2026-12-09T00:00:00.000Z', memberCount: 4 };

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

describe('useWardrobes', () => {
  it('loads the wardrobe list on mount', async () => {
    const { result } = renderHook(() => useWardrobes());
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

    const { result } = renderHook(() => useWardrobes());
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

    const { result } = renderHook(() => useWardrobes());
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

    const { result } = renderHook(() => useWardrobes());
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
    const { result } = renderHook(() => useWardrobes());
    await act(async () => {});
    expect(result.current.getName('w-1')).toBe('Business wardrobe');
    expect(result.current.getName(null)).toBeNull();
    expect(result.current.getName(undefined)).toBeNull();
    expect(result.current.getName('gone')).toBeNull();
  });

  it('a failed load surfaces error and clears the loading flag', async () => {
    listWardrobesMock.mockRejectedValue(new Error('Database unavailable.'));
    const { result } = renderHook(() => useWardrobes());
    await act(async () => {});
    expect(result.current.wardrobes).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBe('Database unavailable.');
  });
});

// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// F4 (Collections membership defect): useClosetData used to swallow the
// closet load error entirely (recorded to Crashlytics, never surfaced),
// so a failed load rendered an empty grid indistinguishable from an
// empty closet. The hook now exposes `loadError` (and clears it on a
// successful load / retry start) so the screen can render a distinct
// load-failed state with a retry. This file pins that contract.

const getItemsMock = vi.fn();

vi.mock('expo-router', () => ({
  // No-op in tests: each test drives loadItems() directly, so the focus
  // trigger itself is out of scope here.
  useFocusEffect: () => {},
}));
vi.mock('@/services/closet', () => ({
  closetService: { getItems: (...args: unknown[]) => getItemsMock(...args) },
}));
vi.mock('@/lib/crashlytics', () => ({ recordError: vi.fn() }));

const { useClosetData } = await import('@/app/(app)/useClosetData');

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function okResponse(items: unknown[] = []) {
  return { success: true as const, data: { items } };
}

describe('F4: useClosetData surfaces the load error', () => {
  it('loadError is null after a successful load', async () => {
    getItemsMock.mockResolvedValue(okResponse());
    const { result } = renderHook(() => useClosetData());
    await act(async () => {
      await result.current.loadItems();
    });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.loadError).toBeNull();
    expect(result.current.items).toEqual([]);
  });

  it('a thrown load sets loadError (and still clears loading)', async () => {
    getItemsMock.mockRejectedValue(new Error('network down'));
    const { result } = renderHook(() => useClosetData());
    await act(async () => {
      await result.current.loadItems();
    });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.loadError).toBe('Could not load your closet.');
    expect(result.current.items).toEqual([]);
  });

  it('an unsuccessful response sets loadError', async () => {
    getItemsMock.mockResolvedValue({ success: false as const, data: null });
    const { result } = renderHook(() => useClosetData());
    await act(async () => {
      await result.current.loadItems();
    });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.loadError).toBe('Could not load your closet.');
  });

  it('a retry that succeeds clears loadError', async () => {
    getItemsMock.mockRejectedValueOnce(new Error('network down')).mockResolvedValueOnce(okResponse());
    const { result } = renderHook(() => useClosetData());
    await act(async () => {
      await result.current.loadItems();
    });
    expect(result.current.loadError).toBe('Could not load your closet.');
    await act(async () => {
      await result.current.loadItems();
    });
    expect(result.current.loadError).toBeNull();
  });
});

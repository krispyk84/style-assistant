// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const { getMemberIdsMock } = vi.hoisted(() => ({ getMemberIdsMock: vi.fn() }));
vi.mock('@/hooks/use-wardrobes', () => ({
  useWardrobes: () => ({ getMemberIds: getMemberIdsMock }),
}));

const { useAnchorWardrobeScope } = await import('@/components/forms/use-anchor-wardrobe-scope');

function closetItem(id: string) {
  return { id } as any;
}

describe('useAnchorWardrobeScope', () => {
  it('passes the pool through unfiltered for "All my closet" (collectionId null)', async () => {
    const items = [closetItem('a'), closetItem('b')];
    const { result } = renderHook(() =>
      useAnchorWardrobeScope({ collectionId: null, closetItems: items, anchorClosetItemIds: [] }),
    );
    expect(result.current.displayedClosetItems).toEqual(items);
    expect(result.current.isOutsideWardrobe).toBe(false);
  });

  it('filters the picker to the wardrobe members once membership resolves', async () => {
    getMemberIdsMock.mockResolvedValue(new Set(['a']));
    const items = [closetItem('a'), closetItem('b')];
    const { result } = renderHook(() =>
      useAnchorWardrobeScope({ collectionId: 'w1', closetItems: items, anchorClosetItemIds: [] }),
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.displayedClosetItems).toEqual([closetItem('a')]);
  });

  it('"Show all closet items" reveals the full pool again', async () => {
    getMemberIdsMock.mockResolvedValue(new Set(['a']));
    const items = [closetItem('a'), closetItem('b')];
    const { result } = renderHook(() =>
      useAnchorWardrobeScope({ collectionId: 'w1', closetItems: items, anchorClosetItemIds: [] }),
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.displayedClosetItems).toHaveLength(1);
    act(() => result.current.toggleShowAllCloset());
    expect(result.current.displayedClosetItems).toEqual(items);
  });

  it('flags an anchor id outside the wardrobe once membership resolves, never before', async () => {
    getMemberIdsMock.mockResolvedValue(new Set(['a']));
    const items = [closetItem('a'), closetItem('b')];
    const { result, rerender } = renderHook(
      ({ anchorClosetItemIds }: { anchorClosetItemIds: string[] }) =>
        useAnchorWardrobeScope({ collectionId: 'w1', closetItems: items, anchorClosetItemIds }),
      { initialProps: { anchorClosetItemIds: ['b'] } },
    );
    // Conservative while membership is still loading — never a false positive.
    expect(result.current.isOutsideWardrobe).toBe(false);
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.isOutsideWardrobe).toBe(true);

    rerender({ anchorClosetItemIds: ['a'] });
    expect(result.current.isOutsideWardrobe).toBe(false);
  });

  it('resets the acknowledgment when the underlying conflict changes (a different anchor)', async () => {
    getMemberIdsMock.mockResolvedValue(new Set(['a']));
    const items = [closetItem('a'), closetItem('b'), closetItem('c')];
    const { result, rerender } = renderHook(
      ({ anchorClosetItemIds }: { anchorClosetItemIds: string[] }) =>
        useAnchorWardrobeScope({ collectionId: 'w1', closetItems: items, anchorClosetItemIds }),
      { initialProps: { anchorClosetItemIds: ['b'] } },
    );
    await act(async () => {
      await Promise.resolve();
    });
    act(() => result.current.acknowledgeOutsideWardrobe());
    expect(result.current.acknowledgedOutsideWardrobe).toBe(true);

    rerender({ anchorClosetItemIds: ['c'] });
    expect(result.current.acknowledgedOutsideWardrobe).toBe(false);
  });
});

// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';

import { useCompactNav } from '@/hooks/use-compact-nav';

// Project Swiss Package 01 — the one scroll-driven visibility mechanism
// behind the compact bar on Closet, Looks and Item Detail.

const layout = (y: number, height: number) => ({ nativeEvent: { layout: { x: 0, y, width: 390, height } } }) as never;
const scroll = (y: number) => ({ nativeEvent: { contentOffset: { x: 0, y } } }) as never;

describe('useCompactNav', () => {
  it('starts hidden and ignores scrolling until the header is measured', () => {
    const { result } = renderHook(() => useCompactNav());
    expect(result.current.visible).toBe(false);
    act(() => result.current.onScroll(scroll(5000)));
    expect(result.current.visible).toBe(false);
  });

  it('flips at the bottom of the header block, including the content inset', () => {
    const { result } = renderHook(() => useCompactNav({ contentTopOffset: 16 }));
    act(() => result.current.onHeaderLayout(layout(0, 200)));
    act(() => result.current.onScroll(scroll(210)));
    expect(result.current.visible).toBe(false);
    act(() => result.current.onScroll(scroll(217)));
    expect(result.current.visible).toBe(true);
    act(() => result.current.reportOffset(0));
    expect(result.current.visible).toBe(false);
  });

  it('re-evaluates when the header changes height under a resting scroll position', () => {
    const { result } = renderHook(() => useCompactNav());
    act(() => result.current.onHeaderLayout(layout(0, 200)));
    act(() => result.current.onScroll(scroll(260)));
    expect(result.current.visible).toBe(true);
    act(() => result.current.onHeaderLayout(layout(0, 400)));
    expect(result.current.visible).toBe(false);
  });

  it('re-renders only on a crossing, not on every scroll event', () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useCompactNav();
    });
    act(() => result.current.onHeaderLayout(layout(0, 100)));
    const before = renders;
    act(() => {
      for (let y = 0; y < 90; y += 5) result.current.onScroll(scroll(y));
    });
    expect(renders).toBe(before);
    act(() => {
      for (let y = 120; y < 600; y += 5) result.current.onScroll(scroll(y));
    });
    expect(renders).toBe(before + 1);
  });

  it('reset hides immediately', () => {
    const { result } = renderHook(() => useCompactNav());
    act(() => result.current.onHeaderLayout(layout(0, 100)));
    act(() => result.current.onScroll(scroll(500)));
    expect(result.current.visible).toBe(true);
    act(() => result.current.reset());
    expect(result.current.visible).toBe(false);
  });
});

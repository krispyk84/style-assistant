// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useGenerateOutfits } from '@/components/closet/useGenerateOutfits';
import { buildGenerateOutfitsHref } from '@/lib/closet-outfits-route';
import { GENERATION_DEFAULT_LOOK_COUNT } from '@/lib/generation-commitment';

// Project Swiss Package 03 — D02 (#49, #51): Build from closet's default
// look count moves from 5 to the shared default (3). 1/3/5 stay the choices.

describe('Build from closet — D02 default look count', () => {
  it('starts at the shared default of 3, not 5', () => {
    const { result } = renderHook(() => useGenerateOutfits());
    expect(GENERATION_DEFAULT_LOOK_COUNT).toBe(3);
    expect(result.current.count).toBe(3);
  });

  it('every opening resets to the default, even after 5 was chosen last time', () => {
    const { result } = renderHook(() => useGenerateOutfits());
    act(() => result.current.open());
    act(() => result.current.setCount(5));
    act(() => result.current.close());
    act(() => result.current.open());
    expect(result.current.count).toBe(3);
  });

  it('the route builder defaults to the same constant', () => {
    expect(buildGenerateOutfitsHref('smart-casual').params.count).toBe('3');
    expect(buildGenerateOutfitsHref('smart-casual', undefined, 5).params.count).toBe('5');
  });

  it('opening and closing the configuration starts nothing and changes no scope', () => {
    const { result } = renderHook(() => useGenerateOutfits());
    act(() => result.current.open());
    act(() => result.current.close());
    expect(result.current.isOpen).toBe(false);
    expect(result.current.collectionId).toBeNull();
  });
});

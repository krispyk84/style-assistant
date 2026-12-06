import { describe, expect, it } from 'vitest';

import { resolveOutfitDetailsDestination } from '../immersive-viewer-navigation';

describe('resolveOutfitDetailsDestination', () => {
  it('dismisses (never pushes) when the current screen already shows this exact look', () => {
    const result = resolveOutfitDetailsDestination({
      lookId: 'tier-casual',
      detailHref: '/tier/casual',
      openedFromLookIds: ['tier-casual'],
    });
    expect(result).toEqual({ mode: 'dismiss' });
  });

  it('navigates to the href when opened from a thumbnail-only screen (Home/Week/Looks)', () => {
    const result = resolveOutfitDetailsDestination({
      lookId: 'req-1',
      detailHref: '/tier/casual',
      openedFromLookIds: undefined,
    });
    expect(result).toEqual({ mode: 'navigate', href: '/tier/casual' });
  });

  it('navigates to the NEW look\'s href after swiping to a different alternative while the viewer was open from a details screen', () => {
    // openedFromLookIds still lists the ORIGINAL look the screen showed —
    // the user has since swiped to a sibling alternative not in that list.
    const result = resolveOutfitDetailsDestination({
      lookId: 'req-2',
      detailHref: '/results/req-2',
      openedFromLookIds: ['req-1'],
    });
    expect(result).toEqual({ mode: 'navigate', href: '/results/req-2' });
  });

  it('dismisses when a look has neither a detailHref nor is in openedFromLookIds, rather than crashing or doing nothing visible', () => {
    const result = resolveOutfitDetailsDestination({ lookId: 'day-2024-01-01' });
    expect(result).toEqual({ mode: 'dismiss' });
  });

  it('dismisses when every look on the current multi-slot screen is listed, regardless of which one is currently showing', () => {
    const openedFromLookIds = ['req-1', 'req-2', 'req-3'];
    for (const lookId of openedFromLookIds) {
      expect(resolveOutfitDetailsDestination({ lookId, detailHref: undefined, openedFromLookIds })).toEqual({ mode: 'dismiss' });
    }
  });
});

import { describe, expect, it } from 'vitest';

import {
  COMPACT_NAV_BAR_LAYOUT,
  COMPACT_NAV_HIDE_HYSTERESIS,
  COMPACT_NAV_ROW_LAYOUT,
  COMPACT_NAV_ROW_MIN_HEIGHT,
  nextCompactNavVisible,
} from '@/lib/compact-nav';

// Project Swiss Package 01 — the compact persistent navigation shared by
// Closet (#25), Looks (#56) and Item Detail (#38). Pins the visibility rule
// and the bar's layout-critical literals without a native layout engine.

describe('nextCompactNavVisible', () => {
  it('never shows before the header has been measured', () => {
    expect(nextCompactNavVisible(false, 5000, 0)).toBe(false);
    expect(nextCompactNavVisible(true, 5000, 0)).toBe(false);
    expect(nextCompactNavVisible(false, 5000, Number.NaN)).toBe(false);
  });

  it('shows only once the offset passes the bottom of the header controls', () => {
    expect(nextCompactNavVisible(false, 0, 220)).toBe(false);
    expect(nextCompactNavVisible(false, 220, 220)).toBe(false);
    expect(nextCompactNavVisible(false, 221, 220)).toBe(true);
  });

  it('hides with hysteresis, so resting at the threshold never flickers', () => {
    expect(nextCompactNavVisible(true, 220, 220)).toBe(true);
    expect(nextCompactNavVisible(true, 220 - COMPACT_NAV_HIDE_HYSTERESIS + 1, 220)).toBe(true);
    expect(nextCompactNavVisible(true, 220 - COMPACT_NAV_HIDE_HYSTERESIS, 220)).toBe(false);
  });

  it('treats iOS rubber-band (negative) offsets as the top', () => {
    expect(nextCompactNavVisible(true, -40, 220)).toBe(false);
  });
});

describe('compact bar layout contract', () => {
  it('overlays the top of the scroll area (absolute), so showing it never reflows or moves the list', () => {
    expect(COMPACT_NAV_BAR_LAYOUT).toMatchObject({ position: 'absolute', top: 0, left: 0, right: 0 });
  });

  it('separates with a hairline, never a shadow (DESIGN.md → Surfaces: no decorative elevation)', () => {
    expect(COMPACT_NAV_BAR_LAYOUT.borderBottomWidth).toBe(1);
    const layout = COMPACT_NAV_BAR_LAYOUT as Record<string, unknown>;
    for (const key of ['shadowColor', 'shadowOpacity', 'shadowRadius', 'shadowOffset', 'elevation']) {
      expect(layout[key]).toBeUndefined();
    }
  });

  it('is one horizontal row at the 44pt touch-target floor', () => {
    expect(COMPACT_NAV_ROW_LAYOUT.flexDirection).toBe('row');
    expect(COMPACT_NAV_ROW_MIN_HEIGHT).toBe(44);
    expect(COMPACT_NAV_ROW_LAYOUT.minHeight).toBe(44);
  });
});

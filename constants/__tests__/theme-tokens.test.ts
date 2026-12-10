import { describe, expect, it } from 'vitest';

import { radius, spacing, theme } from '@/constants/theme';
import { darkTheme, lightTheme } from '@/constants/themes';

// Phase 02A: the light palette is written once (constants/theme.ts's static
// `theme.colors`) and `lightTheme.colors` derives from it. These tests keep
// that true: if someone re-inlines a light value in themes.ts, or adds a
// colour token to one palette but not the other, this fails.

describe('light palette single source of truth', () => {
  it('lightTheme.colors is identical to the static theme.colors', () => {
    expect(lightTheme.colors).toEqual(theme.colors);
  });

  it('is a copy, not a shared reference', () => {
    expect(lightTheme.colors).not.toBe(theme.colors);
  });

  it('light and dark palettes define exactly the same tokens', () => {
    expect(Object.keys(darkTheme.colors).sort()).toEqual(Object.keys(lightTheme.colors).sort());
  });

  it('both palettes share the font triad', () => {
    expect(lightTheme.fonts).toBe(theme.fonts);
    expect(darkTheme.fonts).toBe(theme.fonts);
  });
});

describe('scales match DESIGN.md', () => {
  it('radius scale is 0/6/8/16/999', () => {
    expect(radius).toEqual({ none: 0, sm: 6, md: 8, lg: 16, pill: 999 });
  });

  it('spacing scale is 6/10/16/20/28/36', () => {
    expect(spacing).toEqual({ xs: 6, sm: 10, md: 16, lg: 20, xl: 28, xxl: 36 });
  });
});

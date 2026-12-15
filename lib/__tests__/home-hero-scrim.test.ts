import { describe, expect, it } from 'vitest';

import {
  HERO_BOTTOM_SCRIM_HEIGHT,
  HERO_TEXT_REGION_HEIGHT,
  HERO_TOP_SCRIM_HEIGHT,
  LEGACY_FLAT_SCRIM_OPACITY,
  composite,
  contrastRatio,
  heroScrimOpacityAt,
} from '../home-hero-scrim';

// Project Swiss Package 06 (#1, acceptance 4): text stays readable over pale
// AND dark garments without unnecessary darkening. Proven against the
// worst case — white type over the near-white studio backdrop every outfit
// sketch is rendered on — at every point of the text region, and against
// the flat full-frame 42% scrim this replaced.

const WHITE = [255, 255, 255] as const;
const BLACK = [0, 0, 0] as const;
/** The sketches' near-white studio backdrop (the viewer canvas colour) — the palest realistic content behind the text. */
const PALE_BACKDROP = [250, 250, 248] as const;
/** A dark garment (charcoal coat). */
const DARK_GARMENT = [43, 43, 43] as const;
/** theme.colors.onImageMutedText — white at 72%. */
const MUTED_TEXT_ALPHA = 0.72;

const HERO_HEIGHTS = [440, 562, 645, 660]; // min clamp, iPhone 375pt, 430pt, max clamp

function backdropUnderScrim(content: readonly [number, number, number], opacity: number) {
  return composite(BLACK, opacity, content);
}

describe('Home hero scrim — legibility (#1)', () => {
  it('reaches full strength before the overlay text begins', () => {
    expect(HERO_BOTTOM_SCRIM_HEIGHT).toBeGreaterThan(HERO_TEXT_REGION_HEIGHT);
    // The ramp's top stop (offset 0.3) sits above the text region's top edge.
    expect(HERO_BOTTOM_SCRIM_HEIGHT * 0.7).toBeGreaterThanOrEqual(HERO_TEXT_REGION_HEIGHT);
  });

  it('white title/body type clears WCAG AA (4.5:1) over a pale backdrop everywhere in the text region', () => {
    for (const height of HERO_HEIGHTS) {
      for (let d = 0; d <= HERO_TEXT_REGION_HEIGHT; d += 5) {
        const backdrop = backdropUnderScrim(PALE_BACKDROP, heroScrimOpacityAt(d, height));
        expect(contrastRatio(WHITE, backdrop)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('muted metadata reads better than it did under the old flat scrim, at every text-region point', () => {
    const legacyBackdrop = backdropUnderScrim(PALE_BACKDROP, LEGACY_FLAT_SCRIM_OPACITY);
    const legacyContrast = contrastRatio(composite(WHITE, MUTED_TEXT_ALPHA, legacyBackdrop), legacyBackdrop);
    for (let d = 0; d <= HERO_TEXT_REGION_HEIGHT; d += 5) {
      const backdrop = backdropUnderScrim(PALE_BACKDROP, heroScrimOpacityAt(d, 562));
      const contrast = contrastRatio(composite(WHITE, MUTED_TEXT_ALPHA, backdrop), backdrop);
      expect(contrast).toBeGreaterThan(legacyContrast);
    }
  });

  it('dark garments stay readable too (contrast only rises as content darkens)', () => {
    for (let d = 0; d <= HERO_TEXT_REGION_HEIGHT; d += 5) {
      const backdrop = backdropUnderScrim(DARK_GARMENT, heroScrimOpacityAt(d, 562));
      expect(contrastRatio(WHITE, backdrop)).toBeGreaterThanOrEqual(7);
    }
  });
});

describe('Home hero scrim — no unnecessary darkening (#1)', () => {
  it('leaves the middle of the figure completely undarkened at every real hero height', () => {
    for (const height of HERO_HEIGHTS) {
      for (let d = HERO_BOTTOM_SCRIM_HEIGHT + 1; d < height - HERO_TOP_SCRIM_HEIGHT; d += 1) {
        expect(heroScrimOpacityAt(d, height)).toBe(0);
      }
    }
  });

  it('darkens the frame less in total than the flat 42% wash it replaced, at every phone hero height', () => {
    // The 440pt clamp floor is only reached below a ~293pt-wide window (hero
    // height = width × 1.5) — no supported iPhone — so it is excluded here;
    // legibility above is still proven at that floor.
    for (const height of HERO_HEIGHTS.filter((h) => h > 440)) {
      let total = 0;
      for (let d = 0; d < height; d += 1) total += heroScrimOpacityAt(d, height);
      expect(total).toBeLessThan(LEGACY_FLAT_SCRIM_OPACITY * height);
    }
  });

  it('the top band stays light — position dots only, never a second heavy wash', () => {
    expect(heroScrimOpacityAt(562, 562)).toBeLessThanOrEqual(0.35);
    expect(heroScrimOpacityAt(562 - HERO_TOP_SCRIM_HEIGHT, 562)).toBe(0);
  });
});

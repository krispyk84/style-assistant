import { describe, expect, it } from 'vitest';

import {
  computeDisplayBoxRect,
  estimateFooterHeightFallback,
  estimateHeaderHeightFallback,
} from '@/lib/immersive-viewer-layout';

// ── Regression coverage for the Immersive Outfit Viewer's layout math ──────
//
// Protects the exact bug this file was extracted to fix: top controls
// positioned under the status bar/Dynamic Island because the chrome's
// padding never accounted for the real safe-area inset. These are
// representative iPhone safe-area insets (not simulator-specific guesses):
// a Dynamic Island device (~59pt top / 34pt bottom), a notch device
// (~47pt / 34pt), and a Home-button device with no notch (~20pt / 0pt).

const DYNAMIC_ISLAND_INSETS = { top: 59, bottom: 34 };
const NOTCH_INSETS = { top: 47, bottom: 34 };
const HOME_BUTTON_INSETS = { top: 20, bottom: 0 };

describe('computeDisplayBoxRect', () => {
  const fullWidth = 393;
  const fullHeight = 852;

  it('at chromeProgress=1 (chrome visible), sits exactly between the header and footer -- never under the status bar/Dynamic Island', () => {
    const canvasTop = estimateHeaderHeightFallback(DYNAMIC_ISLAND_INSETS.top); // includes the real top inset
    const canvasBottomInset = estimateFooterHeightFallback(DYNAMIC_ISLAND_INSETS.bottom);

    const rect = computeDisplayBoxRect({ chromeProgress: 1, fullWidth, fullHeight, canvasTop, canvasBottomInset });

    expect(rect.top).toBe(canvasTop);
    expect(rect.top).toBeGreaterThanOrEqual(DYNAMIC_ISLAND_INSETS.top); // never starts above the real safe-area top inset
    expect(rect.height).toBe(fullHeight - canvasTop - canvasBottomInset);
    expect(rect.top + rect.height).toBeLessThanOrEqual(fullHeight - DYNAMIC_ISLAND_INSETS.bottom); // never extends into the home-indicator inset
  });

  it('at chromeProgress=0 (chrome hidden), fills the entire page', () => {
    const rect = computeDisplayBoxRect({
      chromeProgress: 0,
      fullWidth,
      fullHeight,
      canvasTop: estimateHeaderHeightFallback(DYNAMIC_ISLAND_INSETS.top),
      canvasBottomInset: estimateFooterHeightFallback(DYNAMIC_ISLAND_INSETS.bottom),
    });

    expect(rect.top).toBe(0);
    expect(rect.height).toBe(fullHeight);
    expect(rect.width).toBe(fullWidth);
  });

  it('never changes width between chrome-visible and chrome-hidden -- header/footer are full-width rows, not side rails', () => {
    const canvasTop = estimateHeaderHeightFallback(NOTCH_INSETS.top);
    const canvasBottomInset = estimateFooterHeightFallback(NOTCH_INSETS.bottom);
    const visible = computeDisplayBoxRect({ chromeProgress: 1, fullWidth, fullHeight, canvasTop, canvasBottomInset });
    const hidden = computeDisplayBoxRect({ chromeProgress: 0, fullWidth, fullHeight, canvasTop, canvasBottomInset });

    expect(visible.width).toBe(fullWidth);
    expect(hidden.width).toBe(fullWidth);
  });

  it('interpolates smoothly and monotonically between the two end states (no overshoot/jump mid-transition)', () => {
    const canvasTop = estimateHeaderHeightFallback(DYNAMIC_ISLAND_INSETS.top);
    const canvasBottomInset = estimateFooterHeightFallback(DYNAMIC_ISLAND_INSETS.bottom);
    const samples = [0, 0.25, 0.5, 0.75, 1].map((chromeProgress) =>
      computeDisplayBoxRect({ chromeProgress, fullWidth, fullHeight, canvasTop, canvasBottomInset }),
    );

    for (let i = 1; i < samples.length; i++) {
      expect(samples[i]!.top).toBeGreaterThanOrEqual(samples[i - 1]!.top);
      expect(samples[i]!.height).toBeLessThanOrEqual(samples[i - 1]!.height);
    }
  });

  it('holds the same top/home-indicator guarantee across different safe-area configurations (notch and Home-button devices)', () => {
    for (const insets of [NOTCH_INSETS, HOME_BUTTON_INSETS]) {
      const canvasTop = estimateHeaderHeightFallback(insets.top);
      const canvasBottomInset = estimateFooterHeightFallback(insets.bottom);
      const rect = computeDisplayBoxRect({ chromeProgress: 1, fullWidth, fullHeight, canvasTop, canvasBottomInset });

      expect(rect.top).toBeGreaterThanOrEqual(insets.top);
      expect(rect.top + rect.height).toBeLessThanOrEqual(fullHeight - insets.bottom);
    }
  });
});

describe('header/footer fallback height estimates', () => {
  it('always clear the real safe-area inset, for every representative device', () => {
    for (const insets of [DYNAMIC_ISLAND_INSETS, NOTCH_INSETS, HOME_BUTTON_INSETS]) {
      expect(estimateHeaderHeightFallback(insets.top)).toBeGreaterThan(insets.top);
      expect(estimateFooterHeightFallback(insets.bottom)).toBeGreaterThan(insets.bottom);
    }
  });
});

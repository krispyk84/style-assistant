// ── Immersive Outfit Viewer's layout math ───────────────────────────────────
//
// Pure, framework-free functions shared by the real component
// (components/ui/zoomable-image.tsx, components/ui/immersive-outfit-viewer.tsx)
// and this file's own regression tests. Full React Native component
// rendering isn't supported under this project's vitest setup (react-native's
// real source can't be transformed by it — see e.g.
// app/results/__tests__/MultiLookResults.characterization.test.tsx's own
// header comment), so the actual safe-area/layout arithmetic is extracted
// here specifically so it CAN be regression-tested directly, rather than
// left unverifiable inside JSX.
//
// `computeDisplayBoxRect` carries the `'worklet'` directive so it can be
// called from inside a Reanimated `useAnimatedStyle` factory (the real
// component calls it on the UI thread, once per frame of the chrome-toggle
// transition) — Reanimated's babel plugin only allows a worklet to call
// another function that is itself already marked as a worklet.

export type DisplayBoxRect = { top: number; left: number; width: number; height: number };

/**
 * The illustration's "display box" at a given point in the chrome-visible
 * <-> chrome-hidden transition. `chromeProgress` is 0 (chrome hidden, the
 * box fills the full page) to 1 (chrome visible, the box sits exactly
 * between the header and footer). Width never changes — the header/footer
 * are full-width rows, not side rails — only top/height move.
 */
export function computeDisplayBoxRect(params: {
  chromeProgress: number;
  fullWidth: number;
  fullHeight: number;
  canvasTop: number;
  canvasBottomInset: number;
}): DisplayBoxRect {
  'worklet';
  const { chromeProgress, fullWidth, fullHeight, canvasTop, canvasBottomInset } = params;
  const top = chromeProgress * canvasTop;
  const height = fullHeight - chromeProgress * (canvasTop + canvasBottomInset);
  return { top, left: 0, width: fullWidth, height };
}

/** First-frame header height estimate, before onLayout reports the real measurement — never used once a real measurement lands. */
export function estimateHeaderHeightFallback(safeAreaInsetTop: number): number {
  return safeAreaInsetTop + 8 + 44;
}

/** First-frame footer height estimate, before onLayout reports the real measurement — never used once a real measurement lands. */
export function estimateFooterHeightFallback(safeAreaInsetBottom: number): number {
  return safeAreaInsetBottom + 64;
}

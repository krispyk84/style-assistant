// Pure decisions + layout-critical style constants for the compact
// persistent navigation bar (Project Swiss Package 01 — findings #25 Closet,
// #56 Looks, #38 Item Detail). One cross-screen pattern, not three bespoke
// hacks: the large editorial header scrolls away with the content exactly
// as before, and once its controls have left the viewport a compact bar
// fades in at the top carrying only the surface's essential controls. The
// oversized header itself is never pinned.
//
// Dependency-free (no react-native import) so the visibility rule and the
// bar's layout contract are unit-testable without a native layout engine —
// the same literal-pinning approach as components/cards/week-row-styles.ts.

/**
 * Scroll distance (pt) the offset must fall back BELOW the threshold before
 * a visible bar hides again. Without it, a scroll that rests right at the
 * threshold (or iOS rubber-banding across it) would flicker the bar on and
 * off every frame.
 */
export const COMPACT_NAV_HIDE_HYSTERESIS = 8;

/**
 * Should the compact bar be visible for this scroll offset?
 *
 * `threshold` is the content offset at which the expanded header's controls
 * have scrolled out of view (the bottom edge of the header block, measured
 * on layout). Until it has been measured (`threshold <= 0`) the bar never
 * shows — an unmeasured header must not produce a bar on top of a header
 * that is still fully on screen.
 */
export function nextCompactNavVisible(currentlyVisible: boolean, offsetY: number, threshold: number): boolean {
  if (!(threshold > 0)) return false;
  if (currentlyVisible) return offsetY > threshold - COMPACT_NAV_HIDE_HYSTERESIS;
  return offsetY > threshold;
}

/** The bar's single content row: the 44pt touch-target floor. */
export const COMPACT_NAV_ROW_MIN_HEIGHT = 44;

/**
 * The bar's layout contract. Absolutely positioned over the top of the
 * scroll area (so showing/hiding it never reflows the list underneath and
 * can never move the user's scroll position), a hairline bottom rule to
 * separate it from the content scrolling beneath — and deliberately NO
 * shadow/elevation: DESIGN.md → Surfaces rules out decorative elevation,
 * and the opaque background + hairline already do the separating.
 * Colours are applied by the component from the live theme.
 */
export const COMPACT_NAV_BAR_LAYOUT = {
  position: 'absolute',
  top: 0,
  left: 0,
  right: 0,
  borderBottomWidth: 1,
} as const;

/** The bar's inner content row: one horizontal row, controls vertically centred. */
export const COMPACT_NAV_ROW_LAYOUT = {
  alignItems: 'center',
  flexDirection: 'row',
  minHeight: COMPACT_NAV_ROW_MIN_HEIGHT,
} as const;

/** Upward travel (pt) of the bar's entrance — it settles down into place as it fades in, and lifts away as it fades out. */
export const COMPACT_NAV_ENTER_OFFSET = 6;

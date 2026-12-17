// Home hero legibility scrim — Project Swiss Package 06 (#1).
//
// The hero used to sit under one flat `imageScrim` (black at 42%) covering
// the WHOLE illustration — the head, torso and fabric detail were muted as
// much as the strip behind the text that actually needed contrast. DESIGN.md
// allows exactly one gradient: "a functional legibility scrim under text over
// imagery". This module is that scrim's geometry, kept pure (no React Native
// import) so its legibility guarantee is unit-tested, not eyeballed:
//
//   - a bottom scrim, transparent at its top edge, reaching full strength
//     before the overlay text begins (the text block — context lines, a
//     two-line display title, the action row — occupies at most
//     HERO_TEXT_REGION_HEIGHT from the hero's bottom edge);
//   - a short top scrim behind the carousel position dots only;
//   - nothing at all over the middle of the figure.
//
// Readability is guaranteed against the worst case — the near-white studio
// backdrop every outfit sketch is rendered on (a pale garment over a pale
// backdrop). Dark garments only ever increase contrast under white type.

export type ScrimStop = {
  /** 0 = the scrim region's edge farthest from the hero edge, 1 = the hero edge itself. */
  offset: number;
  /** Opacity of `theme.colors.heroScrimInk` at this stop. */
  opacity: number;
};

/**
 * Height of the overlay text block, measured from the hero's bottom edge:
 * the action row (48pt + 20pt bottom padding), the title block's own
 * padding (20pt top + 20pt bottom), the date/weather line (~16pt), a
 * two-line `editorialDisplay` title (2 × 44pt), the context line (up to
 * two ~16pt lines) and the gaps between them — ≈ 262pt, rounded up.
 */
export const HERO_TEXT_REGION_HEIGHT = 270;

/** Total height of the bottom scrim — the text region plus a soft ramp above it. */
export const HERO_BOTTOM_SCRIM_HEIGHT = 390;

/**
 * Full strength is reached at offset 0.3 (273pt above the hero's bottom
 * edge) — above the text region's top. Project Swiss Round 3
 * visual-regression pass: peak opacities lowered (0.55/0.66 -> 0.54/0.62)
 * after screenshot evidence showed the lower third of the outfit (trouser
 * hems, shoes) reading as unnecessarily darkened even though no text
 * renders that low. This is a real but modest reduction, not a dramatic
 * one: the WCAG AA guarantee (test below) against the palest realistic
 * backdrop at the text region's own weakest point needs >=~0.525 here —
 * there is genuinely little headroom to go lower without weakening actual
 * text legibility, which this pass does not do.
 */
export const HERO_BOTTOM_SCRIM_STOPS: readonly ScrimStop[] = [
  { offset: 0, opacity: 0 },
  { offset: 0.3, opacity: 0.54 },
  { offset: 1, opacity: 0.62 },
];

/** Short top scrim behind the carousel's position dots (6pt dots, 16pt from the top edge). */
export const HERO_TOP_SCRIM_HEIGHT = 64;

export const HERO_TOP_SCRIM_STOPS: readonly ScrimStop[] = [
  { offset: 0, opacity: 0 },
  { offset: 1, opacity: 0.35 },
];

/** The flat full-frame scrim this replaces — kept only as the regression baseline for tests. */
export const LEGACY_FLAT_SCRIM_OPACITY = 0.42;

function opacityAlongStops(stops: readonly ScrimStop[], offset: number): number {
  if (offset <= stops[0]!.offset) return stops[0]!.opacity;
  for (let i = 1; i < stops.length; i += 1) {
    const previous = stops[i - 1]!;
    const next = stops[i]!;
    if (offset <= next.offset) {
      const t = (offset - previous.offset) / (next.offset - previous.offset);
      return previous.opacity + t * (next.opacity - previous.opacity);
    }
  }
  return stops[stops.length - 1]!.opacity;
}

/**
 * Combined scrim opacity at a point `distanceFromBottom` points above the
 * hero's bottom edge, for a hero `heroHeight` points tall. The two scrims
 * never overlap at any real hero height (min 440pt > 360 + 64).
 */
export function heroScrimOpacityAt(distanceFromBottom: number, heroHeight: number): number {
  let opacity = 0;
  if (distanceFromBottom <= HERO_BOTTOM_SCRIM_HEIGHT) {
    opacity = Math.max(opacity, opacityAlongStops(HERO_BOTTOM_SCRIM_STOPS, 1 - distanceFromBottom / HERO_BOTTOM_SCRIM_HEIGHT));
  }
  const distanceFromTop = heroHeight - distanceFromBottom;
  if (distanceFromTop <= HERO_TOP_SCRIM_HEIGHT) {
    opacity = Math.max(opacity, opacityAlongStops(HERO_TOP_SCRIM_STOPS, 1 - distanceFromTop / HERO_TOP_SCRIM_HEIGHT));
  }
  return opacity;
}

// ── WCAG contrast helpers (test support, also documents the guarantee) ──────

type Rgb = readonly [number, number, number];

function channelLuminance(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance([r, g, b]: Rgb): number {
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** `top` at `alpha` composited over `bottom` (straight alpha, sRGB space — how the renderer blends). */
export function composite(top: Rgb, alpha: number, bottom: Rgb): Rgb {
  return [0, 1, 2].map((i) => top[i]! * alpha + bottom[i]! * (1 - alpha)) as unknown as Rgb;
}

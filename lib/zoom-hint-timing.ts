// ── Pinch-to-zoom gesture-hint timeline — pure constants ────────────────────
//
// Extracted from components/ui/zoom-hint-overlay.tsx specifically so the
// composed timeline can be regression-tested directly: that component
// imports react-native-reanimated/react-native-svg, which (like every other
// real React Native UI component in this project) can't be rendered under
// this project's vitest setup — see lib/immersive-viewer-layout.ts's own
// header comment for the same constraint on the Immersive Viewer's layout
// math. DESIGN.md's "Immersive Outfit Viewer" → "Gesture discoverability"
// section is the source of truth for these values.

export const ZOOM_HINT_FADE_IN_MS = 200;
export const ZOOM_HINT_TRAVEL_MS = 650;
export const ZOOM_HINT_HOLD_MS = 150;
export const ZOOM_HINT_FADE_OUT_MS = 500;

/** The early fade when a real gesture begins mid-hint — quicker than the
 *  scheduled fade-out so the hint gets out of the gesture's way. */
export const ZOOM_HINT_CANCEL_FADE_MS = 200;

/** Exactly 1.5s total — the spec's "approximately 1.5 seconds." */
export const ZOOM_HINT_TOTAL_DURATION_MS =
  ZOOM_HINT_FADE_IN_MS + ZOOM_HINT_TRAVEL_MS + ZOOM_HINT_HOLD_MS + ZOOM_HINT_FADE_OUT_MS;

export const ZOOM_HINT_REDUCED_MOTION_FADE_IN_MS = 180;
export const ZOOM_HINT_REDUCED_MOTION_HOLD_MS = 250;
export const ZOOM_HINT_REDUCED_MOTION_FADE_OUT_MS = 400;

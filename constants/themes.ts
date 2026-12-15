import type { Theme } from '@react-navigation/native';

import { FONTS, fontFamilies, theme } from './theme';

export type AppTheme = {
  dark: boolean;
  colors: {
    background: string;
    surface: string;
    subtleSurface: string;
    card: string;
    border: string;
    text: string;
    mutedText: string;
    subtleText: string;
    accent: string;
    inverseText: string;
    danger: string;
    dangerSurface: string;
    overlay: string;
    /** Swiss Vermilion -- Vesture's one signature brand color (DESIGN.md's "Signature accent color" section). A punctuation mark, not a theme: the wordmark's final period and a small number of deliberate functional accents (active filter underline, today's date). Never a background/surface/button fill, and never confused with `danger` (semantic error color) despite both being in the red family. */
    brandAccent: string;
    /** Immersive Outfit Viewer canvas -- see constants/theme.ts's header comment. Deliberately light in both appearances, independent of the surrounding app theme. */
    viewerCanvas: string;
    /** On-image chrome -- Home's hero. Fixed values, identical in both appearances; see constants/theme.ts. */
    onImageText: string;
    onImageMutedText: string;
    onImageInk: string;
    onImageBorder: string;
    imageScrim: string;
    heroScrimInk: string;
    onImageCanvas: string;
  };
  fonts: {
    sans: string;
    sansMedium: string;
    serif: string;
  };
};

// Switzer -- see constants/theme.ts for the full rationale and the
// per-weight `fontFamilies` tokens new code should prefer. This triad is
// re-exported through AppTheme/buildNavTheme for the ~170 existing call
// sites that read `theme.fonts.sans` / `sansMedium` / `serif` via
// useTheme() rather than the static import.
export { FONTS };

// Vesture Editorial Redesign -- see DESIGN.md. Monochromatic chrome by
// design: `accent` is intentionally equal to `text` (near-black / near-
// white), not a brand color -- every "accent" surface in the app (active
// tab, primary button fill, links) stays a neutral ink color, never a
// color statement. `danger` is the semantic exception (errors/destructive
// actions only). `brandAccent` (Swiss Vermilion) is a second, deliberately
// separate exception -- Vesture's signature color, reserved for the
// wordmark's period and a handful of precise functional accents, never
// for chrome, buttons, or backgrounds. The chosen dark-mode value is a
// touch lighter/warmer than the light-mode value for contrast against a
// near-black background, following the same light/dark `danger` pattern.

// The light palette is defined ONCE, in constants/theme.ts's static `theme`
// (which ~45 files import directly). `lightTheme` derives from it rather than
// restating the values, so the two can't drift. A spread copy, not a shared
// reference, so nothing that mutates one theme object can touch the other.
// constants/__tests__/theme-tokens.test.ts pins the equality and the
// light/dark key parity.
export const lightTheme: AppTheme = {
  dark: false,
  colors: { ...theme.colors },
  fonts: FONTS,
};

export const darkTheme: AppTheme = {
  dark: true,
  colors: {
    background: '#000000',
    surface: '#121212',
    subtleSurface: '#1C1C1E',
    card: '#121212',
    border: '#2C2C2E',
    text: '#F5F5F7',
    mutedText: '#98989D',
    subtleText: '#636366',
    accent: '#F5F5F7',
    inverseText: '#000000',
    danger: '#FF453A',
    dangerSurface: '#3A1210',
    overlay: 'rgba(0, 0, 0, 0.7)',
    // Lightened ~8% over the light-mode value -- #C83B32 at full saturation
    // reads slightly muddy against a near-black background; this keeps the
    // same hue/character while clearing a comfortable contrast margin.
    brandAccent: '#D9534A',
    // Not the dark-mode-adjusted token the rest of this palette uses --
    // deliberately the SAME light neutral as lightTheme's. The viewer's
    // canvas art-directs against the illustration's own near-white
    // background in both appearances (DESIGN.md's Immersive Outfit Viewer
    // section), not against the surrounding app chrome's dark/light mode.
    viewerCanvas: '#FAFAF8',
    // On-image chrome (Home's hero) -- same fixed values as the light
    // palette, for the same reason as viewerCanvas: the hero scrim makes
    // the backdrop dark in both appearances.
    onImageText: '#FFFFFF',
    onImageMutedText: 'rgba(255, 255, 255, 0.72)',
    onImageInk: '#1C1C1E',
    onImageBorder: 'rgba(255, 255, 255, 0.5)',
    imageScrim: 'rgba(0, 0, 0, 0.42)',
    heroScrimInk: '#000000',
    onImageCanvas: '#1C1C1E',
  },
  fonts: FONTS,
};

export function buildNavTheme(appTheme: AppTheme): Theme {
  return {
    dark: appTheme.dark,
    colors: {
      primary: appTheme.colors.accent,
      background: appTheme.colors.background,
      card: appTheme.colors.surface,
      text: appTheme.colors.text,
      border: appTheme.colors.border,
      notification: appTheme.colors.accent,
    },
    // React Navigation's `Theme.fonts` type requires a `fontWeight` on each
    // entry -- the one sanctioned place a weight sits beside a Switzer family.
    // Each weight matches its family's own face exactly, so RN's
    // closest-weight-in-family lookup resolves to that same file (no
    // synthesis, no face swap). `bold` names Semibold explicitly rather than
    // borrowing `FONTS.sansMedium` (now Medium).
    fonts: {
      regular: { fontFamily: FONTS.sans, fontWeight: '400' },
      medium: { fontFamily: fontFamilies.medium, fontWeight: '500' },
      bold: { fontFamily: fontFamilies.semibold, fontWeight: '600' },
      heavy: { fontFamily: fontFamilies.bold, fontWeight: '700' },
    },
  };
}

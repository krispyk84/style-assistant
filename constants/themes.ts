import type { Theme } from '@react-navigation/native';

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
  };
  fonts: {
    sans: string;
    sansMedium: string;
    serif: string;
  };
};

// Native iOS system font ('System' is React Native's special-cased alias
// for San Francisco on iOS / Roboto on Android) -- see DESIGN.md "Why no
// custom typeface" for the rationale. `serif` is kept as a key (not
// removed) only because AppTheme/buildNavTheme's shape is consumed in a
// few places expecting it to exist -- it now points at the same system
// font as everything else, not a distinct display face. Weight is carried
// by a separate `fontWeight` style property wherever these are used
// (React Native has no way to bake weight into the 'System' family string
// itself) -- see components/ui/app-text.tsx's variantStyles for the
// canonical weight pairing per token.
const FONTS = {
  sans: 'System',
  sansMedium: 'System',
  serif: 'System',
} as const;

// Vesture Editorial Redesign -- see DESIGN.md. Monochromatic chrome by
// design: `accent` is intentionally equal to `text` (near-black / near-
// white), not a brand color -- every "accent" surface in the app (active
// tab, primary button fill, links) becomes a neutral ink color rather
// than a color statement. The only remaining color in the interface is
// `danger` (semantic, errors/destructive actions only) and whatever real
// photography/garment color appears in content -- the chrome itself
// carries none.

export const lightTheme: AppTheme = {
  dark: false,
  colors: {
    background: '#FFFFFF',
    surface: '#FFFFFF',
    subtleSurface: '#F7F7F7',
    card: '#FFFFFF',
    border: '#E5E5EA',
    text: '#1C1C1E',
    mutedText: '#6E6E73',
    subtleText: '#8E8E93',
    accent: '#1C1C1E',
    inverseText: '#FFFFFF',
    danger: '#FF3B30',
    dangerSurface: '#FFF1F0',
    overlay: 'rgba(0, 0, 0, 0.5)',
  },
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
    fonts: {
      regular: { fontFamily: FONTS.sans, fontWeight: '400' },
      medium: { fontFamily: FONTS.sansMedium, fontWeight: '500' },
      bold: { fontFamily: FONTS.sansMedium, fontWeight: '600' },
      heavy: { fontFamily: FONTS.serif, fontWeight: '700' },
    },
  };
}

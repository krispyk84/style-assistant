import type { Theme } from '@react-navigation/native';

// Kept in sync with constants/themes.ts lightTheme — this static object is
// the default for components that don't call useTheme() (see CLAUDE.md
// "Static theme" convention), so it always renders light regardless of the
// user's dark-mode preference. Both files must be updated together.
//
// Vesture Editorial Redesign (see DESIGN.md): monochromatic chrome, native
// system typography, a real border-radius scale. `accent` intentionally
// equals `text` -- see themes.ts's header comment for why.
export const theme = {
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
  fonts: {
    sans: 'System',
    sansMedium: 'System',
    serif: 'System',
  },
} as const;

export const spacing = {
  xs: 6,
  sm: 10,
  md: 16,
  lg: 20,
  xl: 28,
  xxl: 36,
} as const;

// New: DESIGN.md's radius scale. Existing components still carry their
// original ad-hoc literal radius values (not retroactively changed by
// adding this export) -- migrating them to this scale is an incremental
// per-screen follow-up, not a one-shot rename. `pill` is for genuine pill
// shapes (buttons, chips, tags); `none` is reserved for full-bleed/edge-
// to-edge imagery that should never carry a corner radius.
export const radius = {
  none: 0,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 999,
} as const;

export const navTheme: Theme = {
  dark: false,
  colors: {
    primary: theme.colors.accent,
    background: theme.colors.background,
    card: theme.colors.surface,
    text: theme.colors.text,
    border: theme.colors.border,
    notification: theme.colors.accent,
  },
  fonts: {
    regular: {
      fontFamily: theme.fonts.sans,
      fontWeight: '400',
    },
    medium: {
      fontFamily: theme.fonts.sansMedium,
      fontWeight: '500',
    },
    bold: {
      fontFamily: theme.fonts.sansMedium,
      fontWeight: '600',
    },
    heavy: {
      fontFamily: theme.fonts.serif,
      fontWeight: '700',
    },
  },
};

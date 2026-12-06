// Switzer -- Vesture's official typeface (DESIGN.md's Typography section).
// Each weight is its own static font file (assets/fonts/switzer/),
// registered natively via the expo-font config plugin (app.config.ts) so
// every weight is embedded in the app binary and available before the JS
// bundle even runs -- no async loading gate, no flash of the wrong font on
// startup. These strings are the files' actual embedded PostScript names
// (verified with fontTools, see assets/fonts/switzer/README.md), not
// filenames -- React Native's fontFamily must match them exactly, and
// weight is never synthesized via fontWeight on top of them (unreliable
// for custom fonts) -- pick the right family for the weight you want.
export const fontFamilies = {
  light: 'Switzer-Light',
  regular: 'Switzer-Regular',
  italic: 'Switzer-Italic',
  medium: 'Switzer-Medium',
  semibold: 'Switzer-Semibold',
  bold: 'Switzer-Bold',
} as const;

// Legacy triad -- kept because ~170 existing call sites reference
// `theme.fonts.sans` / `sansMedium` / `serif` directly alongside an
// explicit numeric fontWeight. Every one of those call sites already pairs
// `sans` with fontWeight '400' and `sansMedium` with fontWeight '600'
// (confirmed via a full-repo grep before this migration), so repointing
// these three names at the matching real Switzer file renders every one of
// them at the correct weight with zero other edits required. `serif` --
// the old "distinct display face" slot -- now points at Light, matching
// DESIGN.md's "Light selectively for large editorial headings." New code
// should reference `fontFamilies` directly instead of this triad.
export const FONTS = {
  sans: fontFamilies.regular,
  sansMedium: fontFamilies.semibold,
  serif: fontFamilies.light,
} as const;

// Kept in sync with constants/themes.ts lightTheme — this static object is
// the default for components that don't call useTheme() (see CLAUDE.md
// "Static theme" convention), so it always renders light regardless of the
// user's dark-mode preference. Both files must be updated together.
//
// Vesture Editorial Redesign (see DESIGN.md): monochromatic chrome, Switzer
// typography, a real border-radius scale. `accent` intentionally equals
// `text` -- see themes.ts's header comment for why.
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
    // Swiss Vermilion -- see constants/themes.ts's header comment and
    // DESIGN.md's "Signature accent color" section. A punctuation mark
    // (the wordmark's period, a handful of precise functional accents),
    // never chrome, never a button fill, never confused with `danger`.
    brandAccent: '#C83B32',
  },
  fonts: FONTS,
} as const;

export const spacing = {
  xs: 6,
  sm: 10,
  md: 16,
  lg: 20,
  xl: 28,
  xxl: 36,
} as const;

// DESIGN.md's radius scale -- Swiss Editorial refinement pass. `sm` is the
// standard for ordinary controls (buttons, inputs, segmented controls);
// `md` for garment thumbnails and large editorial imagery; `lg` is reserved
// for sheets and the rare genuinely-prominent panel; `pill` is reserved for
// genuine pill shapes (chips/tags, the central Create button) -- not for
// ordinary buttons. `none` is for full-bleed/edge-to-edge imagery that
// should never carry a corner radius. There is no `xl`: per DESIGN.md's
// "question whether each card needs to exist" rule, nothing should need a
// bigger rounded panel than `lg`.
export const radius = {
  none: 0,
  sm: 6,
  md: 8,
  lg: 16,
  pill: 999,
} as const;

// Shared typography primitives for the two custom-rendered text roles
// that don't go through AppText (buttons render a raw `Text` so their
// label can share a Pressable's hit area; native tab bar labels are
// configured via a plain style object, not a component) -- see
// components/ui/app-text.tsx for every other role. Button and Navigation
// values are per DESIGN.md's typography spec; color is applied by the
// caller (it varies by button variant / active state), not baked in here.
export const typography = {
  button: {
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    lineHeight: 20,
  },
  navigation: {
    fontFamily: fontFamilies.medium,
    fontSize: 11,
    lineHeight: 15,
  },
} as const;


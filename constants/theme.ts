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

// Legacy triad -- kept because ~160 existing call sites still reference
// `theme.fonts.sans` / `sansMedium` / `serif` directly. Each name points at
// the Switzer file its name says: `sansMedium` is Switzer-Medium (it pointed
// at Semibold until Phase 02A -- see docs/phase-02a-audit.md §5). `serif`,
// the old "distinct display face" slot, points at Light, matching DESIGN.md's
// "Light selectively for large editorial headings."
//
// No call site may layer `fontWeight` on top of these (or any
// `fontFamilies` value). On React Native iOS, `fontWeight` is NOT a no-op
// for a custom font: RN loads the named face, switches to its family
// ("Switzer"), then picks the face in that family closest to the requested
// weight -- so `sansMedium` + `fontWeight: '600'` renders Semibold whatever
// `sansMedium` points at. Repointing this constant was therefore only safe
// together with removing the 130 `fontWeight: '600'` pairs that used to sit
// on it (done in the same Phase 02A change). Anything that genuinely needs
// Semibold (a score, a price) names `fontFamilies.semibold` explicitly.
//
// New code should use an AppText role (components/ui/app-text.tsx) or
// `fontFamilies` directly, never this triad.
export const FONTS = {
  sans: fontFamilies.regular,
  sansMedium: fontFamilies.medium,
  serif: fontFamilies.light,
} as const;

// The single source of truth for the LIGHT palette. constants/themes.ts's
// `lightTheme.colors` is derived from this object (Phase 02A), so a light
// colour changes here and only here. This static object is also the default
// for components that don't call useTheme() (see CLAUDE.md "Static theme"
// convention), so it always renders light regardless of the user's
// dark-mode preference. Dark values live in themes.ts's `darkTheme`.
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
    // Project Swiss ER01: darkened from #6E6E73 (5.07:1 against white — AA's
    // 4.5:1 floor with almost no headroom) to a value that clears it
    // comfortably. subtleText is intentionally left as-is: it's reserved for
    // genuinely decorative/tertiary chrome now that every informative
    // caption that used to read tone="subtle" (closet-match provenance,
    // availability, account/cost info) was reclassified to tone="muted"
    // instead of redefining subtleText's own meaning (see DESIGN.md's
    // Accessibility section: the AA floor applies to real information, not
    // decoration).
    mutedText: '#656569',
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
    // Immersive Outfit Viewer's canvas -- DESIGN.md's "Immersive Outfit
    // Viewer" section. The Editorial Realism illustrations are rendered on
    // a near-white studio background; this is a deliberately light neutral
    // in BOTH appearances (not inverted/darkened to match dark mode's
    // normal chrome) so the illustration's own background reads as a
    // continuation of the canvas rather than a sharp-edged rectangle
    // floating in a void. Chrome atop it (close/menu/favourite) uses a
    // fixed dark translucent scrim regardless of app theme, since it needs
    // to stay legible against this light canvas either way -- see
    // components/ui/immersive-outfit-viewer.tsx.
    viewerCanvas: '#FAFAF8',
    // On-image chrome -- Home's full-bleed hero (and any later surface
    // that sets type/controls directly on a darkened photograph). The hero
    // scrim makes the backdrop predictably dark in BOTH appearances, so
    // these are deliberately the SAME fixed values in light and dark --
    // the theme-relative `inverseText`/`text` pair inverts the wrong way
    // here (dark mode rendered black title text on a dark photo). Same
    // precedent as `viewerCanvas` above and the viewer's own fixed chrome
    // colours. Added by the 02B Home pilot; DESIGN.md's Color table lists
    // them.
    /** Fixed white -- titles, primary on-image button fill, labels on a dark photo. */
    onImageText: '#FFFFFF',
    /** Fixed white at 72% -- supporting copy and metadata over a dark photo. */
    onImageMutedText: 'rgba(255, 255, 255, 0.72)',
    /** Fixed ink -- labels sitting on a white on-image fill (e.g. "Wear this"). */
    onImageInk: '#1C1C1E',
    /** Fixed white at 50% -- hairline borders of on-image controls (secondary hero button). */
    onImageBorder: 'rgba(255, 255, 255, 0.5)',
    /** Functional legibility scrim over full-bleed hero imagery (not a modal backdrop -- `overlay` is for those and differs per appearance). */
    imageScrim: 'rgba(0, 0, 0, 0.42)',
    /** Fixed ink of Home's graduated hero legibility scrim (Package 06, #1) -- opacity comes from lib/home-hero-scrim.ts's stops, concentrated behind the overlay text instead of a flat wash over the whole illustration. */
    heroScrimInk: '#000000',
    /** Fixed dark backdrop behind full-bleed hero imagery while it loads. */
    onImageCanvas: '#1C1C1E',
  },
  fonts: FONTS,
} as const;

// Swiss Editorial design-system version (Project Swiss, Phase 02 — Build
// Information). A hand-bumped identifier for the design system as a whole,
// shown in Settings → Build Information so a build can be tied to the
// design-system revision it shipped with. Bump in the same commit that
// changes the design system (DESIGN.md, tokens, shared primitives).
export const DESIGN_SYSTEM_VERSION = '1' as const;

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

// Vesture Motion -- DESIGN.md's "Motion & Interaction" section. Centralized
// timing/spring/feedback tokens so no screen invents its own animation
// conventions. Durations are starting points tuned against Switzer/the
// Swiss Editorial grid, not rigid law -- see DESIGN.md for the full table
// and which curve/spring to pair with each. `Easing` curves themselves
// aren't precomputed here (they're cheap, dependency-free RN composables
// components already import directly, e.g. `Easing.out(Easing.cubic)`) --
// this object is the numbers, not the function objects.
export const motion = {
  duration: {
    /** Immediate touch feedback -- a Pressable's own opacity/scale response. */
    touch: 80,
    /** Small state changes -- a checkbox, a toggle, an icon swap. */
    small: 150,
    /** Selection transitions -- a segmented control's pill, a tab's active indicator. */
    selection: 180,
    /** Content crossfades -- an image replacing a placeholder, a loading state resolving. */
    crossfade: 220,
    /** Inline expansion -- an accordion, a collapsible detail section. */
    expand: 250,
    /** Image-to-detail transition -- opening a thumbnail into its full view. */
    detail: 340,
    /** Modal/sheet presentation. */
    modal: 340,
    /** Major spatial transition -- a full-screen handoff with real spatial meaning. */
    spatial: 400,
    /** Slow ambient pulse -- a skeleton's full breathe (in + out). NOT a transition: never use for state changes, entrances, or exits. */
    breathe: 2000,
  },
  // Plain data (not `Animated.spring`-bound), compatible with both the core
  // `Animated` API and `react-native-reanimated`'s `withSpring`. No
  // overshoot/bounce by design -- natural deceleration, never elastic.
  spring: {
    /** The default for most spring-driven UI motion -- a sheet settling, a dismissed gesture snapping back. */
    standard: { damping: 24, stiffness: 220, mass: 1 },
    /** A touch softer settle -- for larger/heavier elements (a full sheet) where `standard` reads slightly brisk. */
    gentle: { damping: 26, stiffness: 180, mass: 1 },
  },
  press: {
    /** Pressable opacity while held -- subtle, not a strong dim. */
    opacityActive: 0.7,
    /** Pressable scale while held -- per DESIGN.md: 0.97-0.99, never an exaggerated shrink. */
    scaleActive: 0.98,
    /** Resting opacity of a disabled control (PrimaryButton, ActionPill) -- one value, not a per-component guess. Static, not animated. */
    opacityDisabled: 0.5,
  },
  /** Loading-state values -- a skeleton's breathe floor, the dimmest point of the pulse. */
  loading: {
    minOpacity: 0.6,
  },
  /** Horizontal drag distance (pt) past which a swipe (e.g. the Home hero carousel) commits to advancing rather than snapping back. */
  swipeCommitThreshold: 60,
} as const;


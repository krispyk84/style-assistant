import { spacing } from '@/constants/theme';

// Shared between HomeScreen's header (which actually renders the Wordmark
// at this size/position), BrandSplash (the splash screen's own large
// Wordmark), and the root layout's splash-to-Home shrink transition (which
// needs to know exactly where to land without depending on a runtime
// cross-component measurement, which proved unreliable — the target now
// matches HomeScreen's layout by construction instead of by measuring it).
//
// Text-based (not an image box) since the Wordmark component replaced the
// old gold crest logo.png: the shrink transition interpolates a single
// fontSize + vertical center position rather than a width/height image
// rect, which is both simpler and has no aspect-ratio/letterboxing concern.
export const HOME_HEADER_WORDMARK_CONSTANTS = {
  fontSize: 19,
  /** Height of the header row the wordmark is vertically centered within. */
  rowHeight: 56,
  /** Matches AppScreen's default topInset content padding (paddingTop: spacing.md). */
  topPadding: spacing.md,
} as const;

/** BrandSplash's own large wordmark size — the shrink transition's starting point. */
export const SPLASH_WORDMARK_SIZE = 32;

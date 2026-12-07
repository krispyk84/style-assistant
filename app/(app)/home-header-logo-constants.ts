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
  // ~26% larger than the original 19pt -- within the "confident, contemporary
  // European fashion brand" brief's 25-35% range, an on-device-reported
  // follow-up to the original size (the wordmark read as too small relative
  // to the available header space).
  fontSize: 24,
  /** Height of the header row the wordmark is vertically centered within -- tightened from 56 (excessive vertical whitespace, also reported) now that the larger wordmark fills the row better on its own. */
  rowHeight: 48,
  /** Matches AppScreen's default topInset content padding (paddingTop: spacing.md). */
  topPadding: spacing.md,
} as const;

/** BrandSplash's own large wordmark size — the shrink transition's starting point. */
export const SPLASH_WORDMARK_SIZE = 32;

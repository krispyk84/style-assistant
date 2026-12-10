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
  // Project Swiss, Phase 02B Home pilot — physical-device follow-up
  // (Dec 7/8, 2026): the previous 24pt size (itself a +26% bump from the
  // original 19pt) still read as too small for the header's available
  // space. +25% again from 24pt, landing in the same "confident,
  // contemporary European fashion brand" 25-35% range as the prior pass.
  fontSize: 30,
  /** Height of the header row the wordmark is vertically centered within -- tightened from 48 (still more than a 30pt wordmark + 34pt avatar need) in the same physical-device follow-up. */
  rowHeight: 44,
  /** Matches AppScreen's default topInset content padding (paddingTop: spacing.md) -- already the top of the requested 12-16pt range, so left unchanged. */
  topPadding: spacing.md,
  /** The header's own bottom padding, replacing the generic spacing.xl (28pt) gap that used to separate it from the hero -- the bulk of the reported "header consumes too much vertical space" complaint. Top of the requested 16-20pt range. */
  bottomPadding: spacing.lg,
} as const;

/** BrandSplash's own large wordmark size — the shrink transition's starting point. */
export const SPLASH_WORDMARK_SIZE = 32;

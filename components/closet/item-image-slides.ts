// ── Closet Item Detail image slides — provenance + hero geometry (#40) ─────
//
// Pure (no React Native runtime imports) so it is directly unit-testable.
// Project Swiss Package 04 (4.2): the Item Detail carousel labels which
// image is shown — the generated "Illustration" or the "Original
// reference" (the user's own photo or imported source image, kept exactly
// as stored — e.g. a retailer-page screenshot, #34, is labelled here, never
// replaced or cropped). Both images stay in the carousel, in the existing
// order (illustration first).

import { withCacheBust } from '@/lib/closet-item-images';

export type ItemImageKind = 'illustration' | 'original-reference';

export type ItemImageSlide = {
  uri: string;
  kind: ItemImageKind;
  label: string;
};

const LABELS: Record<ItemImageKind, string> = {
  illustration: 'Illustration',
  'original-reference': 'Original reference',
};

export function buildItemImageSlides(item: {
  sketchImageUrl?: string | null;
  uploadedImageUrl?: string | null;
  updatedAt?: string | null;
} | null | undefined): ItemImageSlide[] {
  const slides: ItemImageSlide[] = [];
  if (item?.sketchImageUrl) {
    // Cache-busted by updatedAt (the historical stale-thumbnail fix): a
    // regenerated sketch overwrites the same storage path in place, so
    // without this the carousel would keep showing the stale cached
    // bitmap for the (textually unchanged) uri even immediately after a
    // successful regeneration — see lib/closet-item-images.ts. The
    // original reference below is never regenerated in place, so it
    // keeps its URI exactly as stored (see this module's own test).
    const bustedUri = withCacheBust(item.sketchImageUrl, item.updatedAt ?? undefined) ?? item.sketchImageUrl;
    slides.push({ uri: bustedUri, kind: 'illustration', label: LABELS.illustration });
  }
  if (item?.uploadedImageUrl) {
    slides.push({ uri: item.uploadedImageUrl, kind: 'original-reference', label: LABELS['original-reference'] });
  }
  return slides;
}

/** The hero's default frame — the garment sketch ratio (and the pre-load placeholder). */
export const ITEM_HERO_DEFAULT_ASPECT = 3 / 4;

/**
 * #40 (P2) — a square image (e.g. the duffel's 1:1 sketch) inside the fixed
 * 3:4 frame left a large empty band above and below it. The frame now
 * follows the FIRST image's real proportions, clamped between portrait 3:4
 * and square 1:1 (width / height): a square sketch gets a square frame, a
 * portrait garment keeps 3:4, and anything wider than square is still
 * `contain`-ed (AGENTS.md: a single item's detail view never uses
 * `cover`), so no real content is ever cropped. The frame is set once from
 * the first image and does not change while swiping, so the content below
 * never jumps between slides.
 */
export function resolveItemHeroAspectRatio(width: number | null | undefined, height: number | null | undefined): number {
  if (!width || !height || width <= 0 || height <= 0) return ITEM_HERO_DEFAULT_ASPECT;
  const ratio = width / height;
  return Math.min(1, Math.max(ITEM_HERO_DEFAULT_ASPECT, ratio));
}

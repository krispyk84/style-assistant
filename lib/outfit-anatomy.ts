import { shortenGarmentDisplayName } from './garment-display-name';
import { resolveGarmentIllustrationKey, type GarmentIllustrationKey } from './garment-illustration';
import type { MatchTier } from './closet-match';
import type { LabeledPiece } from './outfit-piece-display';
import type { DetailedAvailabilityState } from '@/domain/closet/garment-availability';

// ── The Anatomy of a Look — shared data shape ────────────────────────────────
//
// DESIGN.md's "The Anatomy of a Look" section. Every screen that already
// computes a `LabeledPiece[]` (buildLabeledPieces, buildTripDayLabeledPieces,
// buildPiecesToCheck — see lib/outfit-piece-display.ts and
// components/cards/look-result-card-helpers.ts) gets the new grid-based
// presentation (components/outfit-anatomy/PiecesGrid.tsx) by converting to
// this shape first — no new piece-resolution logic, no new closet-matching,
// just a reshaping of data that already exists.

export type AnatomyPiece = {
  /** Stable key for list rendering. */
  key: string;
  /** Category/slot label, e.g. "Top", "Outerwear", "Starting Piece". */
  label: string;
  /** The ORIGINAL AI recommendation's garment description — always preserved as-is, never overwritten by a matched item's own name. Shown in full in the piece's own detail sheet. */
  name: string;
  /** A concise, deterministically shortened rendering of `name` for the grid tile — see lib/garment-display-name.ts. Never a second AI call; `name` itself is untouched. */
  displayName: string;
  /** Real wardrobe brand — only ever set from an actual matched ClosetItem, never inferred. */
  brand: string | null;
  /** A real photo/sketch URL, or null (renders `illustrationKey`'s monochrome fallback — never a fabricated or AI-generated picture). */
  imageUrl: string | null;
  /** Locally bundled monochrome illustration category, always computed (used whenever `imageUrl` is null) — pure deterministic lookup, never AI. */
  illustrationKey: GarmentIllustrationKey;
  /** The anchor/starting piece of a "Style a piece" generation — a role, not an ownership claim: an anchor may or may not also be owned. */
  isAnchor: boolean;
  /** True whenever a real ClosetItem was resolved — either a direct wardrobe reference or a closet-match — never inferred from name/visual similarity. */
  isOwned: boolean;
  /**
   * True only when this piece is a DIRECT wardrobe reference (a closet-only
   * generation, where every piece already IS a specific owned item) rather
   * than an AI suggestion that happened to fuzzy-match one. Drives the
   * "In your closet" vs. "Best closet match" caption distinction — these
   * are genuinely different claims and must not be worded identically.
   */
  isDirectReference: boolean;
  /** The matched ClosetItem's id, when owned — for navigating to its own existing detail sheet. */
  closetItemId: string | null;
  /** Gate-based tier of the fuzzy closet match ('exact' | 'close' | 'alternative'), or null when the piece is unmatched or a direct wardrobe reference (whose caption is "In your closet"). */
  matchTier?: MatchTier | null;
  /** Dominant color name (OutfitPiece.metadata.color), resolved to a swatch via lib/outfit-color-swatch.ts. */
  colorName?: string;
  /**
   * Project Rotation Package 7A — the matched item's current availability,
   * a dimension deliberately separate from `matchTier`/`isDirectReference`
   * (CLAUDE.md: ownership, how-owned, and match-availability must never
   * collapse into one caption). Null/absent whenever there's nothing worth
   * surfacing (unmatched, or plainly available/unknown history) — see
   * matchedItemAvailabilityState's own comment in outfit-piece-display.ts.
   */
  availabilityState?: DetailedAvailabilityState | null;
};

/**
 * Converts the pieces every outfit surface already resolves into the shape
 * `PiecesGrid` renders.
 *
 * `anchorImageUrl` is the one piece of information no `LabeledPiece` carries
 * today — the anchor's own uploaded photo
 * (`CreateLookInput.uploadedAnchorImage.publicUrl`), passed in by callers
 * that have it (the Results screens); omitted elsewhere, where the anchor
 * tile falls back to the same monochrome illustration as any other
 * image-less piece rather than inventing one.
 *
 * `isDirectWardrobeReference` should be true only when every piece here is
 * already a specific, known-owned wardrobe item by construction (a
 * closet-only generation — `recommendation.closetItemIds?.length` truthy at
 * the call site) rather than an AI suggestion that closet-matching later
 * attached a candidate to. It changes nothing about which image is shown —
 * only the caption wording ("In your closet" vs. "Best closet match"), since
 * those are different claims about the same piece.
 */
export function buildAnatomyPieces(
  pieces: LabeledPiece[],
  anchorImageUrl?: string | null,
  isDirectWardrobeReference = false,
): AnatomyPiece[] {
  return pieces.map((piece, index) => {
    const item = piece.matchedClosetItem;
    const imageUrl = piece.isAnchor
      ? (anchorImageUrl ?? null)
      : (item ? (item.sketchImageUrl ?? item.uploadedImageUrl ?? null) : null);

    return {
      key: `${piece.label}-${piece.value}-${index}`,
      label: piece.label,
      name: piece.value,
      displayName: shortenGarmentDisplayName(piece.value),
      brand: item?.brand || null,
      imageUrl,
      illustrationKey: resolveGarmentIllustrationKey({
        matchedClosetItem: item,
        name: piece.value,
        label: piece.label,
      }),
      isAnchor: Boolean(piece.isAnchor),
      isOwned: Boolean(item),
      // The anchor's own matchedClosetItem (when present) is always a
      // direct id lookup (buildLabeledPieces's anchorClosetItemId path) —
      // never a fuzzy closet-match — regardless of whether the REST of the
      // look's pieces came from a closet-only generation.
      isDirectReference: Boolean(item) && (piece.isAnchor || isDirectWardrobeReference),
      closetItemId: item?.id ?? null,
      matchTier: piece.matchTier ?? null,
      colorName: piece.colorName,
      availabilityState: piece.matchedItemAvailabilityState ?? null,
    };
  });
}

/**
 * Project Rotation Package 7A — the one short, restrained line for a
 * piece's availability, when it has one worth showing at all (see
 * `AnatomyPiece.availabilityState`'s own comment on when that's null).
 * Deliberately generic rather than date-specific (no "back Tuesday") —
 * exact dates belong to the garment's own Wear & care detail, not a grid
 * tile. A caller renders this as its OWN line, never appended to
 * `provenanceCaption`'s ownership/match-source text.
 */
export function describeAvailabilityCaption(state: DetailedAvailabilityState | null | undefined): string | null {
  switch (state) {
    case 'available-future':
      return 'Expected back before this date';
    case 'optional-care-due':
      return 'Care due soon';
    case 'mandatory-care-outstanding':
      return 'Needs care before wearing';
    case 'awaiting-professional-care':
      return 'Scheduled for pickup';
    case 'sent-out':
      return 'At the cleaner';
    case 'expected-return':
      return 'At the cleaner, expected back soon';
    case 'delayed-return':
      return 'Return delayed';
    case 'manually-unavailable':
      return 'Marked unavailable';
    default:
      return null;
  }
}

/** True once every non-anchor piece is a real owned item — drives the single section-level "From your wardrobe" statement (never a per-item badge in that case). */
export function isEntirelyOwned(pieces: AnatomyPiece[]): boolean {
  const nonAnchor = pieces.filter((p) => !p.isAnchor);
  return nonAnchor.length > 0 && nonAnchor.every((p) => p.isOwned);
}

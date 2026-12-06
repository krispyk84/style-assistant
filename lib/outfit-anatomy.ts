import type { LabeledPiece } from './outfit-piece-display';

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
  /** Garment display name/description. */
  name: string;
  /** Real wardrobe brand — only ever set from an actual matched ClosetItem, never inferred. */
  brand: string | null;
  /** A real photo/sketch URL, or null (renders a restrained placeholder tile — never fabricated). */
  imageUrl: string | null;
  /** The anchor/starting piece of a "Style a piece" generation — never conflated with ownership. */
  isAnchor: boolean;
  /** True only when a real ClosetItem was matched — never inferred from name/visual similarity. */
  isOwned: boolean;
  /** The matched ClosetItem's id, when owned — for navigating to its own existing detail sheet. */
  closetItemId: string | null;
  /** Dominant color name (OutfitPiece.metadata.color), resolved to a swatch via lib/outfit-color-swatch.ts. */
  colorName?: string;
};

/**
 * Converts the pieces every outfit surface already resolves into the shape
 * `PiecesGrid` renders. `anchorImageUrl` is the one piece of information no
 * `LabeledPiece` carries today — the anchor's own uploaded photo
 * (`CreateLookInput.uploadedAnchorImage.publicUrl`), passed in by callers
 * that have it (the Results screens); omitted elsewhere, where the anchor
 * tile falls back to the same restrained placeholder as any other
 * image-less piece rather than inventing one.
 */
export function buildAnatomyPieces(pieces: LabeledPiece[], anchorImageUrl?: string | null): AnatomyPiece[] {
  return pieces.map((piece, index) => {
    const item = piece.matchedClosetItem;
    return {
      key: `${piece.label}-${piece.value}-${index}`,
      label: piece.label,
      name: piece.value,
      brand: item?.brand || null,
      imageUrl: piece.isAnchor ? (anchorImageUrl ?? null) : (item ? (item.sketchImageUrl ?? item.uploadedImageUrl ?? null) : null),
      isAnchor: Boolean(piece.isAnchor),
      isOwned: Boolean(item),
      closetItemId: item?.id ?? null,
      colorName: piece.colorName,
    };
  });
}

/** True once every non-anchor piece is a real owned item — drives the single section-level "From your wardrobe" statement (never a per-item badge in that case). */
export function isEntirelyOwned(pieces: AnatomyPiece[]): boolean {
  const nonAnchor = pieces.filter((p) => !p.isAnchor);
  return nonAnchor.length > 0 && nonAnchor.every((p) => p.isOwned);
}

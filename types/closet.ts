export type ClosetItemSketchStatus = 'pending' | 'ready' | 'failed';

// ── Personal Fit Status ────────────────────────────────────────────────────────
// How the item fits the wearer right now (not the garment's design cut).

export type ClosetItemFitStatus =
  | 'fits-well'
  | 'tailored'
  | 'too-tight'
  | 'fits-large'
  | 'needs-alteration';

export const CLOSET_FIT_STATUS_OPTIONS: { value: ClosetItemFitStatus; label: string }[] = [
  { value: 'fits-well', label: 'Fits Well' },
  { value: 'tailored', label: 'Tailored' },
  { value: 'too-tight', label: 'Too Tight' },
  { value: 'fits-large', label: 'Fits Large' },
  { value: 'needs-alteration', label: 'Needs Alteration' },
];

// ── Silhouette / Design Cut ────────────────────────────────────────────────────
// The garment's designed silhouette — independent of how it fits the wearer.

export type ClosetItemSilhouette =
  | 'slim'
  | 'straight'
  | 'relaxed'
  | 'oversized'
  | 'cropped';

export const CLOSET_SILHOUETTE_OPTIONS: { value: ClosetItemSilhouette; label: string }[] = [
  { value: 'slim', label: 'Slim' },
  { value: 'straight', label: 'Straight' },
  { value: 'relaxed', label: 'Relaxed' },
  { value: 'oversized', label: 'Oversized' },
  { value: 'cropped', label: 'Cropped' },
];

// ── Wardrobe audit fields (Item 2 P1) ─────────────────────────────────────────
// Structured attributes the Dec 9 matching-engine audit fills from each
// item's photo. Unlike the free-text `subcategory`, these are closed
// vocabularies the matcher can trust without parsing titles — a structured
// subtype of 'chelsea' vs 'chukka' is what the footwear guards need, and a
// structured length of 'knee' vs 'hip' is what separates an overcoat from
// a bomber. All nullable: null means "not yet audited", never "unknown".
// The audit NEVER writes title/category — those stay exactly as the user
// (or the original autofill) recorded them.

/** Garment length — the hem's fall. Mainly outerwear, trousers, dresses. */
export type ClosetItemLength =
  | 'cropped'
  | 'hip'
  | 'mid-thigh'
  | 'knee'
  | 'below-knee'
  | 'ankle'
  | 'full-length';

export const CLOSET_LENGTH_OPTIONS: { value: ClosetItemLength; label: string }[] = [
  { value: 'cropped', label: 'Cropped' },
  { value: 'hip', label: 'Hip length' },
  { value: 'mid-thigh', label: 'Mid-thigh' },
  { value: 'knee', label: 'Knee length' },
  { value: 'below-knee', label: 'Below knee' },
  { value: 'ankle', label: 'Ankle length' },
  { value: 'full-length', label: 'Full length' },
];

/**
 * Structured subtype — the garment's specific construction within its
 * group, from a closed vocabulary per group. This is the field the Item 2
 * P0 guards parse out of titles today (chukka/desert vs Chelsea, chino vs
 * cargo, overcoat vs bomber); once audited, the guards can read it
 * directly instead of keyword-matching.
 */
export type ClosetItemStructuredSubtype =
  // footwear
  | 'chelsea'
  | 'chukka'
  | 'desert'
  | 'loafer'
  | 'oxford'
  | 'derby'
  | 'monk-strap'
  | 'sneaker'
  | 'boot'
  | 'sandal'
  | 'slipper'
  // outerwear
  | 'overcoat'
  | 'trench'
  | 'bomber'
  | 'field-jacket'
  | 'parka'
  | 'puffer'
  | 'peacoat'
  | 'raincoat'
  | 'denim-jacket'
  | 'leather-jacket'
  | 'blazer'
  | 'sport-coat'
  | 'cardigan'
  | 'overshirt'
  // trousers
  | 'chino'
  | 'cargo'
  | 'dress-trouser'
  | 'jean'
  | 'jogger'
  | 'shorts'
  | 'corduroy'
  // tops
  | 'crewneck'
  | 'turtleneck'
  | 'v-neck'
  | 'henley'
  | 'polo'
  | 'dress-shirt'
  | 'casual-shirt'
  | 'flannel'
  // tailoring
  | 'two-piece-suit'
  | 'three-piece-suit';

export const CLOSET_STRUCTURED_SUBTYPE_OPTIONS: { value: ClosetItemStructuredSubtype; label: string }[] = [
  { value: 'chelsea', label: 'Chelsea boot' },
  { value: 'chukka', label: 'Chukka boot' },
  { value: 'desert', label: 'Desert boot' },
  { value: 'loafer', label: 'Loafer' },
  { value: 'oxford', label: 'Oxford' },
  { value: 'derby', label: 'Derby' },
  { value: 'monk-strap', label: 'Monk strap' },
  { value: 'sneaker', label: 'Sneaker' },
  { value: 'boot', label: 'Boot' },
  { value: 'sandal', label: 'Sandal' },
  { value: 'slipper', label: 'Slipper' },
  { value: 'overcoat', label: 'Overcoat' },
  { value: 'trench', label: 'Trench coat' },
  { value: 'bomber', label: 'Bomber jacket' },
  { value: 'field-jacket', label: 'Field jacket' },
  { value: 'parka', label: 'Parka' },
  { value: 'puffer', label: 'Puffer jacket' },
  { value: 'peacoat', label: 'Peacoat' },
  { value: 'raincoat', label: 'Raincoat' },
  { value: 'denim-jacket', label: 'Denim jacket' },
  { value: 'leather-jacket', label: 'Leather jacket' },
  { value: 'blazer', label: 'Blazer' },
  { value: 'sport-coat', label: 'Sport coat' },
  { value: 'cardigan', label: 'Cardigan' },
  { value: 'overshirt', label: 'Overshirt' },
  { value: 'chino', label: 'Chino' },
  { value: 'cargo', label: 'Cargo trouser' },
  { value: 'dress-trouser', label: 'Dress trouser' },
  { value: 'jean', label: 'Jean' },
  { value: 'jogger', label: 'Jogger' },
  { value: 'shorts', label: 'Shorts' },
  { value: 'corduroy', label: 'Corduroy trouser' },
  { value: 'crewneck', label: 'Crewneck' },
  { value: 'turtleneck', label: 'Turtleneck' },
  { value: 'v-neck', label: 'V-neck' },
  { value: 'henley', label: 'Henley' },
  { value: 'polo', label: 'Polo' },
  { value: 'dress-shirt', label: 'Dress shirt' },
  { value: 'casual-shirt', label: 'Casual shirt' },
  { value: 'flannel', label: 'Flannel shirt' },
  { value: 'two-piece-suit', label: 'Two-piece suit' },
  { value: 'three-piece-suit', label: 'Three-piece suit' },
];

/** Which layer of an outfit the piece plays — drives the torso-layer ceiling (Item 1c). */
export type ClosetItemLayeringRole = 'base' | 'mid' | 'outer' | 'standalone';

export const CLOSET_LAYERING_ROLE_OPTIONS: { value: ClosetItemLayeringRole; label: string }[] = [
  { value: 'base', label: 'Base layer' },
  { value: 'mid', label: 'Mid layer' },
  { value: 'outer', label: 'Outer layer' },
  { value: 'standalone', label: 'Standalone' },
];

/** How the garment fastens — the Chelsea (slip-on) vs chukka/desert (lace-up) discriminator. */
export type ClosetItemClosure =
  | 'zip'
  | 'button'
  | 'snap'
  | 'lace-up'
  | 'slip-on'
  | 'buckle'
  | 'elastic'
  | 'drawstring'
  | 'hook-and-eye'
  | 'open'
  | 'none';

export const CLOSET_CLOSURE_OPTIONS: { value: ClosetItemClosure; label: string }[] = [
  { value: 'zip', label: 'Zip' },
  { value: 'button', label: 'Button' },
  { value: 'snap', label: 'Snap' },
  { value: 'lace-up', label: 'Lace-up' },
  { value: 'slip-on', label: 'Slip-on' },
  { value: 'buckle', label: 'Buckle' },
  { value: 'elastic', label: 'Elastic' },
  { value: 'drawstring', label: 'Drawstring' },
  { value: 'hook-and-eye', label: 'Hook and eye' },
  { value: 'open', label: 'Open front' },
  { value: 'none', label: 'No closure' },
];

/** Collar (shirts/knits) or lapel (tailoring/outerwear) construction. */
export type ClosetItemCollar =
  | 'notch-lapel'
  | 'peak-lapel'
  | 'shawl-lapel'
  | 'point-collar'
  | 'spread-collar'
  | 'button-down-collar'
  | 'crew-neck'
  | 'v-neck'
  | 'turtleneck'
  | 'hood'
  | 'stand-collar'
  | 'mandarin-collar'
  | 'none';

export const CLOSET_COLLAR_OPTIONS: { value: ClosetItemCollar; label: string }[] = [
  { value: 'notch-lapel', label: 'Notch lapel' },
  { value: 'peak-lapel', label: 'Peak lapel' },
  { value: 'shawl-lapel', label: 'Shawl lapel' },
  { value: 'point-collar', label: 'Point collar' },
  { value: 'spread-collar', label: 'Spread collar' },
  { value: 'button-down-collar', label: 'Button-down collar' },
  { value: 'crew-neck', label: 'Crew neck' },
  { value: 'v-neck', label: 'V-neck' },
  { value: 'turtleneck', label: 'Turtleneck' },
  { value: 'hood', label: 'Hood' },
  { value: 'stand-collar', label: 'Stand collar' },
  { value: 'mandarin-collar', label: 'Mandarin collar' },
  { value: 'none', label: 'No collar' },
];

// ── Color Family ───────────────────────────────────────────────────────────────
// Broad color grouping for matching — aligns with COLOR_FAMILIES in closet-match.ts.

export type ClosetItemColorFamily =
  | 'white'
  | 'stone'
  | 'tan'
  | 'beige'
  | 'grey'
  | 'charcoal'
  | 'black'
  | 'navy'
  | 'blue'
  | 'brown'
  | 'olive'
  | 'green'
  | 'burgundy'
  | 'red'
  | 'pink'
  | 'yellow'
  | 'purple'
  | 'rust'
  | 'camel';

export const CLOSET_COLOR_FAMILY_OPTIONS: { value: ClosetItemColorFamily; label: string }[] = [
  { value: 'white', label: 'White' },
  { value: 'stone', label: 'Stone' },
  { value: 'tan', label: 'Tan' },
  { value: 'beige', label: 'Beige' },
  { value: 'camel', label: 'Camel' },
  { value: 'grey', label: 'Grey' },
  { value: 'charcoal', label: 'Charcoal' },
  { value: 'black', label: 'Black' },
  { value: 'navy', label: 'Navy' },
  { value: 'blue', label: 'Blue' },
  { value: 'brown', label: 'Brown' },
  { value: 'olive', label: 'Olive' },
  { value: 'green', label: 'Green' },
  { value: 'burgundy', label: 'Burgundy' },
  { value: 'red', label: 'Red' },
  { value: 'pink', label: 'Pink' },
  { value: 'yellow', label: 'Yellow' },
  { value: 'purple', label: 'Purple' },
  { value: 'rust', label: 'Rust' },
];

export const CLOSET_FORMALITY_OPTIONS: { value: string; label: string }[] = [
  { value: 'Casual', label: 'Casual' },
  { value: 'Smart Casual', label: 'Smart Casual' },
  { value: 'Refined Casual', label: 'Refined Casual' },
  { value: 'Formal', label: 'Formal' },
];

export const CLOSET_WEIGHT_OPTIONS: { value: string; label: string }[] = [
  { value: 'Lightweight', label: 'Lightweight' },
  { value: 'Midweight', label: 'Midweight' },
  { value: 'Heavyweight', label: 'Heavyweight' },
];

// `value` is the stored/AI vocabulary and never changes; `label` is display.
// "Texture" displayed as "Textured" (Project Swiss Package 05 — #41): as a
// pattern, "Pattern: Texture" read as a raw database value.
export const CLOSET_PATTERN_OPTIONS: { value: string; label: string }[] = [
  { value: 'Solid', label: 'Solid' },
  { value: 'Stripe', label: 'Stripe' },
  { value: 'Check', label: 'Check' },
  { value: 'Plaid', label: 'Plaid' },
  { value: 'Print', label: 'Print' },
  { value: 'Texture', label: 'Textured' },
  { value: 'Other', label: 'Other' },
];

export const CLOSET_SEASON_OPTIONS: { value: string; label: string }[] = [
  { value: 'All Season', label: 'All Season' },
  { value: 'Spring', label: 'Spring' },
  { value: 'Summer', label: 'Summer' },
  { value: 'Fall', label: 'Fall' },
  { value: 'Winter', label: 'Winter' },
];

// ── Sunglasses — Lens Shape ────────────────────────────────────────────────────

export type ClosetItemLensShape =
  | 'aviator'
  | 'wayfarer'
  | 'round'
  | 'square'
  | 'cat_eye'
  | 'oversized'
  | 'shield'
  | 'wraparound';

export const CLOSET_LENS_SHAPE_OPTIONS: { value: ClosetItemLensShape; label: string }[] = [
  { value: 'aviator', label: 'Aviator' },
  { value: 'wayfarer', label: 'Wayfarer' },
  { value: 'round', label: 'Round' },
  { value: 'square', label: 'Square' },
  { value: 'cat_eye', label: 'Cat Eye' },
  { value: 'oversized', label: 'Oversized' },
  { value: 'shield', label: 'Shield' },
  { value: 'wraparound', label: 'Wraparound' },
];

// ── Sunglasses — Frame Color ───────────────────────────────────────────────────

export type ClosetItemFrameColor =
  | 'black'
  | 'tortoise'
  | 'gold'
  | 'silver'
  | 'clear'
  | 'brown'
  | 'navy'
  | 'white'
  | 'pink'
  | 'green'
  | 'red';

export const CLOSET_FRAME_COLOR_OPTIONS: { value: ClosetItemFrameColor; label: string }[] = [
  { value: 'black', label: 'Black' },
  { value: 'tortoise', label: 'Tortoise' },
  { value: 'gold', label: 'Gold' },
  { value: 'silver', label: 'Silver' },
  { value: 'clear', label: 'Clear' },
  { value: 'brown', label: 'Brown' },
  { value: 'navy', label: 'Navy' },
  { value: 'white', label: 'White' },
  { value: 'pink', label: 'Pink' },
  { value: 'green', label: 'Green' },
  { value: 'red', label: 'Red' },
];

// ── Closet Item ────────────────────────────────────────────────────────────────

export type ClosetItem = {
  id: string;
  title: string;
  brand: string;
  size: string;
  category: string;
  uploadedImageUrl: string | null;
  sketchImageUrl: string | null;
  /**
   * 400px thumbnail URLs for the grid/search/carousel — the companion file
   * saveImage/finishSave generates alongside each original (see
   * lib/db/schema.ts's *ImageThumbnailPath columns). Null when no thumbnail
   * was persisted or derived for that image; renderers fall back to the
   * full-resolution URL. The full-resolution originals are never replaced.
   */
  uploadedImageThumbnailUrl?: string | null;
  sketchImageThumbnailUrl?: string | null;
  sketchStatus: ClosetItemSketchStatus;
  savedAt: string;
  /**
   * Last-modified timestamp (ISO string) — bumped on every update, sketch
   * regeneration included. Display-only consumers use this as a cache-bust
   * token (lib/closet-item-images.ts's withCacheBust) so a regenerated
   * sketch's overwritten-in-place image file isn't shown stale from a
   * previously cached bitmap at the same URI — never feed this field's
   * presence into file-path resolution, only into a rendered <Image>'s uri.
   */
  updatedAt: string;

  // ── Design metadata (AI-filled, used for matching) ─────────────────────────
  subcategory?: string | null;
  primaryColor?: string | null;
  colorFamily?: ClosetItemColorFamily | null;
  material?: string | null;
  formality?: string | null;
  silhouette?: ClosetItemSilhouette | null;
  season?: string | null;
  weight?: string | null;
  pattern?: string | null;
  notes?: string | null;

  // ── Wardrobe audit fields (Item 2 P1) ──────────────────────────────────────
  // Structured attributes filled by the wardrobe audit from the item's
  // photo. Null = not yet audited. Never written by the audit for
  // title/category — those are untouched.
  length?: ClosetItemLength | null;
  structuredSubtype?: ClosetItemStructuredSubtype | null;
  layeringRole?: ClosetItemLayeringRole | null;
  closure?: ClosetItemClosure | null;
  collar?: ClosetItemCollar | null;

  // ── Personal fit (user-set) ────────────────────────────────────────────────
  /** How the item fits the wearer personally — separate from the garment's design silhouette. */
  fitStatus?: ClosetItemFitStatus | null;

  // ── Sunglasses-specific ────────────────────────────────────────────────────
  lensShape?: ClosetItemLensShape | null;
  frameColor?: ClosetItemFrameColor | null;

  // ── Usage counters (local AsyncStorage) ───────────────────────────────────
  anchorToOutfitCount?: number;
  matchedToRecommendationCount?: number;

  // ── Usage counters (backend DB) ────────────────────────────────────────────
  anchorCount?: number;
  matchCount?: number;

  // ── Project Rotation (wear tracking / garment care / availability) ────────
  // Additive columns from migrations 0006/0009 — see ROTATION_DATA_MODEL.md
  // §2. Current-state PROJECTIONS, never authoritative (wear_events/
  // care_tasks history is) — see domain/closet/garment-care-defaults.ts and
  // domain/closet/garment-availability.ts for how these are interpreted.
  /** Count of active (non-deleted) wear_event_items newer than lastCleanedAt — 0 at the DB level, optional here (like every other additive field group above) so existing fixtures/mocks across the app don't all need updating. */
  wearsSinceClean?: number;
  lastWornAt?: string | null;
  lastCleanedAt?: string | null;
  availabilityStatus?: string | null;
  /** "YYYY-MM-DD", forward-looking — set when availabilityStatus indicates the garment is away. */
  expectedAvailableAt?: string | null;
  /** Overrides the category default's primary care action for this one garment — see garment-care-defaults.ts's resolveEffectiveCareMethod. */
  careMethodOverride?: string | null;
  wearsBeforeCleanOverride?: number | null;
  /** Explicit, reversible manual override (Package 4) — 'unavailable' or null. Checked first by garment-availability.ts, ahead of the care-driven state. */
  manualAvailabilityOverride?: string | null;
};

import type { ClosetItem } from '@/types/closet';
import { extractGarmentGroup, getItemGarmentGroup } from './closet-match-scoring';

// ── Monochromatic garment-category illustration resolution ──────────────────
//
// DESIGN.md's "The Anatomy of a Look" → "Closet-first garment imagery"
// section. Resolves any outfit piece to one of a small, locally bundled set
// of illustration keys (components/outfit-anatomy/GarmentCategoryIllustration.tsx)
// — used only as a fallback when no real wardrobe photo/sketch exists for
// that piece. Never triggers AI generation; this is pure, deterministic,
// offline lookup.
//
// Reuses the closet-matching engine's own garment-group taxonomy
// (lib/closet-match-scoring.ts's extractGarmentGroup/getItemGarmentGroup,
// backed by lib/closet-match-taxonomy.ts) rather than inventing a second,
// competing category system — a real ClosetItem's category and an AI
// recommendation's free-text description both resolve through the exact
// taxonomy closet-match.ts itself uses to decide what counts as a match.

export const GARMENT_ILLUSTRATION_KEYS = [
  'suit', 'blazer', 'vest', 'shirt', 'polo', 'tee', 'knitwear', 'cardigan', 'hoodie',
  'jacket', 'coat', 'trousers', 'denim', 'shorts',
  'sneakers', 'loafers', 'boots', 'formal_shoes', 'socks',
  'belt', 'watch', 'bag', 'backpack', 'briefcase', 'scarf', 'hat', 'sunglasses', 'tie', 'pocket-square',
  'other',
] as const;

export type GarmentIllustrationKey = (typeof GARMENT_ILLUSTRATION_KEYS)[number];

// Share of the tile canvas width a category illustration occupies
// (GarmentTile's percentage-sized wrapper — DESIGN.md's "Illustration/photo
// proportion"). Project Swiss Package 04 (#19): small accessories drawn at
// the full garment share read as an oversized generic icon next to the
// neighbouring tiles (the reviewed belt and pocket-square placeholders), so
// they render at a smaller share of the SAME canvas — the tile geometry,
// caption and "No closet match" signal are unchanged.
export const ILLUSTRATION_CANVAS_SHARE = 0.56;
export const SMALL_ACCESSORY_CANVAS_SHARE = 0.42;

const SMALL_ACCESSORY_KEYS: ReadonlySet<GarmentIllustrationKey> = new Set<GarmentIllustrationKey>([
  'belt', 'watch', 'sunglasses', 'tie', 'pocket-square', 'socks',
]);

/** The canvas share for a category illustration — pure, deterministic. */
export function illustrationCanvasShare(key: GarmentIllustrationKey): number {
  return SMALL_ACCESSORY_KEYS.has(key) ? SMALL_ACCESSORY_CANVAS_SHARE : ILLUSTRATION_CANVAS_SHARE;
}

// Coarse last-resort mapping from a LabeledPiece's generic slot label (the
// only signal left when neither a matched ClosetItem nor a recognizable
// free-text keyword is available — e.g. an older look's bare "Top"/"Shoes"
// row). Deliberately approximate; real category/text signals above always
// take priority.
const LABEL_FALLBACK: Record<string, GarmentIllustrationKey> = {
  top: 'shirt',
  bottom: 'trousers',
  bottoms: 'trousers',
  pants: 'trousers',
  outerwear: 'jacket',
  layer: 'jacket',
  shoes: 'formal_shoes',
  footwear: 'formal_shoes',
  bag: 'bag',
  backpack: 'backpack',
  briefcase: 'briefcase',
  accessory: 'other',
};

function resolveGroupToIllustrationKey(group: string | null): GarmentIllustrationKey | null {
  if (!group) return null;
  return (GARMENT_ILLUSTRATION_KEYS as readonly string[]).includes(group)
    ? (group as GarmentIllustrationKey)
    : null;
}

/**
 * Resolves the monochromatic illustration key for a single outfit piece.
 * Priority: the matched/owned ClosetItem's real category (most reliable,
 * since it's the app's own stored taxonomy) > free-text keywords in the
 * piece's own name/description (what the recommendation actually calls the
 * garment) > the piece's coarse slot label > a generic fallback.
 */
export function resolveGarmentIllustrationKey(params: {
  matchedClosetItem?: ClosetItem | null;
  name?: string | null;
  label?: string | null;
}): GarmentIllustrationKey {
  const { matchedClosetItem, name, label } = params;

  if (matchedClosetItem) {
    const itemGroup = getItemGarmentGroup(matchedClosetItem);
    if (itemGroup === 'bag') {
      const title = matchedClosetItem.title.toLowerCase();
      if (title.includes('backpack') || title.includes('rucksack')) return 'backpack';
      if (title.includes('briefcase') || title.includes('attache') || title.includes('attaché')) return 'briefcase';
    }
    const fromItem = resolveGroupToIllustrationKey(itemGroup);
    if (fromItem) return fromItem;
  }

  if (name) {
    // Pocket squares, backpacks, and briefcases all share a broader keyword
    // bucket in the matching engine (GARMENT_GROUPS.tie / GARMENT_GROUPS.bag
    // — grouped there because they're checked against the same outfit slot
    // for matching purposes) — split back out here since each is a visually
    // distinct illustration, checked before the shared group lookup below.
    const normalized = name.toLowerCase();
    if (normalized.includes('pocket square')) return 'pocket-square';
    if (normalized.includes('backpack') || normalized.includes('rucksack')) return 'backpack';
    if (normalized.includes('briefcase') || normalized.includes('attache') || normalized.includes('attaché')) return 'briefcase';
    const fromName = resolveGroupToIllustrationKey(extractGarmentGroup(name));
    if (fromName) return fromName;
  }

  if (label) {
    const fromLabel = LABEL_FALLBACK[label.trim().toLowerCase()];
    if (fromLabel) return fromLabel;
  }

  return 'other';
}

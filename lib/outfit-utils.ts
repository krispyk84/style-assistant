import type { SecondOpinionSubject } from '@/types/api';
import type { LookRecommendation, LookTierSlug } from '@/types/look-request';
import { shortenGarmentDisplayName } from '@/lib/garment-display-name';

/**
 * Backend responses previously (bug, now fixed server-side) carried a raw
 * `sketchImageData` blob alongside the real `sketchImageUrl` — the frontend
 * only ever needs the URL, but blindly spreading the recommendation object
 * when saving to Supabase let that blob ride along, bloating saved_outfits/
 * week_plan rows to ~800KB+ each. Strip it defensively before persisting so
 * a future backend regression can't reintroduce the same bloat.
 */
export function stripLegacySketchImageData<T extends object>(recommendation: T): T {
  if (!('sketchImageData' in recommendation)) return recommendation;
  const { sketchImageData: _sketchImageData, ...rest } = recommendation as T & { sketchImageData?: unknown };
  return rest as T;
}

export function formatTierLabel(tier: LookTierSlug): string {
  if (tier === 'smart-casual') {
    return 'Smart Casual';
  }

  return tier.charAt(0).toUpperCase() + tier.slice(1);
}

/**
 * A short editorial headline for an outfit — DESIGN.md's "Editorial
 * Copywriting" section. Never an AI rewrite: derived deterministically
 * from the anchor item (when one exists), or, failing that, from the
 * recommendation's own full title. The full original title is always
 * preserved on `recommendation.title` and shown elsewhere (piece list,
 * saved/history cards) — this is a presentation-layer shortening, not a
 * data change.
 *
 * Item 3: this REPLACES buildEditorialOutfitTitle ("<piece>, styled.").
 * Karim flagged the ", styled." pattern on Home (Dec 9) — the suffix
 * reads as generated filler on a hero — so the headline is now just the
 * shortened anchor ("Navy long sleeve"), and the same builder is used on
 * Home, Week, Results and Looks so one outfit shows one title everywhere.
 * Unanchored outfits keep their own title: the closet adapter's
 * no-fabricated-anchor rule (lib/closet-outfit-to-recommendation.ts)
 * applies here too — deriving a headline from the first key piece would
 * invent a starting piece the outfit doesn't have.
 */
export function buildOutfitHeadline(recommendation: LookRecommendation): string {
  const anchorSource = recommendation.anchorItem?.trim();
  if (anchorSource) {
    return shortenAnchorHeadline(anchorSource);
  }

  return shortenDashedTitle(recommendation.title) ?? recommendation.title;
}

/**
 * An AI-generated title in the shape "<mood/tier prefix>—<theme>" (an em
 * dash, en dash, or spaced hyphen separating a generic mood/tier phrase
 * from the outfit's actual color/theme descriptor) — the shape behind a
 * real physical-device report ("Modern Business—Olive & Earth Tones" read
 * as long and got truncated on Home). Returns the shortened theme on a
 * match, `null` otherwise so the caller can fall back to the title as-is.
 */
function shortenDashedTitle(title: string): string | null {
  const match = title.match(/^(.*?)(?:—|–| - )(.+)$/);
  if (!match) return null;
  const theme = match[2].trim();
  if (!theme) return null;
  const words = theme.split(' ');
  const core = words.length > 2 ? words.slice(0, -1).join(' ') : theme;
  const sentenceCased = core
    .split(' ')
    .map((word, i) => (i === 0 ? word : word.toLowerCase()))
    .join(' ');
  return `${sentenceCased}.`;
}

/**
 * Shortens an anchor to its headline core. Drops a trailing GENERIC
 * garment noun when there's enough left without it ("Stone bomber
 * jacket" -> "Stone bomber") — the full name (with "jacket") still
 * appears on the piece's own tile/detail sheet. The noun must be in the
 * generic set: "sleeve" is NOT droppable ("Navy long sleeve" stays whole
 * — "long sleeve" is the garment's name, not a generic suffix).
 */
function shortenAnchorHeadline(anchor: string): string {
  const short = shortenGarmentDisplayName(anchor);
  const words = short.split(' ');
  const last = words[words.length - 1]?.toLowerCase();
  if (words.length > 2 && last && GENERIC_GARMENT_NOUNS.has(last)) {
    return words.slice(0, -1).join(' ');
  }
  return short;
}

const GENERIC_GARMENT_NOUNS = new Set([
  'jacket', 'coat', 'shirt', 'sweater', 'jumper', 'cardigan', 'blazer',
  'trousers', 'pants', 'jeans', 'skirt', 'dress', 'top', 'hoodie', 'vest',
  'suit', 'shorts', 'overcoat', 'trench',
]);

export function buildSecondOpinionSubject(recommendation: LookRecommendation): SecondOpinionSubject {
  return {
    outfitTitle: recommendation.title,
    tier: recommendation.tier,
    anchorItem: recommendation.anchorItem,
    keyPieces: recommendation.keyPieces.map((p) => (typeof p === 'string' ? p : p.display_name)),
    shoes: recommendation.shoes.map((p) => (typeof p === 'string' ? p : p.display_name)),
    accessories: recommendation.accessories.map((p) => (typeof p === 'string' ? p : p.display_name)),
    fitNotes: recommendation.fitNotes,
    whyItWorks: recommendation.whyItWorks,
    stylingDirection: recommendation.stylingDirection,
  };
}

export const CLOSET_FOOTWEAR_CATEGORIES = new Set(['Shoes', 'Sneakers', 'Loafers', 'Boots']);
export const CLOSET_ACCESSORY_CATEGORIES = new Set(['Belt', 'Bag', 'Watch', 'Scarf', 'Hat', 'Tie', 'Socks', 'Sunglasses']);

/** Same footwear/accessory split used by the closet-outfit sketch prompt — everything else counts as a "key piece". */
export function buildSecondOpinionSubjectFromClosetOutfit(outfit: {
  title: string;
  whyItWorks: string;
  items: { title: string; category: string }[];
}): SecondOpinionSubject {
  const shoes = outfit.items.filter((item) => CLOSET_FOOTWEAR_CATEGORIES.has(item.category)).map((item) => item.title);
  const accessories = outfit.items.filter((item) => CLOSET_ACCESSORY_CATEGORIES.has(item.category)).map((item) => item.title);
  const keyPieces = outfit.items
    .filter((item) => !CLOSET_FOOTWEAR_CATEGORIES.has(item.category) && !CLOSET_ACCESSORY_CATEGORIES.has(item.category))
    .map((item) => item.title);

  return {
    outfitTitle: outfit.title,
    keyPieces,
    shoes,
    accessories,
    whyItWorks: outfit.whyItWorks,
  };
}

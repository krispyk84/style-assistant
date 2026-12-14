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
 * Item 3: this REPLACES buildEditorialOutfitTitle ("<piece>, styled.")
 * — it is the canonical outfit-title builder CLAUDE.md/AGENTS.md still
 * refer to by the old name.
 * Karim flagged the ", styled." pattern on Home (Dec 9) — the suffix
 * reads as generated filler on a hero — so the headline is now just the
 * shortened anchor ("Navy long sleeve"), and the same builder is used on
 * Home, Week, Results and Looks so one outfit shows one title everywhere.
 * Unanchored outfits keep their own title: the closet adapter's
 * no-fabricated-anchor rule (lib/closet-outfit-to-recommendation.ts)
 * applies here too — deriving a headline from the first key piece would
 * invent a starting piece the outfit doesn't have.
 */
//
// Project Swiss Package 04 (#8, #13, #14, #22, #61) — the headline now
// names the LOOK, not the anchor garment. Resolution order, all
// deterministic and presentation-only (the stored `title`/`anchorItem`
// are never modified — persisted renames are DCR-03/DCR-04):
//   1. The outfit's own AI title, when it is a usable look name — not an
//      internal placeholder and not merely a restatement of the anchor's
//      product text — compacted (`compactLookTitle`) so it never needs
//      heavy truncation (the Immersive Viewer footer renders ONE line).
//   2. Otherwise the anchor's headline core plus the first complementary
//      key piece ("Stone bomber with grey chinos") — the composition of
//      the outfit, rather than one garment's name alone.
//   3. Otherwise the anchor's headline core on its own.
//   4. Otherwise "Untitled look" — never an internal placeholder string.
// Unanchored outfits still never get a fabricated anchor (the closet
// adapter's no-fabricated-anchor rule): step 2 needs a real anchor.
export function buildOutfitHeadline(recommendation: LookRecommendation): string {
  const anchor = usableText(recommendation.anchorItem);
  const title = usableText(recommendation.title);

  if (title && !(anchor && restatesGarment(title, anchor))) {
    return compactLookTitle(title);
  }

  if (anchor) {
    const anchorCore = shortenAnchorHeadline(anchor);
    const companion = firstCompanionPiece(recommendation, anchorCore);
    return companion ? `${anchorCore} with ${companion}` : anchorCore;
  }

  return UNTITLED_LOOK;
}

/**
 * The pre-Package-04 headline, preserved byte-for-byte in behaviour for the
 * planner. Week is an unreviewed surface (REFINEMENT_PLAN §3: preserve
 * existing behaviour on unreviewed surfaces; Package 04: "no planner
 * changes"), so `WeekDayCard` keeps the anchor-first headline until Rounds
 * 7–8 review naming in planning. Do not use it on a reviewed surface.
 */
export function buildAnchorFirstOutfitHeadline(recommendation: LookRecommendation): string {
  const anchorSource = recommendation.anchorItem?.trim();
  if (anchorSource) {
    return legacyShortenAnchorHeadline(anchorSource);
  }
  return shortenDashedTitle(recommendation.title) ?? recommendation.title;
}

function legacyShortenAnchorHeadline(anchor: string): string {
  const short = shortenGarmentDisplayName(anchor);
  const words = short.split(' ');
  const last = words[words.length - 1]?.toLowerCase();
  if (words.length > 2 && last && GENERIC_GARMENT_NOUNS.has(last)) {
    return words.slice(0, -1).join(' ');
  }
  return short;
}

/** The human-facing fallback for a look with no usable title (#61). */
export const UNTITLED_LOOK = 'Untitled look';

// Strings the generation pipeline itself writes when a starting piece has
// no text — they can be echoed back into a stored `anchorItem`/`title`
// (domain/ai-prompts/outfits.prompts.ts's image-only anchor line,
// domain/outfits/outfits-prompt-builders.ts's getCanonicalAnchorDescription).
// They are internal prompt scaffolding, never a name to show a person.
const INTERNAL_PLACEHOLDER_PATTERNS: readonly RegExp[] = [
  /^no text description provided\.?$/i,
  /^anchor item (\d+ )?identified from uploaded image\.?$/i,
  /^anchor item not provided\.?$/i,
];

/** True for pipeline placeholder text that must never be displayed as a title (#61). */
export function isInternalPlaceholderText(value: string | null | undefined): boolean {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return false;
  return INTERNAL_PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(trimmed));
}

function usableText(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  if (!trimmed || isInternalPlaceholderText(trimmed)) return null;
  return trimmed;
}

function normalizeForComparison(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9& ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * A title that only restates the anchor's own product text (#14 — reads as
 * a raw product field, not a curated look name): equal to it, or one is a
 * prefix of the other ("Navy herringbone" vs "Navy herringbone - neo 2
 * suit & navy herringbone trousers").
 */
function restatesGarment(title: string, anchor: string): boolean {
  const t = normalizeForComparison(title);
  const a = normalizeForComparison(anchor);
  if (!t || !a) return false;
  return t === a || a.startsWith(t) || t.startsWith(a);
}

/** One-line budget for a headline — the Immersive Viewer footer clamps to a single line. */
export const MAX_HEADLINE_WORDS = 6;
export const MAX_HEADLINE_CHARS = 34;

const TRAILING_CONNECTORS = new Set(['a', 'an', 'the', 'with', 'and', 'for', 'of', 'in', 'on', 'to', '&', 'featuring']);
// Phrase boundaries a long title may be cut at, as global patterns so
// every occurrence is a candidate cut point.
const TITLE_BOUNDARY = /:\s|,\s|\s\|\s|\s(?:featuring|for|with|in|and)\s/gi;

function trimTrailingConnectors(words: string[]): string[] {
  const out = [...words];
  while (out.length > 1 && TRAILING_CONNECTORS.has(out[out.length - 1]!.toLowerCase().replace(/[.,;:]+$/, ''))) {
    out.pop();
  }
  return out;
}

// A head that is only a tier/mood register ("Smart casual", "Modern
// business") says nothing about the look — never cut a title down to it.
const GENERIC_REGISTER_WORDS = new Set([
  'smart', 'casual', 'business', 'formal', 'modern', 'classic', 'relaxed', 'elevated', 'everyday', 'weekend', 'look', 'outfit', 'style',
]);
function isGenericRegisterPhrase(value: string): boolean {
  return normalizeForComparison(value).split(' ').every((word) => GENERIC_REGISTER_WORDS.has(word));
}

function fitsHeadlineBudget(value: string): boolean {
  return value.split(/\s+/).length <= MAX_HEADLINE_WORDS && value.length <= MAX_HEADLINE_CHARS;
}

/** "Relaxed Weekend Layers" -> "Relaxed weekend layers" (DESIGN.md: sentence case outside the eyebrow role). */
function sentenceCaseIfTitleCase(value: string): string {
  const words = value.split(/\s+/);
  const significant = words.filter((word) => /^[A-Za-z]/.test(word) && word.length > 3);
  if (words.length < 2 || significant.length < 2) return value;
  const allCapitalised = significant.every((word) => /^[A-Z]/.test(word) && word !== word.toUpperCase());
  if (!allCapitalised) return value;
  return words.map((word, i) => (i === 0 ? word : word.toLowerCase())).join(' ');
}

/**
 * Compacts an AI look title to the one-line headline budget without an
 * ellipsis: a decorative "<mood/tier>—<theme>" title keeps its theme half
 * (unchanged behaviour); a long title is cut at its first natural phrase
 * boundary, then word-trimmed, never mid-word, never ending on a
 * connector ("…with the").
 */
export function compactLookTitle(title: string): string {
  const dashed = shortenDashedTitle(title);
  if (dashed) return dashed;

  let candidate = title.trim();
  if (!fitsHeadlineBudget(candidate)) {
    // The LONGEST phrase head that fits the budget — "A study in tonal
    // greys for the office" -> "A study in tonal greys", not "A study".
    const heads = [...candidate.matchAll(TITLE_BOUNDARY)]
      .map((match) => candidate.slice(0, match.index).trim())
      .filter((head) => head.split(/\s+/).length >= 2 && !isGenericRegisterPhrase(head));
    const fitting = heads.filter(fitsHeadlineBudget);
    const chosen = fitting.length ? fitting[fitting.length - 1] : heads[0];
    if (chosen) candidate = chosen;
  }

  let words = candidate.split(/\s+/);
  while (words.length > 1 && !fitsHeadlineBudget(words.join(' '))) {
    words = words.slice(0, -1);
  }
  words = trimTrailingConnectors(words);
  return sentenceCaseIfTitleCase(words.join(' ').replace(/[,;:]+$/, ''));
}

/**
 * The first complementary key piece, shortened to "<colour> <garment>"
 * ("Grey wool trousers" -> "grey trousers"), lower-cased mid-sentence.
 * Skips a piece that is just the anchor again.
 */
function firstCompanionPiece(recommendation: LookRecommendation, anchorCore: string): string | null {
  const anchorNorm = normalizeForComparison(anchorCore);
  for (const raw of recommendation.keyPieces ?? []) {
    const name = typeof raw === 'string' ? raw : raw?.display_name;
    const usable = usableText(name);
    if (!usable) continue;
    const short = shortenGarmentDisplayName(cutAtProductSeparator(usable));
    const words = short.split(' ');
    const core = words.length > 2 ? [words[0], words[words.length - 1]].join(' ') : short;
    const coreNorm = normalizeForComparison(core);
    if (!coreNorm || anchorNorm.includes(coreNorm) || coreNorm.includes(anchorNorm)) continue;
    return core.toLowerCase();
  }
  return null;
}

/**
 * Product-listing text often carries a model/variant tail after a
 * separator ("Navy herringbone - neo 2 suit & navy h…") — the headline
 * keeps the descriptive head only.
 */
function cutAtProductSeparator(value: string): string {
  const head = value.split(/\s[-–—|]\s|\s&\s|,\s|\s\(/)[0]?.trim();
  return head || value;
}

/**
 * #13 — visually distinct outfits shown together (a Home carousel, a Looks
 * grid) should not share one identical headline. For each group of
 * entries whose headlines collide, appends a qualifier derived from data
 * the outfits already carry: a key piece that is not shared by every
 * member of the group, or, failing that, the tier when tiers differ.
 * Entries without a collision keep their headline untouched, so a look
 * reads the same on every surface unless a collision forces a qualifier.
 * Presentation-only — nothing is persisted.
 */
export function differentiateOutfitHeadlines<K>(
  entries: readonly { key: K; headline: string; recommendation: LookRecommendation }[],
): Map<K, string> {
  const result = new Map<K, string>();
  const groups = new Map<string, typeof entries[number][]>();
  for (const entry of entries) {
    result.set(entry.key, entry.headline);
    const norm = normalizeForComparison(entry.headline);
    groups.set(norm, [...(groups.get(norm) ?? []), entry]);
  }

  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const pieceSets = group.map((entry) => companionCores(entry.recommendation));
    const tiers = new Set(group.map((entry) => entry.recommendation.tier));
    const used = new Set<string>();
    group.forEach((entry, index) => {
      const base = entry.headline.replace(/\.$/, '');
      const distinct = pieceSets[index]!.find(
        (core) => !used.has(core) && !pieceSets.every((set) => set.includes(core)) && !normalizeForComparison(base).includes(core),
      );
      if (distinct) {
        used.add(distinct);
        result.set(entry.key, `${base} ${/\swith\s/i.test(base) ? 'and' : 'with'} ${distinct}`);
      } else if (tiers.size > 1) {
        result.set(entry.key, `${base}, ${formatTierLabel(entry.recommendation.tier).toLowerCase()}`);
      }
    });
  }

  return result;
}

function companionCores(recommendation: LookRecommendation): string[] {
  const pieces = [...(recommendation.keyPieces ?? []), ...(recommendation.shoes ?? [])];
  const cores: string[] = [];
  for (const raw of pieces) {
    const name = usableText(typeof raw === 'string' ? raw : raw?.display_name);
    if (!name) continue;
    const words = shortenGarmentDisplayName(cutAtProductSeparator(name)).split(' ');
    const core = (words.length > 2 ? [words[0], words[words.length - 1]].join(' ') : words.join(' ')).toLowerCase();
    if (core && !cores.includes(core)) cores.push(core);
  }
  return cores;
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
  const short = shortenGarmentDisplayName(cutAtProductSeparator(anchor));
  let words = short.split(' ');
  // Package 04 (#14): a product-listing anchor can run long — keep the
  // headline core to "<colour/lead word> <garment noun>" when it exceeds
  // three words ("White forti jacquard terry cotton camp shirt" -> "White
  // shirt"); the full name stays on the piece's own tile/detail sheet.
  if (words.length > 3) return [words[0], words[words.length - 1]].join(' ');
  const last = words[words.length - 1]?.toLowerCase();
  if (words.length > 2 && last && GENERIC_GARMENT_NOUNS.has(last)) {
    words = words.slice(0, -1);
  }
  return words.join(' ');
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

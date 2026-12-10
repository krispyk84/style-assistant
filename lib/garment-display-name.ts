// ── Concise garment display names — DESIGN.md's "Editorial Copywriting" ────
//
// The grid's visible garment name is a SHORTENED, deterministic rendering of
// the original AI recommendation text — never a second AI call, never a
// destructive edit. `AnatomyPiece.name` always keeps the full original
// string (shown in the piece's own detail sheet); this function only
// computes what the grid tile *displays*.
//
// The heuristic mirrors a handful of worked examples the design spec gave
// directly (e.g. "Textured off-white knit polo shirt" -> "Off-white knit
// polo"): drop a small stoplist of purely decorative filler words, collapse
// one specific redundant category suffix ("polo shirt" -> "polo"), drop a
// generic base-color word when a more specific shade word already implies
// it ("sage green" -> "sage"), and lead with whichever word is the
// recognizable color/shade so every name reads "color, then one descriptor,
// then the garment" — then render in sentence case. This is a conservative
// approximation, not a perfect parser: a compound like "pebble-grey" is left
// intact rather than guessed at, since collapsing it isn't safely
// generalizable (an equally plausible compound, "off-white", needs to stay
// whole). Never indiscriminately strips material/fit words that distinguish
// one garment from another.

const FILLER_WORDS = new Set([
  'textured', 'clean', 'soft', 'subtle', 'minimalist', 'matte', 'tapered', 'link', 'fitted', 'sleek',
]);

// Spelling normalization — Vesture's own convention is British spelling for
// color words ("grey," not "gray") throughout the rest of the app (see
// lib/outfit-color-swatch.ts's OUTFIT_COLOR_HEX, which already keys both).
const NORMALIZE_WORDS: Record<string, string> = {
  gray: 'grey',
};

// A trailing word dropped when it immediately follows the word on its left
// — the type word already implies the category ("polo shirt" -> "polo,"
// "tote bag" -> "tote," "turtleneck sweater" -> "turtleneck").
const REDUNDANT_SUFFIX_PAIRS: Record<string, string> = {
  polo: 'shirt',
  tote: 'bag',
  turtleneck: 'sweater',
};

// Recognizable, specific shade names — kept over a following generic base
// color word when the two appear adjacent ("sage green" -> "sage").
const SHADE_WORDS = new Set([
  'sage', 'taupe', 'olive', 'burgundy', 'mustard', 'rust', 'charcoal', 'ivory', 'cream', 'camel',
  'navy', 'teal', 'mint', 'coral', 'beige', 'khaki', 'maroon', 'lavender', 'indigo', 'mauve',
  'stone', 'dove', 'oat', 'sand', 'blush',
]);

// Generic base colors — dropped when directly preceded by one of the shade
// words above; otherwise a perfectly normal color word in its own right.
const BASE_COLOR_WORDS = new Set([
  'green', 'blue', 'red', 'yellow', 'orange', 'grey', 'gray', 'white', 'brown', 'pink', 'purple',
  'black', 'silver', 'gold',
]);

const COLOR_WORDS = new Set([...SHADE_WORDS, ...BASE_COLOR_WORDS]);

function stripPunctuation(word: string): string {
  return word.replace(/[.,!?;:]+$/g, '');
}

function isColorToken(word: string): boolean {
  const lower = stripPunctuation(word).toLowerCase();
  if (COLOR_WORDS.has(lower)) return true;
  // A hyphenated compound ("off-white", "pebble-grey") counts as a color
  // token for reordering purposes when its final part is a known color —
  // kept intact rather than split apart (see file header).
  const lastPart = lower.split('-').pop() ?? '';
  return COLOR_WORDS.has(lastPart);
}

/**
 * Vesture's editorial sentence case — first letter upper, the rest lower.
 * Display-only: the stored name is never modified. This is the same pass
 * `shortenGarmentDisplayName` applies as its final step, extracted so a
 * surface that shows the FULL name — the item's own detail heading — can
 * use the same formatting without the shortening.
 */
export function toSentenceCase(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
}

export function shortenGarmentDisplayName(original: string): string {
  const trimmed = original.trim();
  if (!trimmed) return trimmed;

  let words = trimmed.split(/\s+/);

  // 0. Normalize spelling variants in place (preserves word position;
  //    final sentence-case pass fixes capitalization regardless).
  words = words.map((word) => {
    const lower = stripPunctuation(word).toLowerCase();
    return NORMALIZE_WORDS[lower] ?? word;
  });

  // 1. Drop filler words, and "light"/"dark" specifically only when they
  //    directly precede a color word (an intensity qualifier, not a real
  //    distinguishing detail like "lightweight").
  words = words.filter((word, index) => {
    const lower = stripPunctuation(word).toLowerCase();
    if (FILLER_WORDS.has(lower)) return false;
    if ((lower === 'light' || lower === 'dark') && words[index + 1] && isColorToken(words[index + 1])) return false;
    return true;
  });

  // 2. Drop a generic base-color word immediately following a more specific
  //    shade word ("sage green" -> "sage").
  words = words.filter((word, index) => {
    const lower = stripPunctuation(word).toLowerCase();
    const prevLower = index > 0 ? stripPunctuation(words[index - 1]).toLowerCase() : '';
    return !(BASE_COLOR_WORDS.has(lower) && SHADE_WORDS.has(prevLower));
  });

  // 3. Collapse a known redundant trailing pair (REDUNDANT_SUFFIX_PAIRS —
  //    "polo shirt" -> "polo," "tote bag" -> "tote," "turtleneck sweater"
  //    -> "turtleneck").
  if (words.length >= 2) {
    const last = stripPunctuation(words[words.length - 1]).toLowerCase();
    const secondLast = stripPunctuation(words[words.length - 2]).toLowerCase();
    if (REDUNDANT_SUFFIX_PAIRS[secondLast] === last) {
      words = words.slice(0, -1);
    }
  }

  // 4. Lead with the color/shade word, when one exists and isn't already
  //    first — "Tailored ... taupe ... trousers" -> "taupe Tailored
  //    trousers" (color leads, descriptor and noun follow, in their
  //    original relative order).
  const colorIndex = words.findIndex(isColorToken);
  if (colorIndex > 0) {
    const [colorWord] = words.splice(colorIndex, 1);
    words.unshift(colorWord);
  }

  const joined = words.join(' ').replace(/\s+/g, ' ').trim();
  if (!joined) return trimmed;
  return toSentenceCase(joined);
}

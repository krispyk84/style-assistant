// ── Category display labels (Project Swiss Package 05 — #28) ────────────────
//
// A closet category is stored as a singular noun ("Bag", "Coat", "Blazer")
// — free text from the item form / AI autofill, also used as the grouping
// and filtering KEY throughout the Closet. Where a category names a GROUP
// of pieces (a gallery section heading, a category filter row, the
// filtered count line) it reads better plural: "Bags", "Coats".
//
// Presentation only. The stored category value, the grouping key, the
// filter selection and every comparison stay on the original string —
// this function is applied at the moment of rendering, never to data.
//
// Deliberately conservative: a label that already reads plural or is a
// mass noun ("Shoes", "Trousers", "Knitwear", "Other") is returned
// unchanged, and only the LAST word of a multi-word label is inflected
// ("Sport coat" → "Sport coats", "T-Shirt" → "T-Shirts").

// Mass nouns / collective labels that never take a plural.
const UNCOUNTABLE = new Set([
  'other', 'misc', 'miscellaneous', 'denim', 'jewelry', 'jewellery', 'clothing', 'luggage',
  'tailoring', 'leather', 'cashmere', 'uncategorized', 'uncategorised',
]);

// Irregular plurals for categories that actually occur in a wardrobe.
const IRREGULAR: Record<string, string> = {
  scarf: 'scarves',
};

function matchCase(source: string, plural: string): string {
  if (source.length > 1 && source === source.toUpperCase()) return plural.toUpperCase();
  if (source.charAt(0) === source.charAt(0).toUpperCase()) {
    return plural.charAt(0).toUpperCase() + plural.slice(1);
  }
  return plural;
}

function pluralizeWord(word: string): string {
  const lower = word.toLowerCase();
  if (!/[a-z]$/.test(lower)) return word;
  if (UNCOUNTABLE.has(lower)) return word;
  // "Knitwear", "Outerwear", "Footwear", "Eyewear", "Swimwear"…
  if (lower.endsWith('wear')) return word;
  if (IRREGULAR[lower]) return matchCase(word, IRREGULAR[lower]!);
  // "Dress" → "Dresses", "Glass" → "Glasses".
  if (lower.endsWith('ss')) return `${word}${matchSuffix(word, 'es')}`;
  // Anything else ending in "s" already reads plural: "Shoes", "Jeans",
  // "Trousers", "Shorts", "Sneakers", "Socks", "Sunglasses", "Accessories".
  if (lower.endsWith('s')) return word;
  // "Watch" → "Watches", "Sash" → "Sashes", "Box" → "Boxes".
  if (/(ch|sh|x|z)$/.test(lower)) return `${word}${matchSuffix(word, 'es')}`;
  // "Accessory" → "Accessories" (consonant + y); "Jersey" stays regular.
  if (/[^aeiou]y$/.test(lower)) return `${word.slice(0, -1)}${matchSuffix(word, 'ies')}`;
  return `${word}${matchSuffix(word, 's')}`;
}

function matchSuffix(word: string, suffix: string): string {
  return word.length > 1 && word === word.toUpperCase() ? suffix.toUpperCase() : suffix;
}

/** The plural display form of a stored (singular) category label. Display-only. */
export function pluralizeCategoryLabel(label: string): string {
  const trimmed = label.trim();
  if (!trimmed) return label;
  // Inflect the final word only, keeping everything before it verbatim
  // (including a hyphenated prefix: "T-Shirt" → "T-Shirts").
  const match = /^(.*?)([A-Za-z]+)$/.exec(trimmed);
  if (!match) return trimmed;
  const [, prefix, last] = match;
  return `${prefix}${pluralizeWord(last!)}`;
}

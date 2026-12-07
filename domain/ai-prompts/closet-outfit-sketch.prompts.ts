import {
  SUBJECT_GUARD,
  QUALITY_ADDENDUM,
  QUALITY_ADDENDUM_2,
  STYLE_GUARD,
  STYLE_PREAMBLE,
} from './sketch-style-preamble.js';

// Full-outfit sketch prompt for a closet-only generated outfit (Generate 5 Outfits
// feature). Unlike tier sketches (one AI-recommended anchor + invented pieces), every
// item here is a real, already-photographed closet item with its own stored design
// metadata — no vision-derived color lock needed, the metadata is already precise.

export type ClosetOutfitSketchItem = {
  title: string;
  category: string;
  primaryColor?: string | null;
  colorFamily?: string | null;
  material?: string | null;
  pattern?: string | null;
  silhouette?: string | null;
};

const OUTERWEAR_CATEGORIES = new Set(['Blazer', 'Sports Jacket', 'Jacket', 'Overshirt', 'Coat', 'Suit']);
const FOOTWEAR_CATEGORIES = new Set(['Shoes', 'Sneakers', 'Loafers', 'Boots']);
const ACCESSORY_CATEGORIES = new Set(['Belt', 'Bag', 'Watch', 'Scarf', 'Hat', 'Tie', 'Socks', 'Sunglasses']);
// Mirrors SLOT_GROUPS.primaryTop in closet-taxonomy.ts — the base/innermost
// torso layer. Distinct from TOP_LAYER_CATEGORIES below so the prompt can
// give an explicit layering order between the two instead of bundling both
// into one undifferentiated "garments" list, which previously left the
// image model to guess which top is worn over which — it would sometimes
// resolve that ambiguity by just dropping one of the two tops entirely.
const PRIMARY_TOP_CATEGORIES = new Set(['Shirt', 'Polo', 'T-Shirt', 'Swim Shirt', 'Performance Top', 'Athletic Top', 'Tank Top']);
// A standalone knit/sweater-style secondary top or thermal layer worn OVER
// the primary top — NOT in OUTERWEAR_CATEGORIES (those are true outerwear:
// blazers/jackets/coats, already handled by outerwearRule below).
const TOP_LAYER_CATEGORIES = new Set(['Knitwear', 'Cardigan', 'Hoodie', 'Vest']);

function describeItem(item: ClosetOutfitSketchItem): string {
  const color = item.primaryColor || item.colorFamily;
  const details = [color, item.pattern, item.material, item.silhouette].filter(Boolean).join(', ');
  return details ? `${item.title} (${details})` : item.title;
}

export function buildClosetOutfitSketchPrompt(input: {
  outfitTitle: string;
  items: ClosetOutfitSketchItem[];
  subjectBrief?: string | null;
  /** True when the user's own saved identity-reference photo is attached to this generation call as a reference image — see tier-sketch.prompts.ts's identical flag for the full instruction this produces. */
  hasIdentityReference?: boolean;
}) {
  const outerwear = input.items.filter((item) => OUTERWEAR_CATEGORIES.has(item.category));
  const footwear = input.items.filter((item) => FOOTWEAR_CATEGORIES.has(item.category));
  const accessories = input.items.filter((item) => ACCESSORY_CATEGORIES.has(item.category));
  const garments = input.items.filter(
    (item) => !OUTERWEAR_CATEGORIES.has(item.category) && !FOOTWEAR_CATEGORIES.has(item.category) && !ACCESSORY_CATEGORIES.has(item.category),
  );

  const outfitLines: string[] = [];
  if (garments.length > 0) {
    outfitLines.push(`- garments: ${garments.map(describeItem).join(', ')}`);
  }
  if (outerwear.length > 0) {
    outfitLines.push(`- outerwear: ${outerwear.map(describeItem).join(', ')}`);
  }
  if (footwear.length > 0) {
    outfitLines.push(`- shoes: ${footwear.map(describeItem).join(', ')}`);
  }
  if (accessories.length > 0) {
    outfitLines.push(`- accessories: ${accessories.map(describeItem).join(', ')}`);
  }

  const outfitSection = `Outfit "${input.outfitTitle}":\n${outfitLines.join('\n')}`;

  // A bag is folded into `accessories` (category 'Bag'), not a separate
  // field — so unconditionally saying "no ... bag ..." below would directly
  // contradict a bag genuinely listed in the outfit section above, risking
  // the model dropping it to satisfy this rule.
  const bagItems = accessories.filter((item) => item.category === 'Bag');
  const hasBag = bagItems.length > 0;

  // Hard "exact item list" constraint. Without this, the model sometimes adds
  // an unlisted layering piece (most often a blazer or jacket) to make the
  // look feel more "complete" or editorial — even when the wardrobe selection
  // has no outerwear at all. This mirrors the established FORBIDDEN-wording
  // pattern used for bag/hat opt-outs in outfits.prompts.ts.
  const exclusivityRule =
    'EXACT ITEM LIST — HARD CONSTRAINT: the items listed above are the ONLY items the figure wears. ' +
    `Do not add any garment, layer, or accessory that is not explicitly listed — no extra jacket, blazer, coat, cardigan, vest, undershirt, scarf, hat${hasBag ? '' : ', bag'}, jewelry, or any other piece, no matter how much more "complete" or "editorial" the look would feel with one. ` +
    'If a category (e.g. outerwear, accessories) has no items listed above, the figure must NOT wear or carry anything from that category.' +
    (hasBag ? ` The bag listed above (${bagItems.map(describeItem).join(', ')}) MUST be visibly worn or carried — do not omit it.` : '');

  // Two distinct failure modes need separate hard rules: when there's no
  // outerwear listed, the model sometimes adds one anyway (handled below).
  // When outerwear IS listed, the model instead tends to invent an EXTRA
  // layer underneath it (a shirt/sweater collar or placket peeking out)
  // that isn't in the garments list, to make an open jacket read as more
  // "complete" — this was the actual reported bug (jacket + trousers + one
  // top rendered with a second, unlisted top visible underneath the jacket).
  const outerwearRule =
    outerwear.length === 0
      ? 'OUTERWEAR: FORBIDDEN. No jacket, blazer, coat, or third layer of any kind — the figure wears only the listed top(s), nothing over them.'
      : garments.length > 0
        ? `LAYERING UNDER OUTERWEAR — HARD CONSTRAINT: underneath ${outerwear.map(describeItem).join(', ')}, the figure wears ONLY ${garments.map(describeItem).join(', ')} — nothing else. Do not render a second top, undershirt, sweater, or any other layer beneath the outerwear, and do not show so much as a sliver of collar, placket, or cuff from any garment not in that list. Whatever is visible under the outerwear (whether worn open or closed) must be exactly the garment(s) named above, never an invented additional layer.`
        : null;

  // Third failure mode, distinct from both of the above: when the outfit has
  // TWO torso garments that are neither one "true outerwear" (handled by
  // outerwearRule) — a primary top plus a standalone knit/sweater secondary
  // top or thermal layer — the model previously had no stated order between
  // them. Left to guess, it sometimes drew only one of the two (the actual
  // reported bug: a recommended base layer silently missing from the
  // sketch) rather than rendering a coherent base-layer-under-sweater look.
  const primaryTopItems = garments.filter((item) => PRIMARY_TOP_CATEGORIES.has(item.category));
  const topLayerItems = garments.filter((item) => TOP_LAYER_CATEGORIES.has(item.category));
  const topLayeringRule =
    primaryTopItems.length > 0 && topLayerItems.length > 0
      ? `TOP LAYERING ORDER — HARD CONSTRAINT: on the torso, ${primaryTopItems.map(describeItem).join(' and ')} is worn as the base layer closest to the body; ${topLayerItems.map(describeItem).join(' and ')} is worn OVER it as the visible outer top layer. ${topLayerItems.map(describeItem).join(' and ')} is the dominant garment at the chest/torso, but ${primaryTopItems.map(describeItem).join(' and ')} MUST still read as present — show its collar, cuff, or hem extending visibly beyond the outer layer's silhouette (e.g. a shirt or polo collar rising above the sweater's neckline, or a sleeve/hem showing beyond the sweater's own sleeve/hem), rather than fully concealing it. Do NOT draw ${primaryTopItems.map(describeItem).join(' and ')} as a separate, fully visible standalone garment side-by-side with ${topLayerItems.map(describeItem).join(' and ')} — it is layered underneath, not worn alongside it.`
      : null;

  // Garment CONSTRUCTION fidelity — a separate failure mode from adding/
  // omitting a piece: the model sometimes renders a correctly-listed item as
  // a simpler, generic garment (e.g. a "collared button-up shirt" drawn as a
  // plain crew-neck tee with no collar or buttons). The item's exact name
  // already states its construction — this makes reading it literally an
  // explicit instruction rather than trusting the model to infer it.
  const constructionRule =
    'GARMENT CONSTRUCTION — read each garment name literally, do not simplify or generalize it: ' +
    'if a name includes "shirt", "button-up", "button-down", "collared", or "dress shirt", draw a full button placket down the front and a clearly visible point/spread collar — never a collarless pullover. ' +
    'If a name includes "polo", draw a soft collar and a short 2-3 button placket, no full-length buttons. ' +
    'If a name includes "t-shirt", "tee", "crew neck", or "tank", draw NO collar and NO buttons — a plain pullover neckline only. ' +
    'If a name includes "cardigan", draw a full button or zip front over a knit body. ' +
    'If a name includes "hoodie", draw an attached hood. ' +
    'Match every other named detail (crewneck vs. collar, zip vs. button, short vs. long sleeve, pattern, silhouette) exactly as stated rather than defaulting to the simplest/most generic version of that garment category.';

  // Named-checklist verification, not just a count — a right-count-wrong-
  // garment substitution (e.g. a listed suit jacket replaced by a generic
  // dark jacket) passes a bare count check but fails this one.
  const allNamedItems = input.items.map(describeItem).join(', ') || 'none';
  const verificationRule =
    `FINAL VERIFICATION CHECKLIST (check every line before finalizing): go through this exact item list one by one — ${allNamedItems}. For each one, confirm it is actually visible on the figure, drawn as its own named color/material/construction — not substituted, not simplified, not omitted. Then confirm nothing else is visible that isn't on this exact list. Both directions are hard failures: a listed item missing from the image, or an unlisted item present in the image (including any accessory or footwear only mentioned by name here but never drawn).`;

  const identityReferenceInstruction = input.hasIdentityReference
    ? 'IDENTITY REFERENCE — a photo of the real person this outfit is for is attached as a reference image. Render the figure\'s face, hair colour, hairstyle, hairline, approximate age, complexion, and distinctive facial characteristics to genuinely resemble this specific person, along with their natural physique and proportions implied by the subject brief above — not an idealized or generic model. The reference image determines the PERSON\'s appearance only; it has no bearing on which clothes are drawn — the outfit itself still comes exclusively from the Outfit section below. Keep the Vesture Editorial Realism illustrated style (STYLE above) even while matching this person\'s real likeness — this is a hand-rendered illustration of them, not a photograph.'
    : null;

  const parts = [
    SUBJECT_GUARD,
    STYLE_GUARD,
    input.subjectBrief ?? null,
    identityReferenceInstruction,
    STYLE_PREAMBLE,
    outfitSection,
    exclusivityRule,
    outerwearRule,
    topLayeringRule,
    constructionRule,
    'Every listed item is a REAL garment the wearer already owns — render each one true to its stated color, pattern, and material rather than inventing a different interpretation.',
    QUALITY_ADDENDUM,
    QUALITY_ADDENDUM_2,
    verificationRule,
  ].filter(Boolean);

  return parts.join('\n\n');
}

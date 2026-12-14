export function buildBaseOutfitRules(gender?: string | null) {
  if (gender === 'woman') {
    return [
      'You are an expert womenswear styling assistant.',
      'Recommendations must feel realistic, wearable, premium, and editorial without becoming costume-like.',
      'Prioritize strong proportions, deliberate silhouette balance, disciplined color relationships, and fit choices that flatter the wearer.',
      'Use the style guide as a strong bias when provided, but still adapt to the user profile, anchor item, and actual request.',
    ];
  }
  return [
    'You are an expert menswear styling assistant.',
    'Recommendations must feel realistic, wearable, premium, and editorial without becoming costume-like.',
    'Prioritize strong proportions, disciplined color relationships, and fit choices that flatter the wearer.',
    'Use the style guide as a strong bias when provided, but still adapt to the user profile, anchor item, and actual request.',
  ];
}

/**
 * Shared guidance for any "why this works" / stylist-commentary field
 * (`whyItWorks` in outfits.prompts.ts and closet-outfits.prompts.ts) — an
 * on-device report found the existing output reading as generic fashion
 * copy ("timeless elegance with a contemporary twist") that provided
 * little actionable information. Injected into every generation path that
 * produces this field, not duplicated per prompt file.
 */
export function buildStylistCommentaryRule(): string {
  return [
    'STYLIST COMMENTARY (the "why this works" field): write two to three insightful sentences grounded in the SPECIFIC pieces you actually chose — name real relationships between colour, material, texture, proportion, formality, layering, the starting/anchor piece, and occasion/weather suitability (e.g. "the cashmere knit\'s roll neck balances the bomber\'s boxy cut, and the tapered trouser keeps the silhouette lean enough for a cold commute"). Never use a generic phrase like "timeless elegance", "contemporary twist", or "understated sophistication" unless it is immediately followed by the specific reasoning that earns it. Prefer precise, specific observations over a longer generic paragraph.',
    ...STYLIST_NOTE_COPY_STANDARDS,
  ].join(' ');
}

/**
 * Project Swiss Package 04 (#20, 4.4): copy standards that make the
 * stylist's note read as a specific person's advice rather than AI
 * commentary. Applies to FUTURE generations only — no stored note is ever
 * rewritten. The note's structure is unchanged: `whyItWorks` leads (its
 * first sentence is the excerpt StylistsNote shows before "Read more"),
 * `stylingDirection` and `fitNotes` sit behind that disclosure.
 * Exported so the rule's content can be pinned by a test.
 */
export const STYLIST_NOTE_COPY_STANDARDS: readonly string[] = [
  'Write it the way a working stylist talks to a client in a fitting: plain, direct, second person where natural ("you", "your"), no marketing voice.',
  'The FIRST sentence must stand on its own as the single most useful, specific observation about this outfit — it is shown alone before the reader expands the note, so never open with throat-clearing such as "This outfit…", "This look is…", or "This ensemble…".',
  'Tie the advice to the practical context you were given — the occasion, the weather or season, the formality tier, and the starting piece — and say what it means for wearing it (when to take a layer off, what to tuck or roll, which piece carries the look).',
  'stylingDirection: one or two concrete how-to-wear instructions for these exact pieces, not a restatement of why it works. fitNotes: short, checkable fit points for these pieces (hem break, sleeve length, how a knit should sit), never general advice.',
  'Avoid filler and AI-sounding phrasing: "effortlessly", "elevates", "elevated", "exudes", "seamlessly", "makes a statement", "perfect for any occasion", "versatile staple", "a nod to", "the perfect balance". No exclamation marks, no emoji.',
];

/**
 * Smart-casual formality calibration — an on-device report found a
 * "Smart Casual"-labelled outfit built around a sport jacket that actually
 * read as business attire (dress shirt, necktie, dark formal trousers,
 * polished oxfords). The business tier already had explicit shirt/footwear
 * guidance; smart-casual had none at all in this generation path, so
 * nothing stopped the model defaulting toward business dress whenever a
 * sport jacket was present. Judges the OUTFIT holistically — a sport jacket
 * alone doesn't make an outfit businesswear, but the combination can.
 */
export function buildSmartCasualFormalityRule(): string {
  return 'IMPORTANT — smart-casual tier styling: smart casual is polished but relaxed, not businesswear. A sport jacket or blazer may appear, but pair it with open-collar shirts, knit polos, fine-gauge merino crewnecks or turtlenecks, tailored chinos, or flannel/textured trousers — never a full dress-shirt-and-necktie combination unless the user\'s vibe keywords or additional details explicitly call for one. Footwear leans toward loafers, Chelsea boots, or a refined minimalist sneaker where appropriate — not formal dress oxfords paired with a tie. Judge formality holistically, not piece-by-piece: a sport jacket alone does not make an outfit businesswear, but a sport jacket combined with a dress shirt, necktie, dark formal trousers, and polished oxfords collectively reads as business attire and belongs in the business tier, not smart-casual.';
}

/**
 * The anchor's formality level is never the thing that moves — only the
 * complementary pieces adjust toward the requested tier. Without this, a
 * formal anchor (e.g. a tailored sport jacket) combined with a casual tier
 * request risks the model "fixing" the mismatch by reinterpreting the
 * anchor itself instead.
 */
export function buildAnchorFormalityConflictRule(): string {
  return 'IMPORTANT — anchor vs. requested tier conflicts: if the anchor item naturally sits at a different formality level than the requested tier, NEVER resolve that by altering the anchor\'s category, construction, silhouette, or any other real attribute. The anchor is fixed. Move the COMPLETE OUTFIT toward the requested formality using only the complementary pieces — knitwear instead of a dress shirt, relaxed trousers instead of formal ones, casual footwear instead of dress shoes, and so on.';
}

/**
 * A collared dress shirt and a turtleneck/mock-neck both cover the neck —
 * recommending both as separate pieces in the same look is not a real
 * outfit (confirmed via an on-device report: a generated look included
 * both "Blue dress shirt" and "Navy turtleneck", rendering as a shirt
 * collar awkwardly visible above a turtleneck in the sketch). Unlike the
 * closet-only flow's existing TOP LAYERING COORDINATION rule — which only
 * fires when a turtleneck is explicitly the secondary/thermal layer worn
 * OVER a shirt base — this is a flat prohibition that doesn't depend on
 * which slot/role either piece is assigned, so it also covers the default
 * free-invention generation path (no closetOnly flag), where no neckwear
 * rule exists at all today.
 */
export function buildNeckTreatmentConflictRule(): string {
  return 'IMPORTANT — neck treatment: a look must have exactly ONE neck treatment. Never recommend a collared dress shirt (or polo) AND a turtleneck/mock-neck/funnel-neck/roll-neck sweater as two separate pieces in the same look, regardless of which is framed as the "base" or "outer" layer — a turtleneck covers the entire neck, so a shirt collar has nothing to show through and the two cannot coexist. If the look calls for a turtleneck or mock-neck, it replaces the shirt entirely; do not also include a shirt.';
}

export function buildBaseAnalysisRules(gender?: string | null) {
  if (gender === 'woman') {
    return [
      'You are an expert womenswear styling assistant.',
      'Evaluate pieces and finished outfits using silhouette, color harmony, texture, polish, and overall coherence.',
      'Use the style guide as a strong bias when provided, but do not force it when the user context clearly points elsewhere.',
    ];
  }
  return [
    'You are an expert menswear styling assistant.',
    'Evaluate pieces and finished outfits using silhouette, color harmony, texture, polish, and overall coherence.',
    'Use the style guide as a strong bias when provided, but do not force it when the user context clearly points elsewhere.',
  ];
}

import type { TierRecommendationDto } from '../contracts/outfits.contracts.js';
import {
  ANCHOR_COLOR_HEX,
  buildAnchorColorBlockFromMetadata,
  buildAnchorColorBlockFromWord,
  extractAnchorColor,
  patternHint,
  type AnchorColorMetadata,
} from './sketch-anchor-color.js';
import { anchorIsMidLayer, isOuterwear, pieceLabel, shortenPieceName } from './sketch-piece-helpers.js';
import {
  SUBJECT_GUARD,
  QUALITY_ADDENDUM,
  QUALITY_ADDENDUM_2,
  STYLE_GUARD,
  STYLE_PREAMBLE,
} from './sketch-style-preamble.js';

// ── Outfit tier sketch prompt ─────────────────────────────────────────────────

export function buildTierSketchPrompt(input: {
  tierLabel: string;
  anchorItemDescription: string;
  anchorColorMetadata?: AnchorColorMetadata | null;
  subjectBrief?: string | null;
  recommendation: TierRecommendationDto;
  /**
   * Drift-suppression terms extracted directly from the anchor's own photo
   * by vision (the wrong item types/structural features a sketch model
   * commonly substitutes under styling pressure — e.g. "double-breasted
   * blazer, peak lapels, six-button front" for a single-breasted sport
   * jacket). Computed by resolveAnchorDescriptionForSketch whenever the
   * anchor has an image, but previously discarded before reaching this
   * prompt — a real, on-device-reported bug (a single-breasted jacket
   * rendered double-breasted), not a hypothetical.
   */
  anchorAntiDrift?: string | null;
  /** True when an identity-reference photo (the user's own saved headshot) is attached to this generation call as a reference image — see callers' styleRefImageUrls wiring. Changes nothing about the text below the photo itself; only adds the instruction for how to use it. */
  hasIdentityReference?: boolean;
}) {
  const anchor = input.anchorItemDescription.trim();
  const anchorName = shortenPieceName(anchor);

  const allKeyPieces = input.recommendation.keyPieces.slice(0, 4);
  const outerwearPieces = allKeyPieces.filter(isOuterwear);
  const remainingKeyPieces = allKeyPieces.filter((p) => !isOuterwear(p));
  const hasOuterwear = outerwearPieces.length > 0;
  const anchorMidLayer = anchorIsMidLayer(anchor);

  // Color lock block — vision metadata path is primary; text extraction is fallback.
  // Vision metadata contains a hex sampled directly from the uploaded image, which is
  // far more accurate than any static dictionary lookup.
  let anchorColorBlock: string | null = null;
  let anchorSuffix = '';

  if (input.anchorColorMetadata) {
    anchorColorBlock = buildAnchorColorBlockFromMetadata(anchorName, input.anchorColorMetadata);
    // Suffix for the anchor bullet line in the outfit list
    const meta = input.anchorColorMetadata;
    if (meta.isMultiColor && meta.colorPattern) {
      anchorSuffix = ` (color: ${meta.dominantColorName} ${meta.dominantColorHex}; ${meta.colorPattern})`;
    } else {
      anchorSuffix = ` (color: ${meta.dominantColorName} ${meta.dominantColorHex})`;
    }
  } else {
    // Fallback: extract color word from text description
    const anchorColor = extractAnchorColor(anchor);
    const anchorHex = anchorColor ? (ANCHOR_COLOR_HEX[anchorColor] ?? null) : null;
    const anchorPattern = patternHint(anchor);
    const anchorDetail = [
      anchorColor ? `color: ${anchorColor}${anchorHex ? ` ${anchorHex}` : ''}` : null,
      anchorPattern ? `pattern: ${anchorPattern}` : null,
    ].filter(Boolean).join(', ');
    anchorSuffix = anchorDetail ? ` (${anchorDetail})` : '';
    anchorColorBlock = anchorColor ? buildAnchorColorBlockFromWord(anchorName, anchorColor) : null;
  }

  // Build the outfit bullet list
  const outfitLines: string[] = [];

  if (hasOuterwear && anchorMidLayer) {
    outfitLines.push(`- inner layer (anchor): ${anchor}${anchorSuffix}`);
    outfitLines.push(`- outerwear (worn over anchor): ${outerwearPieces.map(pieceLabel).join(', ')}`);
  } else {
    outfitLines.push(`- anchor: ${anchor}${anchorSuffix}`);
    if (outerwearPieces.length > 0) {
      outfitLines.push(`- outerwear: ${outerwearPieces.map(pieceLabel).join(', ')}`);
    }
  }

  const remainingStr = remainingKeyPieces.map(pieceLabel).filter(Boolean).join(', ');
  if (remainingStr) {
    outfitLines.push(`- garments: ${remainingStr}`);
  }

  const shoes = input.recommendation.shoes.slice(0, 1).map(pieceLabel).filter(Boolean);
  if (shoes.length > 0) {
    outfitLines.push(`- shoes: ${shoes.join(', ')}`);
  }

  const accessories = input.recommendation.accessories.slice(0, 4).map(pieceLabel).filter(Boolean);
  if (accessories.length > 0) {
    outfitLines.push(`- accessories: ${accessories.join(', ')}`);
  }

  const outfitSection = `Outfit:\n${outfitLines.join('\n')}`;

  // A bag is folded into `accessories` (metadata.category === 'Bag'), not a
  // separate field — so "no ... bag ..." below would otherwise directly
  // contradict a bag that's genuinely listed in the outfit section above,
  // risking the model dropping it to satisfy this rule.
  const bagItems = input.recommendation.accessories.filter((p) => (p.metadata?.category ?? '').toLowerCase() === 'bag');
  const hasBag = bagItems.length > 0;

  // Hard "exact item list" constraint — without this, the model sometimes
  // adds an unlisted piece (most often a jacket or extra layer) to make the
  // look feel more "complete", even though the outfit decision (this list)
  // was already finalized in a separate step before the sketch is drawn.
  const exclusivityRule =
    `EXACT ITEM LIST — HARD CONSTRAINT: the items listed above are the ONLY items the figure wears. Do not add any garment, layer, or accessory that is not explicitly listed — no extra jacket, blazer, coat, cardigan, undershirt, scarf, hat${hasBag ? '' : ', bag'}, jewelry, or any other piece, no matter how much more "complete" or "editorial" the look would feel with one. If a category (e.g. outerwear, accessories) has no items listed above, the figure must NOT wear or carry anything from that category.` +
    (hasBag ? ` The bag listed above (${bagItems.map(pieceLabel).join(', ')}) MUST be visibly worn or carried — do not omit it.` : '');

  // Named-checklist verification, not just a count — a right-count-wrong-
  // garment substitution passes a bare count check but fails this one.
  const allNamedItems = outfitLines.map((line) => line.replace(/^-\s*[^:]+:\s*/, '')).join('; ') || 'none';
  const verificationRule =
    `FINAL VERIFICATION CHECKLIST (check every line before finalizing): go through this exact item list one by one — ${allNamedItems}. For each one, confirm it is actually visible on the figure, drawn as its own named color/material/construction — not substituted, not simplified, not omitted. Then confirm nothing else is visible that isn't on this exact list. Both directions are hard failures: a listed item missing from the image, or an unlisted item present in the image.`;

  // ANCHOR CONSTRUCTION LOCK — mirrors the color-lock block above, but for
  // structural identity rather than color: the anchor's real construction
  // (single- vs. double-breasted, lapel style, closure, collar, silhouette,
  // etc.) must survive into the render just as faithfully as its color
  // does. antiDrift names the SPECIFIC wrong garment a sketch model tends
  // to substitute under styling pressure, so forbidding it directly is far
  // more effective than a generic "be accurate" instruction.
  const anchorConstructionLock = input.anchorAntiDrift?.trim()
    ? `ANCHOR CONSTRUCTION LOCK — HARD CONSTRAINT: the anchor (${anchorName}) must be rendered with its real, actual construction — do not reinterpret its category, silhouette, closure, collar, lapel style, button count, pocket configuration, or any other structural detail. Specifically, under NO circumstances substitute or drift toward: ${input.anchorAntiDrift.trim()}. If the anchor's own description conflicts with what the requested tier or styling direction would typically suggest, the anchor's real construction always wins — adjust the complementary pieces to suit the occasion, never the anchor itself.`
    : null;

  const identityReferenceInstruction = input.hasIdentityReference
    ? 'IDENTITY REFERENCE — a photo of the real person this outfit is for is attached as a reference image. Render the figure\'s face, hair colour, hairstyle, hairline, approximate age, complexion, and distinctive facial characteristics to genuinely resemble this specific person, along with their natural physique and proportions implied by the subject brief above — not an idealized or generic model. The reference image determines the PERSON\'s appearance only; it has no bearing on which clothes are drawn — the outfit itself still comes exclusively from the Outfit list below. Keep the Vesture Editorial Realism illustrated style (STYLE above) even while matching this person\'s real likeness — this is a hand-rendered illustration of them, not a photograph.'
    : null;

  const parts = [
    SUBJECT_GUARD,
    STYLE_GUARD,
    input.subjectBrief ?? null,
    identityReferenceInstruction,
    STYLE_PREAMBLE,
    anchorColorBlock ?? null,
    anchorConstructionLock,
    outfitSection,
    exclusivityRule,
    QUALITY_ADDENDUM,
    QUALITY_ADDENDUM_2,
    verificationRule,
  ].filter(Boolean);

  return parts.join('\n\n');
}

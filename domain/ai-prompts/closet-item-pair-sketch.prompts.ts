// ── Closet item PAIR sketch prompt ──────────────────────────────────────────
// For a user-created "set" closet item (e.g. a blazer + trousers paired into
// a suit) — two existing closet items combined into one NEW closet item.
// Visually this belongs with the single closet-item illustrations
// (closet-item-sketch.prompts.ts): an isolated product sketch, no figure, no
// mannequin — NOT the worn-outfit style used by closet-outfit-sketch.prompts.ts,
// since this renders as one entry in "My Closet" alongside individual items,
// not a recommended look shown on a body.

import { CLOSET_ITEM_QUALITY_ADDENDUM } from './closet-item-sketch.prompts.js';

export type ClosetItemPairPiece = {
  title: string;
  category: string;
  primaryColor?: string | null;
  colorFamily?: string | null;
  material?: string | null;
  pattern?: string | null;
  silhouette?: string | null;
};

// Vesture Editorial Realism -- same visual system as the single closet-item
// illustrations (closet-item-sketch.prompts.ts) and the outfit sketches
// (sketch-style-preamble.ts), minus the human figure. See DESIGN.md
// "Outfit sketch illustration style."
const PAIR_STYLE_PREAMBLE =
  'Create a consistent editorial fashion product illustration in the exact same visual language across generations: Vesture Editorial Realism -- a sophisticated, hand-rendered fine-art illustration with a subtle painterly finish and accurate, realistic proportions. ' +
  'Confident, deliberate linework beneath restrained, controlled color and tonal shading -- the quality of a contemporary luxury fashion lookbook product page. ' +
  'NOT a cartoon, NOT a flat vector graphic, NOT exaggerated or stylized, and NOT a literal fully photorealistic photograph -- the hand-rendered, illustrated quality must stay visible even though proportions and material are accurate. ' +
  'Background: a seamless, near-white to very light neutral-grey studio backdrop -- clean, minimal, and consistent across every set. No paper grain, no decorative watercolor wash or bloom, no beige or warm toned-paper vignette, no environment or scenery of any kind. Only a soft, subtle, natural grounding shadow beneath the pieces -- nothing else breaks the backdrop. ' +
  'Apply richly saturated, true-to-life garment color with precise tonal shading at folds, seams, edges, and shadow areas -- no pigment pooling, bleeding, or bloom. ' +
  'Fabric textures, weave patterns, stitching, and material sheen should be rendered with high fidelity. ' +
  'The overall image must be tactile, refined, and editorial — like a page from a luxury fashion lookbook. ' +
  'Avoid sterile negative space, hard digital edges, glossy rendering, flat color blocking, cartoon polish, or overly neat app-illustration treatment. ' +
  'The subject is a matched two-piece SET, not a single item and not a full worn outfit — there is NO figure, NO mannequin, NO body, NO face, NO hands anywhere in the image. ' +
  'Render both pieces together in one cohesive product composition so it reads as ONE clothing set photographed together for a product page, not two separate isolated product shots stitched into one frame. ' +
  // A real, reported bug: the earlier wording offered "side by side, or the
  // lower piece laid flat below the upper piece" as two equally valid
  // layouts -- picking the stacked option wasn't a rule violation at all,
  // producing a visibly inconsistent result across different suit pairs
  // (one rendered side by side, another rendered jacket-above-trousers).
  // Narrowed to side-by-side only, same lesson as the single-shoe fix in
  // closet-item-sketch.prompts.ts (single OR pair -> single-only).
  'COMPOSITION — HARD CONSTRAINT: arrange the two pieces SIDE BY SIDE, left and right, each fully visible with clear horizontal separation between them -- NEVER one above/below the other, regardless of which piece is which. Together, the two pieces should fill approximately 75-85% of the canvas at its widest and tallest points -- maximize their presence in frame while keeping a clearly visible, even margin of backdrop on all four sides around the pair, with no part of either piece (including sleeves, straps, ties, collars, hems, or cuffs) touching or crossing the frame edge. A small set adrift in a large empty backdrop is a composition failure, but so is any part of either piece touching the frame edge. Render BOTH pieces fully within frame with nothing cropped off on any side -- if the pair as initially arranged would extend beyond the canvas, pull back and scale the whole arrangement down rather than letting any edge, sleeve, or hem reach the boundary. ' +
  'Do NOT stack, layer, or place one piece above/below, directly behind, or underneath the other in a way that hides, crops, or obscures any part of either piece — every silhouette edge of both pieces must be fully readable, with no overlap between the two garments and no vertical stacking of one piece over the other. ' +
  'If in doubt, favor more horizontal separation between the two pieces over any vertical or "worn together" arrangement.' +
  'Keep the same Vesture Editorial Realism aesthetic as the other closet-item and outfit illustrations so this image belongs to the exact same visual system.';

// Same recency-reinforcement reasoning used elsewhere in this prompt system
// (e.g. closet-item-sketch.prompts.ts's footwear/trouser FINAL REMINDER
// lines) -- a single mid-prompt mention of "side by side" was not reliably
// holding against the model's own layout instincts for a two-piece set, so
// it is restated as the very last line of the prompt too.
const PAIR_FINAL_REMINDER =
  'FINAL REMINDER: arrange the two pieces SIDE BY SIDE (left and right), never one stacked above/below the other.';

function describeItem(item: ClosetItemPairPiece): string {
  const color = item.primaryColor || item.colorFamily;
  const details = [color, item.pattern, item.material, item.silhouette].filter(Boolean).join(', ');
  return details ? `${item.title} (${details})` : item.title;
}

export function buildClosetItemPairSketchPrompt(input: {
  setTitle: string;
  items: ClosetItemPairPiece[];
  /** True when the two source items' own existing photos/sketches are attached as reference images to this request. */
  hasReferenceImages?: boolean;
  /**
   * When set, both pieces are rendered in this single shade as a genuine
   * coordinated set, overriding any color mismatch between the two source
   * items (a real suit's jacket and trousers are cut from one matching
   * fabric, even if the two closet items photographed slightly differently).
   * Used for suit pairs; everything else about each reference image (pattern,
   * material, construction, silhouette) still applies.
   */
  matchColor?: string | null;
}): string {
  const itemLines = input.items
    .map((item, index) => `- piece ${index + 1} (${item.category}): ${describeItem(item)}`)
    .join('\n');

  const referenceRule = input.hasReferenceImages
    ? 'REFERENCE IMAGES — GROUND TRUTH: the attached images show the two ACTUAL pieces this set is made from, in order (image 1 = piece 1, image 2 = piece 2, matching the list below). ' +
      'Render each piece true to its reference image — pattern, silhouette, construction detail, and material — reinterpreted only in the watercolor-sketch treatment, never redesigned or genericized. ' +
      (input.matchColor ? 'Color is the one exception to this — see the COLOR rule below. ' : 'Match each piece\'s exact color from its reference image. ') +
      'The text descriptions below are supplementary context, not a substitute for what the reference images show.'
    : null;

  const colorMatchRule = input.matchColor
    ? `COLOR — HARD CONSTRAINT: this is a genuine matching set, cut from one coordinated fabric color. Render BOTH pieces in the exact same true "${input.matchColor}" shade, even where the reference images show the two source items in slightly different actual shades — a real suit's jacket and trousers never mismatch. Keep pattern, material texture, construction detail, and silhouette faithful to each piece's own reference image; override ONLY the color so both pieces read as one unified fabric.`
    : null;

  const exclusivityRule =
    'EXACT TWO-PIECE SET — HARD CONSTRAINT: render ONLY the two pieces listed below, combined. ' +
    'Do not add a third garment, layer, or accessory of any kind — no shirt, undershirt, sweater, tie, belt, shoes, bag, or jewelry unless it is explicitly one of the two pieces listed.';

  const parts = [
    PAIR_STYLE_PREAMBLE,
    referenceRule,
    colorMatchRule,
    `Set "${input.setTitle}":\n${itemLines}`,
    exclusivityRule,
    CLOSET_ITEM_QUALITY_ADDENDUM,
    'Render this as a collectible editorial product sketch of a matched two-piece set in the same watercolor-paper style system as the other closet illustrations — both pieces isolated together, fully visible, color-accurate, and materially specific. No body, no mannequin, no worn presentation.',
    PAIR_FINAL_REMINDER,
  ].filter(Boolean);

  return parts.join('\n\n');
}

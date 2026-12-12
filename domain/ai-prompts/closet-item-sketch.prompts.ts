// ── Closet item sketch prompts ────────────────────────────────────────────────
// Four-part structure matching the outfit sketch system:
// Part 1: CLOSET_ITEM_STYLE_PREAMBLE (fixed visual language)
// Part 2: Item block (dynamic — built per item)
// Part 3: CLOSET_ITEM_QUALITY_ADDENDUM (rendering quality + color fidelity)
// Part 4: CLOSET_ITEM_COMPOSITION_RULES (framing + category-specific layout)

// Vesture Editorial Realism -- same visual system as the outfit sketches
// (domain/ai-prompts/sketch-style-preamble.ts), minus the human figure: a
// single-item product rendering rather than a worn look. See DESIGN.md
// "Outfit sketch illustration style."
export const CLOSET_ITEM_STYLE_PREAMBLE =
  'Create a consistent editorial fashion product illustration in the exact same visual language across generations: Vesture Editorial Realism -- a sophisticated, hand-rendered fine-art illustration with a subtle painterly finish and accurate, realistic proportions. ' +
  'Confident, deliberate linework beneath restrained, controlled color and tonal shading -- the quality of a contemporary luxury fashion lookbook product page. ' +
  'NOT a cartoon, NOT a flat vector graphic, NOT exaggerated or stylized, and NOT a literal fully photorealistic photograph -- the hand-rendered, illustrated quality must stay visible even though proportions and material are accurate. ' +
  'Background: a seamless, near-white to very light neutral-grey studio backdrop -- clean, minimal, and consistent across every item. No paper grain, no decorative watercolor wash or bloom, no beige or warm toned-paper vignette, no environment or scenery of any kind. Only a soft, subtle, natural grounding shadow beneath the item -- nothing else breaks the backdrop. ' +
  'Apply richly saturated, true-to-life garment color with precise tonal shading at folds, seams, edges, and shadow areas -- no pigment pooling, bleeding, or bloom. ' +
  'Fabric textures, weave patterns, stitching, hardware, sole construction, watch case structure, and material sheen should be rendered with high fidelity. ' +
  'The overall image must be tactile, refined, and editorial — like a page from a luxury fashion lookbook. ' +
  'Avoid sterile negative space, hard digital edges, glossy rendering, flat color blocking, cartoon polish, or overly neat app-illustration treatment. ' +
  'The subject is a single closet item, not a full outfit. Render one isolated wardrobe item as the primary focus, filling approximately 75-85% of the canvas at its widest and tallest points -- maximize the subject\'s presence in frame while keeping a clearly visible, even margin of backdrop on all four sides. A small, centered product floating in a mostly empty frame is a composition failure, but so is any part of the item touching or crossing the frame edge. If the item has a strap, lace, cord, belt, or other long extending part, curve or fold it inward so the whole piece -- including that part -- stays safely within the margin; never stretch it taut edge-to-edge. ' +
  'Render the entire item fully within frame: nothing may be cropped off on the left, right, top, or bottom, under any circumstances. Leave a comfortable, generous margin of negative space around the object on every side -- use a slightly pulled-back composition rather than an aggressively tight or dramatic editorial crop. Ensure the full silhouette is visible, including every extremity: handles, straps, soles, sleeves, hems, collars, cuffs, buckles, flaps, corners, and edges. The object must be fully contained inside the canvas with a comfortable margin; if the item as initially composed would extend beyond the image boundaries, pull the camera back and scale the whole item down until it does not. Prioritize complete visibility of the whole item over a dramatic, tightly-cropped composition. ' +
  'The item should feel elevated, collectible, and fashion-editorial. ' +
  'Keep the same Vesture Editorial Realism aesthetic as the outfit sketches so the closet-item image and outfit image belong to the exact same visual system.';

export const CLOSET_ITEM_QUALITY_ADDENDUM =
  'Push the rendering toward a more elevated, fashion-editorial product sketch. ' +
  'Make the subject feel luxurious, stylish, modern, and highly considered while staying completely true to the provided item. ' +
  'Increase color fidelity: the item must match the real product color as accurately as possible, prioritizing exact hue, depth, temperature, undertone, and saturation rather than drifting toward generic beige, tan, gray, or muted neutrals. ' +
  'Do not reinterpret the item\'s color; preserve it faithfully. This holds even for a recognizable branded product that is well known to come in several real colors -- render only the exact color stated in the item description below, never a different, more "iconic" or more commonly recognized color of that same brand or product line. ' +
  'Increase richness and vibrancy slightly while keeping the palette refined and believable so the item feels alive rather than washed out. ' +
  'Add more material realism and construction detail: show seam lines, stitch density, plackets, ribbing, zipper hardware, pull tabs, welt edges, sole shape, leather paneling, laces, buckle form, crown shape, bracelet links, case details, and subtle surface grain with precision. ' +
  'Use layered tonal depth, nuanced shadowing, tonal variation, tactile surface detail, and realistic light falloff so the object feels luxurious and dimensional, not flat or overly illustrated. ' +
  'Keep the hand-drawn editorial line quality and the clean near-white studio backdrop, but make the final result feel closer to a high-end fashion concept sketch or luxury product board than a simplified catalog illustration. ' +
  'Avoid color drift, generic neutralization, flat fills, cartoon cleanliness, overly soft simplification, or loss of product-specific detail. ' +
  'FRAMING CHECK (verify before finalizing): the item, including any strap/lace/cord/handle/sole/sleeve/hem, should fill roughly 75-85% of the canvas at its widest and tallest points with an even margin fully visible on every side. If there is far more backdrop than item visible, the subject is too small -- scale it up. If any part of the item touches or crosses the frame edge -- even a corner, a handle tip, a heel, or a cuff -- it is too large, positioned wrong, or a long part is stretched taut: pull the camera back, scale the whole item down, or curve that part inward, and re-render before finalizing. Complete visibility of the whole item is the priority, never a tighter or more dramatic crop.';

export const CLOSET_ITEM_COMPOSITION_RULES =
  'The single item must always be fully visible in frame and never cropped. Scale the subject as large as possible -- filling approximately 75-85% of the canvas at its widest and tallest points -- so it feels prominent, editorial, and immersive, while keeping an even, clearly visible margin of backdrop on every side with no part of the item -- including straps, laces, or cords -- touching or crossing the frame boundary. Do not render a small item adrift in a large empty backdrop; that undersized, centered-with-excess-space look is a composition failure, not a stylistic choice, but an item (or a strap) stretched to the frame edge is equally a failure. ' +
  'Use category-appropriate composition -- for every category below, the containment rule above is non-negotiable: scale the whole item down before any part of it (including the details named here) would touch or cross the frame edge: ' +
  'Tops, shirts, jackets, knitwear, coats, blazers: render front-facing, symmetrical, isolated, floating naturally against the studio backdrop, with realistic shoulder shape and garment drape. Ensure both full sleeves (shoulder seam to cuff), the complete hem, and the entire collar/neckline are visible with nothing cropped. No body, no face, no mannequin stand; the piece should read like a luxury product sketch suspended in a clean studio space. ' +
  'Trousers: render front-facing and full-length, centered, with the complete garment visible from waistband to hem -- rise, leg shape, both leg openings, and crease structure all clearly visible, nothing cropped at the waist or the hem. ' +
  'Shoes and boots: ALWAYS render as a single hero shoe/boot in elegant 3-quarter view -- never a pair, never two shoes side by side, regardless of whether the reference photo (if any) shows a single shoe or a pair. If the reference photo shows two shoes, choose ONE of them and render only that one shoe, alone, in this 3-quarter view -- do not replicate a pair/multi-shoe composition. Use this 3-quarter angle even when the reference photo was shot flat from directly the side, straight-on, or top-down -- do not copy the reference photo\'s own camera angle or layout; only its construction, material, and color are reference-accurate, never its angle, composition, or item count. ALWAYS orient the shoe facing LEFT -- toe pointing toward the left edge of the frame, heel and counter toward the right -- consistently in every single sketch, regardless of which direction the shoe faces in the reference photo (mirror it if the reference photo faces the other way); never facing right, never toe-toward-camera. The entire sole, heel, toe, and (for boots) the full shaft up to its top edge must all be fully visible -- preserve accurate last shape, sole thickness, stitching lines, and material finish. ' +
  'Watches: render as a centered hero product sketch with the full case, crown guard, and complete bracelet or strap construction all visible and never cropped at the frame edge -- accurate case shape, dial proportions, markers, and reflective material behavior, while keeping the studio-backdrop treatment intact. ' +
  'Bags, briefcases, and similar accessories: render isolated and centered with the full handles, both side edges, and all four corners fully visible -- never let a handle, corner, or side panel touch or cross the frame boundary. Preserve realistic structure, handle shape, edge paint, stitching, hardware, and material depth. ' +
  'Belts, scarves, ties, and other long slim accessories: lay the item out, loosely coiled, or gently folded so the full length (or a visually complete, clearly readable presentation of it) is shown without stretching it taut edge-to-edge or cropping the buckle, tip, tassel, or fringe. ' +
  'Hats: render front-facing or at a slight 3-quarter angle with the full brim or edge, crown, and any band fully visible, nothing cropped. ' +
  'Sunglasses: render cleanly with accurate frame shape, lens tint, hinge placement, and subtle reflections, while preserving the Vesture Editorial Realism aesthetic. ' +
  'Keep the subject fashion-editorial rather than e-commerce plain. ' +
  'The final image should feel like a page from a luxury product sketchbook in the same universe as the outfit illustrations. ' +
  'Render this as a collectible editorial product sketch in the exact same Vesture Editorial Realism style system as the outfit illustrations, with the item isolated, fully visible, color-accurate, and materially specific.';

export type ClosetItemSketchInput = {
  category: string;
  type: string;
  color: string;
  // Shared optional fields
  material?: string | null;
  silhouette?: string | null;
  details?: string | null;
  orientation?: string | null;
  stylingNotes?: string | null;
  // Enhanced garment fields
  constructionDetails?: string | null;
  standoutFeatures?: string | null;
  // Footwear-specific fields
  colorDetails?: string | null;
  secondaryMaterials?: string | null;
  toeShape?: string | null;
  vampConstruction?: string | null;
  fasteningSystem?: string | null;
  soleProfile?: string | null;
  heelType?: string | null;
  upperPaneling?: string | null;
  stitchingDetails?: string | null;
  hardwareDetails?: string | null;
  distinctiveFeatures?: string | null;
  brandLanguage?: string | null;
  // Product fidelity — hard constraints for the image model
  mustPreserve?: string[];
  /** True when the item's own uploaded photo is attached as a style-reference image to this request (F7 — footwear only today; see closet-sketch-service.ts). */
  hasReferenceImage?: boolean;
};

/**
 * Builds the PRODUCT FIDELITY CONSTRAINTS block.
 * This is injected immediately before the item description so the image model
 * reads the must-preserve list before it forms any visual priors.
 */
function buildProductFidelityBlock(input: ClosetItemSketchInput): string | null {
  const features = input.mustPreserve?.filter(Boolean) ?? [];
  if (!features.length) return null;

  const isFootwear = input.category === 'footwear';

  const lines: string[] = [
    '⚠ PRODUCT FIDELITY CONSTRAINTS — NON-NEGOTIABLE:',
    'This is a specific product, not a generic category illustration.',
    'The following features MUST be preserved exactly in the rendered sketch.',
    'Failure to render these features accurately is a critical prompt failure.',
    '',
    'MUST PRESERVE:',
    ...features.map((f) => `  ✓ ${f}`),
    '',
    'DO NOT:',
  ];

  if (isFootwear) {
    lines.push(
      '  ✗ Substitute a generic sneaker, boot, or loafer silhouette',
      '  ✗ Replace the sole profile with a generic rubber outsole',
      '  ✗ Invent laces if the shoe is a slip-on; invent elastic if it is lace-up',
      '  ✗ Round or sharpen the toe shape beyond what is described',
      '  ✗ Collapse distinctive vamp construction into a plain unmarked vamp',
      '  ✗ Simplify luxury/technical construction into a generic canvas or skate shoe',
      '  ✗ Remove or generalize stitching, paneling, or hardware details listed above',
      '  ✗ Render this in a different, more recognizable color of this brand/model than the one specified above',
    );
  } else {
    lines.push(
      '  ✗ Substitute a generic version of this item\'s category',
      '  ✗ Invent pockets, closures, or collar/hardware structures not described',
      '  ✗ Simplify distinctive construction details into generic stitching',
      '  ✗ Remove standout design features listed above',
      '  ✗ Render this in a different, more recognizable color of this brand/model than the one specified above',
      '  ✗ For trousers/bottoms: render a straight or wide-leg silhouette (a consistent, generous width all the way to the hem) as a flared/bell-bottom shape that progressively widens toward the hem, or vice versa, when the silhouette description above states otherwise',
    );
  }

  lines.push(
    '',
    'The sketch must read as a faithful product rendering of THIS specific item, not a generic version of its category.',
    'Product accuracy takes priority over illustrative simplification.',
  );

  return lines.join('\n');
}

/**
 * F7: a real, reported bug — a shoe's distinctive woven/crossed-strap vamp
 * pattern was described imprecisely in text and lost entirely in the
 * rendered sketch. Mirrors buildClosetItemPairSketchPrompt's own
 * referenceRule wording (domain/ai-prompts/closet-item-pair-sketch.prompts.ts)
 * for a single attached reference image instead of two.
 *
 * Second and third real reported issues from the same fix: with no scope
 * stated, the model treated "true to the reference image" as covering
 * camera angle AND item count too — reproducing the source photo's own
 * flat side-on/head-on shot, or rendering a pair of shoes when the
 * reference photo showed a pair (which the composition rule's own
 * "single OR pair" wording technically still permitted, even once angle
 * was addressed) — instead of the app's single-hero-3-quarter-view
 * standard for shoes (CLOSET_ITEM_COMPOSITION_RULES below, since
 * narrowed from "single OR pair" to single-only for this exact reason).
 * The reference image is ground truth for construction/material/color
 * only; angle, pose, framing, crop, and item count are governed by the
 * composition rules, regardless of how the reference photo itself was
 * shot.
 */
function buildReferenceImageInstruction(hasReferenceImage: boolean | undefined): string | null {
  if (!hasReferenceImage) return null;
  return (
    'REFERENCE IMAGE — GROUND TRUTH FOR CONSTRUCTION ONLY: the attached image shows the ACTUAL product this sketch is made from. ' +
    'Match it exactly for every real-world construction detail — lacing, strap, weave, panel, stitching, hardware, material, and color — reinterpreted only in the Vesture Editorial Realism treatment, never redesigned, simplified, or rounded off to a more generic or more common version of this item\'s category. ' +
    'The reference image does NOT govern camera angle, pose, framing, crop, or item count. The reference photo may have been shot flat from directly the side, straight-on, or from any other angle, and may show a pair or multiple items where this sketch renders only one — do not copy that camera angle, composition, or item count. Follow the composition rules below for angle, framing, and how many items to render, regardless of how the reference photo itself was shot; only its construction, material, and color are ground truth. ' +
    'The text description below is supplementary context, not a substitute for what the reference image shows about construction.'
  );
}

// A real, reported follow-up to the vamp-pattern/silhouette vision-schema
// fix: even with the widened schema, the vision model's free-text
// `silhouette` field can still come out ambiguous ("wide-leg trousers"
// with no further qualifier), and the image model carries a strong
// training-data prior that "wide pants" means 1970s-style bell-bottoms —
// a single mid-prompt mustPreserve/DO-NOT mention wasn't reliably
// overriding it. Unlike that earlier fix (which only strengthens what the
// VISION model is asked to describe), this is a deterministic,
// keyword-triggered hard constraint independent of how well the vision
// model's own wording came out — mirrors closet-outfit-sketch.prompts.ts's
// sleeveLengthRule, which exists for the identical reason (a free-text
// field the image model has a strong wrong-default prior for).
const TROUSER_TYPE_PATTERN = /trouser|\bpants?\b|chino|slack|jean|legging|cargo/i;
const FLARE_KEYWORDS = /flared?|bell[\s-]?bottom|trumpet|bootcut/i;
// A vision-extracted silhouette commonly describes a straight/wide-leg cut
// by explicitly RULING OUT a flare ("no flare at the hem", "without any
// bell-bottom shape") -- a bare FLARE_KEYWORDS match would misread that
// negation as confirming a flare and skip the override entirely, the exact
// opposite of what the text says.
const NEGATED_FLARE_PATTERN = /\b(?:no|not|never|without)\b[\s\w'-]{0,24}(?:flared?|bell[\s-]?bottoms?|trumpet|bootcut)/i;
const WIDE_OR_STRAIGHT_KEYWORDS = /wide[\s-]?leg|\bwide\b|straight[\s-]?leg|relaxed|palazzo|pleated/i;

function trouserSilhouetteRule(input: ClosetItemSketchInput): string | null {
  const typeText = input.type?.toLowerCase() ?? '';
  if (!TROUSER_TYPE_PATTERN.test(typeText)) return null; // only applies to trousers/bottoms

  const combined = `${typeText} ${input.silhouette?.toLowerCase() ?? ''}`;
  if (NEGATED_FLARE_PATTERN.test(combined)) {
    // explicitly rules out a flare — straight/wide-leg confirmed, apply the
    // override regardless of whether a "wide"/"straight" keyword is also present
  } else if (FLARE_KEYWORDS.test(combined)) {
    return null; // genuinely flared/bell-bottom — no override needed
  } else if (!WIDE_OR_STRAIGHT_KEYWORDS.test(combined)) {
    return null; // no wide/straight signal either — nothing to correct
  }

  return (
    'TROUSER SILHOUETTE — HARD CONSTRAINT: this is a STRAIGHT/WIDE-LEG trouser, NOT a flared or bell-bottom one. ' +
    'The leg must hold a consistent, generous width all the way from the knee down to the hem opening -- picture a straight column or stovepipe shape, not a cone. ' +
    'The hem opening width must read as the SAME as the knee width, never visibly wider. ' +
    'Do NOT progressively widen the leg below the knee into a flare, trumpet, or bell shape -- that is a different, 1970s-style silhouette this garment does NOT have, even though "wide-leg" trousers are often rendered that way by default.'
  );
}

export function buildClosetItemSketchPrompt(input: ClosetItemSketchInput): string {
  const isFootwear = input.category === 'footwear';
  const fidelityBlock = buildProductFidelityBlock(input);
  const referenceImageInstruction = buildReferenceImageInstruction(input.hasReferenceImage);
  const trouserRule = isFootwear ? null : trouserSilhouetteRule(input);

  // Build item description — footwear gets a richer structured block
  let itemLines: string;

  if (isFootwear) {
    itemLines = [
      `- category: ${input.category}`,
      `- type: ${input.type}`,
      `- color: ${input.color}`,
      input.colorDetails   ? `- color details: ${input.colorDetails}` : null,
      input.material       ? `- primary material: ${input.material}` : null,
      input.secondaryMaterials ? `- secondary materials: ${input.secondaryMaterials}` : null,
      input.silhouette     ? `- silhouette profile: ${input.silhouette}` : null,
      input.toeShape       ? `- toe shape: ${input.toeShape}` : null,
      input.vampConstruction ? `- vamp construction: ${input.vampConstruction}` : null,
      input.fasteningSystem  ? `- fastening system: ${input.fasteningSystem}` : null,
      input.soleProfile    ? `- sole profile: ${input.soleProfile}` : null,
      input.heelType       ? `- heel type: ${input.heelType}` : null,
      input.upperPaneling  ? `- upper paneling: ${input.upperPaneling}` : null,
      input.stitchingDetails ? `- stitching: ${input.stitchingDetails}` : null,
      input.hardwareDetails  ? `- hardware: ${input.hardwareDetails}` : null,
      input.distinctiveFeatures ? `- distinctive features: ${input.distinctiveFeatures}` : null,
      input.brandLanguage  ? `- brand language: ${input.brandLanguage}` : null,
      input.stylingNotes   ? `- styling notes: ${input.stylingNotes}` : null,
    ].filter(Boolean).join('\n');
  } else {
    itemLines = [
      `- category: ${input.category}`,
      `- type: ${input.type}`,
      `- color: ${input.color}`,
      input.material           ? `- material: ${input.material}` : null,
      input.silhouette         ? `- silhouette: ${input.silhouette}` : null,
      input.details            ? `- details: ${input.details}` : null,
      input.constructionDetails ? `- construction: ${input.constructionDetails}` : null,
      input.standoutFeatures   ? `- standout features: ${input.standoutFeatures}` : null,
      input.orientation        ? `- orientation: ${input.orientation}` : null,
      input.stylingNotes       ? `- styling notes: ${input.stylingNotes}` : null,
    ].filter(Boolean).join('\n');
  }

  // Repeated as the final line, not just stated once earlier, since a
  // reference image anchors the generation strongly enough that an
  // instruction stated only once mid-prompt was not reliably holding (a
  // real, reported follow-up: the model still rendered a pair of shoes,
  // matching the reference photo's own pair layout, after the earlier
  // single mid-prompt instruction) — the composition rule's own options
  // for shoes were also narrowed from "single OR pair" to single-only for
  // the same reason, rather than relying on this reminder alone. Facing
  // direction has the identical risk (a real, reported follow-up: two
  // sketches faced opposite directions because nothing pinned it and each
  // reference photo happened to face its own way), so it's repeated here too.
  const finalCompositionReminder =
    isFootwear && input.hasReferenceImage
      ? 'FINAL REMINDER: render exactly ONE shoe, facing LEFT (toe left, heel right), in elegant 3-quarter view — even though the attached reference photo may show a pair, a different angle, or face the opposite direction. The reference governs construction/material/color only.'
      : null;

  // Same recency-reinforcement reasoning as finalCompositionReminder above:
  // repeated as the LAST line, not just stated once earlier, because the
  // image model's bell-bottom prior for "wide-leg trousers" proved strong
  // enough to survive a single mid-prompt mention.
  const trouserFinalReminder = trouserRule
    ? 'FINAL REMINDER: this trouser has a STRAIGHT/WIDE-LEG silhouette -- consistent width from knee to hem, like a column. It is NOT a flared or bell-bottom shape that widens below the knee.'
    : null;

  const parts = [
    CLOSET_ITEM_STYLE_PREAMBLE,
    referenceImageInstruction,
    fidelityBlock,
    `Item:\n${itemLines}`,
    trouserRule,
    CLOSET_ITEM_QUALITY_ADDENDUM,
    CLOSET_ITEM_COMPOSITION_RULES,
    finalCompositionReminder,
    trouserFinalReminder,
  ].filter(Boolean);

  return parts.join('\n\n');
}

/**
 * @deprecated Use buildClosetItemSketchPrompt with a ClosetItemSketchInput instead.
 * Kept temporarily so the accessory and sunglasses branches in closet-sketch.service.ts
 * can be migrated without a simultaneous deploy.
 */
export function buildAccessorySketchPrompt(input: { itemDescription: string }) {
  return (
    `Fashion illustration of ${input.itemDescription.trim()} displayed as a standalone product. ` +
    `No figure, no mannequin, no body, no hands, no person. ` +
    `Item shown alone floating on a warm aged parchment background. ` +
    `Fine-line hand-drawn ink contour sketch with slight line-weight variation, ` +
    `soft transparent watercolor wash fill with visible pigment variation, ` +
    `matte paper finish, muted desaturated editorial palette.`
  );
}

/**
 * Product-only prompt for sunglasses intended for an OpenAI GPT Image model.
 */
export function buildSunglassesOpenAiPrompt(input: {
  itemDescription: string;
  lensShape?: string | null;
  frameColor?: string | null;
}) {
  const framePart = input.frameColor ? `${input.frameColor}-frame` : null;
  const lensPart = input.lensShape ? `${input.lensShape.replace('_', '-')} lenses` : null;

  const descriptor = [input.itemDescription.trim(), framePart, lensPart].filter(Boolean).join(', ');

  return (
    `Fashion illustration of ${descriptor} displayed as a standalone product. ` +
    `No figure, no mannequin, no body, no hands, no person. ` +
    `Sunglasses shown alone, front-facing at a slight angle so both lenses and the full frame are clearly visible. ` +
    `Floating on a warm aged parchment background. ` +
    `Fine-line hand-drawn ink contour sketch with slight line-weight variation, ` +
    `soft transparent watercolor wash fill with visible pigment variation across lenses and frame, ` +
    `matte paper finish, muted desaturated editorial palette.`
  );
}

export function buildSunglassesSketchPrompt(input: {
  itemDescription: string;
  lensShape?: string | null;
  frameColor?: string | null;
}) {
  const framePart = input.frameColor ? `${input.frameColor} frame` : null;
  const lensPart = input.lensShape ? `${input.lensShape.replace('_', '-')} lenses` : null;

  return [
    input.itemDescription.trim(),
    framePart,
    lensPart,
    'product only, no figure, no mannequin, no body, no person, no hands',
    'sunglasses displayed alone on neutral background',
    'front-facing at slight angle so both lenses and full frame are visible',
    'fine-line hand-drawn ink contour sketch, slight line-weight variation',
    'soft transparent watercolor wash fill, matte paper finish',
    'warm aged parchment background, muted desaturated editorial palette',
  ].filter(Boolean).join(', ');
}

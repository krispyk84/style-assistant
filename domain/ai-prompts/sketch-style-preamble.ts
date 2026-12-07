// ── Outfit sketch style preamble — "Vesture Editorial Realism" ───────────────
// Fixed across all generations to enforce visual consistency. See DESIGN.md
// "Outfit sketch illustration style" for the design rationale.
//
// Prompt assembly order (most critical first):
//   1. SUBJECT_GUARD     — establishes figure type before all else; must be slot 0
//   2. STYLE_GUARD       — locks the Vesture Editorial Realism aesthetic; blocks cartoon/photoreal drift
//   3. subjectBrief       — physique + height + skin tone + (generic) head/face (dynamic, per-user)
//   4. STYLE_PREAMBLE    — canvas framing + composition rules + background
//   5. anchorColorBlock  — color lock for anchor item
//   6. outfitSection     — garment list
//   7. QUALITY_ADDENDUM  — rendering quality push
//   8. QUALITY_ADDENDUM_2 — composition verification + final subject check
//
// Historical note: this replaced a deliberately engineered HEADLESS
// MANNEQUIN style (no head/face/hair at all) that existed specifically
// because uncontrolled face generation, with no identity signal of any
// kind, was unreliable -- removing the head removed the failure mode
// rather than fixing it. "Vesture Editorial Realism" takes the opposite
// approach: give the model an explicit identity signal instead (either a
// generic head matched to the profile's hairColor/skinTone via
// subjectBrief, or -- a separate, not-yet-built generation path -- a real
// uploaded headshot via image-edit). See domain/closet/body-type-severity.ts's
// buildSubjectRenderingBrief for the generic-head case.

// Slot 0: establishes a real, fully-visible human figure as the subject
// before anything else activates rendering priors -- the mirror image of
// the old headless guard's role, now asserting the opposite constraint.
export const SUBJECT_GUARD =
  'SUBJECT: a complete human figure, head to footwear, fully visible and in frame. ' +
  'The face is natural, relaxed, and camera-neutral -- not posed for a close-up portrait, simply present and clearly rendered, in proportion with the body. ' +
  'The head, face, and hair must be fully rendered and visible; cropping, obscuring, or omitting the head is a composition failure. ' +
  'ANATOMICAL PROPORTION: use realistic adult human proportions -- the head is approximately 1/7.5 to 1/8 of total body height, AND the shoulders span no more than roughly 3 head-widths across, scaled to the figure\'s actual build. A head that reads as too small for the shoulders, chest, or torso -- the common failure where a broad or muscular body is drawn with an undersized head -- is a critical anatomical failure, just as serious as cropping the head entirely. This failure is most common on tall and/or broad-shouldered figures: the instinct to enlarge the torso and shoulders to fill the frame must never come at the head\'s expense -- scale the whole figure, head included, as one unit.';

// Slot 1: locks the visual style before any aesthetic framing takes hold.
// Prevents the model from drifting into cartoon, flat vector, anime, or
// full photorealism -- the two failure modes explicitly called out by the
// Vesture Editorial Realism brief.
export const STYLE_GUARD =
  'STYLE: Vesture Editorial Realism -- a sophisticated, hand-rendered fine-art illustration with a subtle painterly finish and accurate, realistic proportions and likeness. ' +
  'Confident linework beneath restrained, controlled color and tonal shading. Refined and sophisticated, the quality of a contemporary luxury fashion lookbook portrait. ' +
  'NOT a cartoon. NOT anime. NOT manga. NOT comic art. NOT exaggerated or stylized character illustration. NOT a flat vector graphic. ' +
  'NOT a literal, fully photorealistic photograph -- the artistic, hand-rendered quality must stay visible in how the subject and clothing are drawn, even though the likeness and proportions are accurate. ' +
  'The mood is quiet, elegant, and premium.';

export const STYLE_PREAMBLE =
  'CANVAS FRAMING: 1024×1536 portrait canvas. ' +
  'The figure — head to shoe soles — is centered and occupies approximately the middle 70-80% of the canvas height, maximizing the subject\'s presence while keeping the entire outfit visible. ' +
  'The top of the head sits with modest clearance from the top edge -- enough that the head is never cropped. ' +
  'The shoe soles MUST be fully visible with clear empty background below them. Cropped ankles or invisible feet are a composition failure. ' +
  'The figure is centered horizontally with clear empty background on both left and right sides; it never touches any canvas edge. ' +
  'Editorial menswear illustration in the style of a high-end contemporary luxury fashion lookbook. ' +
  'Richly saturated, true-to-life colors with strong contrast and depth. ' +
  'Confident, deliberate linework with a subtle painterly finish. ' +
  'Visible fabric texture on every garment — show weave on knits, sheen on nylon, grain on leather. ' +
  'Realistic stitching, seams, and hardware detail. ' +
  'Each material reads as distinct from the others. ' +
  'The overall image feels crafted and intentional, not digitally generic. ' +
  'Background: a seamless, near-white to very light neutral-grey studio backdrop -- clean, minimal, and consistent across every look. ' +
  'No paper grain, no decorative watercolor wash or bloom, no beige or warm toned-paper vignette, no environment or scenery of any kind. ' +
  'Only a soft, subtle, natural grounding shadow beneath the figure\'s feet -- nothing else breaks the backdrop. ' +
  'Garments drape and fold naturally with realistic tailoring weight, precise collar construction, pocket placement, and button details clearly visible. ' +
  'ONE SUBJECT, NO COLLAGE: every accessory (watch, sunglasses, bag, belt, hat, jewelry) is worn ON the figure, exactly as a person would actually wear it — a watch on the wrist, sunglasses on the face or hanging from a collar, a bag held or worn over the shoulder, a belt threaded through the waistband. Never render an accessory as a separate floating object, a flat-lay item beside the figure, a product-shot cutout, or a second isolated element anywhere on the canvas. The complete outfit assembled on one person is the entire image — nothing else shares the frame.';

// ── Outfit quality addendum ───────────────────────────────────────────────────
// Appended after the outfit bullet list to push rendering quality and fidelity.

export const QUALITY_ADDENDUM =
  'Push the RENDERING CRAFT toward a high-end fashion concept sketch — the kind printed in a luxury menswear style board or editorial lookbook — through more confident, polished illustration technique (linework, shading, texture, detail). ' +
  'This is about HOW the outfit is drawn, never WHAT is drawn: do not add, remove, substitute, or "elevate" any garment, layer, or accessory to make the look feel more complete, directional, or editorial — render exactly and only the real pieces described below, no matter how simple or casual that combination is. ' +
  'Increase color fidelity: the anchor piece and every described clothing item must match the real garment color as accurately as possible, prioritizing the exact hue, depth, temperature, and saturation of the source item rather than drifting toward generic beige, tan, or neutralized approximations. ' +
  'Do not reinterpret the anchor item\'s color; preserve it faithfully. ' +
  'Increase richness and vibrancy while keeping the palette refined and believable, so the image feels alive and confident. ' +
  'Add more garment detail and material realism: show seam lines, ribbing, stitch lines, plackets, pocket construction, zipper hardware, fabric grain, creases, drape, cuff structure, collar shape, sole detail, and small accessory details with precision. ' +
  'Use layered tonal depth, nuanced shadowing, and tactile surface detail so the garments feel luxurious and dimensional. ' +
  'Avoid color drift, generic neutralization, flat fills, or loss of garment-specific detail.';

// ── Identity reference instruction ───────────────────────────────────────────
// Shared by every outfit-sketch prompt builder (tier, closet-outfit, trip-day)
// that supports a real identity-reference photo via styleRefImageUrls — a
// single canonical implementation rather than a near-identical string
// duplicated per prompt file, per CLAUDE.md's consolidation standard.
// Returns null (omit entirely) when no reference photo was resolved for this
// call, so a caller can always splice this straight into its `parts` array.
export function buildIdentityReferenceInstruction(hasIdentityReference: boolean | undefined): string | null {
  if (!hasIdentityReference) return null;
  return (
    'IDENTITY REFERENCE — a photo of the real person this outfit is for is attached as a reference image. ' +
    'Render the figure\'s face, hair colour, hairstyle, hairline, approximate age, complexion, and distinctive facial characteristics to genuinely resemble this specific person, along with their natural physique and proportions implied by the subject brief above — not an idealized or generic model. ' +
    'The reference image determines the PERSON\'s appearance only; it has no bearing on which clothes are drawn — the outfit itself still comes exclusively from the outfit section below. ' +
    'Keep the Vesture Editorial Realism illustrated style (STYLE above) even while matching this person\'s real likeness — this is a hand-rendered illustration of them, not a photograph.'
  );
}

export const QUALITY_ADDENDUM_2 =
  'SUBJECT VERIFICATION (check first): Is the figure\'s head, face, and hair fully rendered and visible, in proportion with the body? If not, that is a critical failure -- this is a complete human figure, not a headless mannequin. ' +
  'Specifically check the head is NOT too small for the body: realistic proportions put the head at roughly 1/7.5 to 1/8 of total height, with shoulders no wider than about 3 head-widths. A broad-shouldered or muscular figure with a small-looking head is a critical failure and must be corrected by enlarging the head to match the body, never by shrinking the body or the shoulders. ' +
  'Is the background a clean, seamless, near-white to very light neutral-grey studio backdrop, with no paper grain, watercolor wash, beige vignette, or environment? If any of those are present, that is a critical failure. ' +
  'Increase the level of garment and accessory detail. ' +
  'Show more construction and material information: seam placement, topstitching, rib knit texture, zipper teeth and puller, pocket welts, plackets, collar structure, cuff shape, waistband finish, belt hardware, shoe panels, laces, sole edges, watch case detail, and subtle fabric grain. ' +
  'Make the colors richer and more vibrant while staying refined and believable, with stronger tonal contrast and clearer color separation between garments so the outfit feels fashion-forward, polished, and visually alive. ' +
  'Preserve accurate color fidelity to the source garments, especially the anchor piece, matching the true hue, saturation, undertone, and value rather than drifting toward generic tan or beige. ' +
  'COMPOSITION VERIFICATION (check before finalizing): Is the head fully visible with clear empty background above it? Are both shoe soles fully rendered and clearly visible with empty background below them? Is the figure centered horizontally with empty background on both sides? ' +
  'CRITICAL FRAMING CHECK — if shoe soles are not clearly visible with empty canvas below them, the figure is too large or positioned too low: scale the figure down and re-center vertically. Invisible feet, cropped ankles, or a cropped head are hard composition failures, not stylistic choices. ' +
  'The correct result looks like a contemporary luxury fashion lookbook portrait: the complete figure and outfit clearly presented against a clean studio backdrop, not a cropped close-up filling the frame edge to edge.';

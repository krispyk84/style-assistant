// On-device replacement for backend/src/modules/closet/closet-sketch.service.ts,
// as part of the local-first migration's BYOK AI cutover. Reuses the exact
// same vision/sketch prompt construction (domain/ai-prompts/closet-vision.prompts.ts,
// domain/ai-prompts/closet-item-sketch.prompts.ts -- both already moved to
// domain/ in Phase 1) and response schemas
// (domain/closet/closet-analyze-match.schemas.ts).
//
// Deliberately synchronous -- no ClosetSketchJob row, no job id, no
// polling. The backend's job+poll pattern exists solely because of
// Render's ephemeral filesystem and shared-process concurrency limits
// (architecture assessment §3/§6): a request could outlive the HTTP
// response, and a server restart could orphan an in-flight job with no
// owner left to finish it. Neither applies on-device -- one process, one
// user, and if the app is killed mid-generation the user just retries,
// exactly as they would for any other interrupted action. The caller
// awaits this function directly and gets the final image back.
//
// This generates INDIVIDUAL garment/accessory sketches (plus paired-item
// "sets", see generateClosetItemPairSketchLocally below) -- the "garment"
// half of lib/ai/model-config.ts's model split (garmentSketchModel/
// garmentSketchQuality, gpt-image-2.6-flare/medium by default). Full
// outfit illustrations (outfitSketchModel/outfitSketchQuality,
// gpt-image-2.6-sunburst/high by default) are a separate service --
// closet-outfit-sketch-service.ts -- since they use a different prompt
// builder and need the user's profile (subject rendering brief).

import { z } from 'zod';
import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { saveImageBase64 } from '@/lib/images/local-image-store';
import {
  ACCESSORY_DESCRIPTION_INSTRUCTIONS,
  ACCESSORY_DESCRIPTION_JSON_SCHEMA,
  ACCESSORY_DESCRIPTION_USER_TEXT,
  FOOTWEAR_DESCRIPTION_INSTRUCTIONS,
  FOOTWEAR_DESCRIPTION_JSON_SCHEMA,
  FOOTWEAR_DESCRIPTION_USER_TEXT,
  GARMENT_DESCRIPTION_INSTRUCTIONS,
  GARMENT_DESCRIPTION_JSON_SCHEMA,
  GARMENT_DESCRIPTION_USER_TEXT,
} from '@/domain/ai-prompts/closet-vision.prompts';
import { buildClosetItemSketchPrompt, type ClosetItemSketchInput } from '@/domain/ai-prompts/closet-item-sketch.prompts';
import { buildClosetItemPairSketchPrompt, type ClosetItemPairPiece } from '@/domain/ai-prompts/closet-item-pair-sketch.prompts';
import { accessoryDescriptionSchema, footwearDescriptionSchema, enhancedGarmentDescriptionSchema } from '@/domain/closet/closet-analyze-match.schemas';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { checkClosetItemSketchReference, warnOnVisualizationViolations } from '@/lib/ai/visualization-contract-check';
import { validateSketchPromptText } from '@/domain/ai-prompts/visualization-contract';
import { localImageToDataUrl } from './closet-ai-service';

const FOOTWEAR_CATEGORY_KEYWORDS = [
  'shoe', 'shoes', 'sneaker', 'sneakers', 'boot', 'boots', 'loafer', 'loafers',
  'oxford', 'derby', 'brogue', 'chelsea', 'monk', 'mule', 'sandal', 'sandals',
  'slipper', 'trainer', 'trainers', 'runner', 'runners', 'footwear',
  'heel', 'heels', 'pump', 'pumps', 'espadrille',
];
const ACCESSORY_CATEGORY_KEYWORDS = [
  'sunglass', 'glasses', 'eyewear', 'spectacle',
  'watch', 'timepiece',
  'bag', 'tote', 'backpack', 'briefcase', 'clutch', 'handbag', 'wallet',
  'belt',
  'hat', 'cap', 'beanie', 'fedora', 'beret',
  'jewellery', 'jewelry', 'bracelet', 'necklace', 'ring', 'earring',
  'scarf', 'gloves',
];

function isFootwearItem(category?: string | null, title?: string | null): boolean {
  const haystack = `${category ?? ''} ${title ?? ''}`.toLowerCase();
  return FOOTWEAR_CATEGORY_KEYWORDS.some((kw) => haystack.includes(kw));
}
function isAccessoryItem(category?: string | null, title?: string | null): boolean {
  const haystack = `${category ?? ''} ${title ?? ''}`.toLowerCase();
  return ACCESSORY_CATEGORY_KEYWORDS.some((kw) => haystack.includes(kw));
}

function buildMustPreserveFromFootwear(shoe: z.infer<typeof footwearDescriptionSchema>): string[] {
  const candidates = [
    shoe.vampConstruction,
    shoe.toeShape,
    shoe.soleProfile,
    shoe.stitchingDetails,
    shoe.fasteningSystem,
    shoe.upperPaneling !== 'clean single-piece upper with minimal seaming' ? shoe.upperPaneling : null,
    shoe.hardwareDetails !== 'none' && shoe.hardwareDetails !== 'no hardware' ? shoe.hardwareDetails : null,
    shoe.distinctiveFeatures,
    ...shoe.mustPreserve,
  ].filter((v): v is string => v != null && v.length > 3);

  const seen = new Set<string>();
  return candidates
    .filter((s) => {
      const lower = s.toLowerCase();
      if (seen.has(lower)) return false;
      seen.add(lower);
      return true;
    })
    .slice(0, 6);
}

export type ClosetSketchOptions = {
  title?: string | null;
  category?: string;
  lensShape?: string | null;
  frameColor?: string | null;
};

export type GeneratedClosetSketch = {
  imagePath: string;
  thumbnailPath: string;
  mimeType: string;
};

/**
 * A fresh storage id per sketch generation, instead of the item's own
 * (stable) id -- a real, reported bug: regenerating an item's sketch used
 * to overwrite the exact same file path every time (saveImageBase64 keyed
 * only by item id), so the grid tile and the detail view's own carousel
 * kept rendering expo-image's stale cached bitmap for that path even after
 * the file changed on disk, with no cache-busting query trick on the
 * display side (tried first) actually forcing a reload. A new path every
 * generation sidesteps the whole cache-key question. Never parsed back
 * into the item's real id anywhere (lib/images/image-paths.ts only checks
 * the category prefix of a stored key, never extracts an "id" segment),
 * so this is safe; the caller's updateItem call is paired with deleting
 * the previous sketch file this new one replaces (see
 * local-first-closet-service.ts's updateItem).
 */
function uniqueSketchStorageId(itemId: string): string {
  return `${itemId}-${Date.now()}`;
}

/**
 * Generates a closet item's sketch end to end -- vision analysis (for
 * footwear/garment categories), prompt construction, image generation,
 * and saving the result via lib/images/local-image-store.ts. Returns the
 * saved paths directly; the caller writes them onto the item's row.
 */
export async function generateClosetItemSketchLocally(
  itemId: string,
  imageDataUrl: string,
  options: ClosetSketchOptions | undefined,
  onUsage?: OnUsage,
): Promise<GeneratedClosetSketch> {
  const category = options?.category ?? '';
  const title = options?.title ?? '';

  const isFootwear = isFootwearItem(category, title);
  const isAccessory = !isFootwear && isAccessoryItem(category, title);
  const isSunglasses = isAccessory && `${category} ${title}`.toLowerCase().includes('sunglass');

  let sketchInput: ClosetItemSketchInput;
  let size: '1024x1024' | '1024x1536';

  if (isSunglasses) {
    const lensShape = options?.lensShape?.replace('_', '-') ?? null;
    const frameColor = options?.frameColor ?? null;
    sketchInput = {
      category: 'sunglasses',
      type: [frameColor ? `${frameColor}-frame` : null, lensShape ? `${lensShape} lens` : null, 'sunglasses'].filter(Boolean).join(' '),
      color: frameColor ?? 'as shown',
      details: 'frame shape, lens tint, hinge placement, arm structure, bridge width',
      orientation: 'front-facing at a slight angle so both lenses and the full frame are clearly visible',
    };
    size = '1024x1024';
  } else if (isFootwear) {
    const shoe = await openAiClient.createStructuredResponse({
      schema: footwearDescriptionSchema,
      jsonSchema: FOOTWEAR_DESCRIPTION_JSON_SCHEMA,
      instructions: FOOTWEAR_DESCRIPTION_INSTRUCTIONS,
      userContent: [
        { type: 'input_image', image_url: imageDataUrl, detail: 'high' },
        { type: 'input_text', text: FOOTWEAR_DESCRIPTION_USER_TEXT },
      ],
      feature: 'closet-describe',
      onUsage,
    });

    sketchInput = {
      category: 'footwear',
      type: shoe.type,
      color: shoe.color,
      colorDetails: shoe.colorDetails,
      material: shoe.primaryMaterial,
      secondaryMaterials: shoe.secondaryMaterials,
      silhouette: shoe.silhouetteProfile,
      toeShape: shoe.toeShape,
      vampConstruction: shoe.vampConstruction,
      fasteningSystem: shoe.fasteningSystem,
      soleProfile: shoe.soleProfile,
      heelType: shoe.heelType,
      upperPaneling: shoe.upperPaneling,
      stitchingDetails: shoe.stitchingDetails,
      hardwareDetails: shoe.hardwareDetails !== 'none' && shoe.hardwareDetails !== 'no hardware' ? shoe.hardwareDetails : undefined,
      distinctiveFeatures: shoe.distinctiveFeatures,
      brandLanguage: shoe.brandLanguage,
      stylingNotes: shoe.stylingNotes,
      mustPreserve: buildMustPreserveFromFootwear(shoe),
      // F7: footwear is where an arbitrary construction detail (a woven/
      // crossed-strap vamp pattern, an unusual lacing or paneling layout)
      // is most likely to be described imprecisely in text alone and lost
      // — a real, reported bug. The item's own uploaded photo is already
      // in hand (imageDataUrl, the same one just sent to vision analysis
      // above) and attached below as a style reference, same mechanism
      // already established for paired-item sketches. Scoped to footwear
      // only for now — a real, non-trivial added cost per sketch (a
      // second orchestrator-model call, openai-client.ts's styleRef path).
      hasReferenceImage: true,
    };
    size = '1024x1024';
  } else if (isAccessory) {
    // Previously a generic stub with no real vision analysis -- color
    // was literally the string "as shown", with nothing extracted from
    // the actual photo. The real, reported bug this fixes: a silver/grey
    // Rimowa cabin case was rendered as deep green, because there was no
    // real color instruction to override the image model's own
    // training-data association for a recognizable branded product. Now
    // matches footwear/garment's own vision-analysis rigor.
    const accessory = await openAiClient.createStructuredResponse({
      schema: accessoryDescriptionSchema,
      jsonSchema: ACCESSORY_DESCRIPTION_JSON_SCHEMA,
      instructions: ACCESSORY_DESCRIPTION_INSTRUCTIONS,
      userContent: [
        { type: 'input_image', image_url: imageDataUrl, detail: 'high' },
        { type: 'input_text', text: ACCESSORY_DESCRIPTION_USER_TEXT },
      ],
      feature: 'closet-describe',
      onUsage,
    });

    sketchInput = {
      category: options?.category ?? 'accessory',
      type: accessory.type,
      color: accessory.color,
      material: accessory.material,
      silhouette: accessory.silhouette,
      details: accessory.details,
      constructionDetails: accessory.constructionDetails,
      standoutFeatures: accessory.standoutFeatures,
      stylingNotes: accessory.stylingNotes,
      orientation: 'isolated, product centered, slight 3-quarter angle to show depth',
      mustPreserve: accessory.mustPreserve,
    };
    size = '1024x1024';
  } else {
    const garment = await openAiClient.createStructuredResponse({
      schema: enhancedGarmentDescriptionSchema,
      jsonSchema: GARMENT_DESCRIPTION_JSON_SCHEMA,
      instructions: GARMENT_DESCRIPTION_INSTRUCTIONS,
      userContent: [
        { type: 'input_image', image_url: imageDataUrl, detail: 'high' },
        { type: 'input_text', text: GARMENT_DESCRIPTION_USER_TEXT },
      ],
      feature: 'closet-describe',
      onUsage,
    });

    sketchInput = {
      category: options?.category ?? 'garment',
      type: garment.type,
      color: garment.color,
      material: garment.material,
      silhouette: garment.silhouette,
      details: garment.details,
      constructionDetails: garment.constructionDetails,
      standoutFeatures: garment.standoutFeatures,
      stylingNotes: garment.stylingNotes,
      mustPreserve: garment.mustPreserve,
    };
    size = '1024x1536';
  }

  const prompt = buildClosetItemSketchPrompt(sketchInput);
  // F7: only footwear attaches a real reference image today (see the
  // hasReferenceImage comment above) — imageDataUrl is always a data: URI
  // already (it's what vision analysis was just given).
  const styleRefImageUrls = isFootwear ? [imageDataUrl] : undefined;

  // R4-W thin adapter: prompt-text check, plus (footwear only) the
  // garment-reference flag↔attachment consistency check — the full
  // VisualizationRequest shape does not apply here (isolated product shot,
  // no figure, no subject brief, no identity reference) — see review-c §a
  // rows #10-11. Warn-and-continue: a violation is logged and generation
  // proceeds.
  if (isFootwear) {
    checkClosetItemSketchReference(
      prompt,
      { expectedReferenceCount: 1, attachedReferenceImageUrls: styleRefImageUrls ?? [], hasReferenceImages: true },
      { service: 'closet-item-sketch', itemId },
    );
  } else {
    warnOnVisualizationViolations(validateSketchPromptText(prompt, false), {
      service: 'closet-item-sketch',
      itemId,
    });
  }

  const modelConfig = await resolveModelConfig();

  const generatedImage = await openAiClient.generateImage({
    prompt,
    model: modelConfig.garmentSketchModel,
    fallbackModels: modelConfig.imageModelFallbacks,
    size,
    quality: modelConfig.garmentSketchQuality,
    outputFormat: 'jpeg',
    feature: 'closet-sketch',
    styleRefImageUrls,
    logContext: { itemId },
    onUsage,
  });

  return saveImageBase64('closet-item-sketch', uniqueSketchStorageId(itemId), generatedImage.base64, generatedImage.mimeType);
}

// ── Paired-item sketch (createPairedItem) ────────────────────────────────────
// On-device port of backend/src/modules/closet/closet.service.ts's
// generatePairedItemSketch. Same garment model/quality as individual item
// sketches (Flare) -- a two-piece "set" is still an individual-item-style
// illustration (isolated product shot, no figure), not a worn outfit.

export type ClosetItemPairSource = ClosetItemPairPiece & {
  /** A local file:// URI (uploaded photo or existing sketch) if this item has one usable as a style reference. */
  imageUri?: string | null;
};

export async function generateClosetItemPairSketchLocally(
  itemId: string,
  pieces: [ClosetItemPairSource, ClosetItemPairSource],
  matchColor: string | null | undefined,
  onUsage?: OnUsage,
): Promise<GeneratedClosetSketch> {
  // Grounds the generation in the two items' own existing artwork where
  // available -- lib/ai/openai-client.ts's generateImage accepts data:
  // URLs for style refs (see its own comment for why this needed fixing),
  // so a local file's bytes work here exactly like the backend's https
  // storage URLs did.
  const styleRefImageUrls = pieces
    .map((piece) => (piece.imageUri ? localImageToDataUrl(piece.imageUri) : null))
    .filter((url): url is string => Boolean(url));

  const [piece1, piece2] = pieces;
  const prompt = buildClosetItemPairSketchPrompt({
    setTitle: piece1.title === piece2.title ? piece1.title : `${piece1.title} & ${piece2.title}`,
    items: pieces,
    hasReferenceImages: styleRefImageUrls.length > 0,
    matchColor,
  });

  // R4-W thin adapter: prompt-text check plus the garment-reference
  // flag↔attachment consistency check (validateGarmentReferenceConsistency
  // — the D11-class rule generalized from the identity reference to the
  // pair sketch's garment refs). The full VisualizationRequest shape is
  // still NOT forced here (no subject exists). Warn-and-continue: a
  // violation is logged and generation proceeds. A dropped ref matters
  // beyond lost detail — the pair prompt maps images to pieces by order
  // ("image 1 = piece 1, image 2 = piece 2"), so a missing first ref
  // mislabels the surviving image.
  checkClosetItemSketchReference(
    prompt,
    {
      expectedReferenceCount: pieces.filter((piece) => piece.imageUri).length,
      attachedReferenceImageUrls: styleRefImageUrls,
      hasReferenceImages: styleRefImageUrls.length > 0,
    },
    { service: 'closet-item-pair-sketch', itemId },
  );

  const modelConfig = await resolveModelConfig();

  const generatedImage = await openAiClient.generateImage({
    prompt,
    model: modelConfig.garmentSketchModel,
    fallbackModels: modelConfig.imageModelFallbacks,
    size: '1024x1536',
    quality: modelConfig.garmentSketchQuality,
    outputFormat: 'jpeg',
    feature: 'closet-sketch',
    styleRefImageUrls: styleRefImageUrls.length > 0 ? styleRefImageUrls : undefined,
    logContext: { itemId },
    onUsage,
  });

  return saveImageBase64('closet-item-sketch', uniqueSketchStorageId(itemId), generatedImage.base64, generatedImage.mimeType);
}

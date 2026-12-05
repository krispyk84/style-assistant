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

import { z } from 'zod';
import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { saveImageBase64 } from '@/lib/images/local-image-store';
import {
  FOOTWEAR_DESCRIPTION_INSTRUCTIONS,
  FOOTWEAR_DESCRIPTION_JSON_SCHEMA,
  FOOTWEAR_DESCRIPTION_USER_TEXT,
  GARMENT_DESCRIPTION_INSTRUCTIONS,
  GARMENT_DESCRIPTION_JSON_SCHEMA,
  GARMENT_DESCRIPTION_USER_TEXT,
} from '@/domain/ai-prompts/closet-vision.prompts';
import { buildClosetItemSketchPrompt, type ClosetItemSketchInput } from '@/domain/ai-prompts/closet-item-sketch.prompts';
import { footwearDescriptionSchema, enhancedGarmentDescriptionSchema } from '@/domain/closet/closet-analyze-match.schemas';
import { loadAppSettings } from '@/lib/app-settings-storage';

// 'gpt-image-1-mini' (the backend's OPENAI_OUTFIT_SKETCH_MODEL schema
// default) turned out not to be a real callable model on a real OpenAI
// account -- confirmed directly on-device ("HTTP 400, invalid_value: The
// model 'gpt-image-1-mini' does not exist."). A schema default is not
// proof of what's actually configured in the live backend's own .env
// (not accessible from this checkout to verify), so rather than guess
// again, this now defaults to 'gpt-image-1' (OpenAI's standard image
// model, not an account/catalog-specific variant) and is overridable from
// Settings -- BYOK means model availability genuinely varies by account
// and drifts over time, so a hardcoded name with no escape hatch is the
// wrong design even once this particular value is confirmed correct.
const DEFAULT_OUTFIT_SKETCH_MODEL = 'gpt-image-1';
const DEFAULT_SKETCH_QUALITY = 'medium' as const;

async function resolveSketchModel(): Promise<string> {
  const settings = await loadAppSettings();
  return settings.sketchModelOverride?.trim() || DEFAULT_OUTFIT_SKETCH_MODEL;
}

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
    };
    size = '1024x1024';
  } else if (isAccessory) {
    sketchInput = {
      category: options?.category ?? 'accessory',
      type: options?.title ?? options?.category ?? 'accessory',
      color: 'as shown',
      details: 'hardware, stitching, structure, material finish, edge treatment',
      orientation: 'isolated, product centered, slight 3-quarter angle to show depth',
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
  const model = await resolveSketchModel();

  const generatedImage = await openAiClient.generateImage({
    prompt,
    model,
    size,
    quality: DEFAULT_SKETCH_QUALITY,
    outputFormat: 'jpeg',
    feature: 'closet-sketch',
    logContext: { itemId },
    onUsage,
  });

  return saveImageBase64('closet-item-sketch', itemId, generatedImage.base64, generatedImage.mimeType);
}

import { z } from 'zod';

export const analyzeClosetItemSchema = z.object({
  uploadedImageId: z.string().optional(),
  uploadedImageUrl: z.string().optional(),
  sketchImageUrl: z.string().optional(),
  description: z.string().optional(),
});

// The FIRST step of a type-aware Add Closet Item flow (spec section 4) —
// classifies garment vs fragrance before any type-specific processing runs.
export const classifyItemKindSchema = z.object({
  uploadedImageUrl: z.string(),
});

const closetMetadataFields = {
  subcategory: z.string().optional(),
  primaryColor: z.string().optional(),
  colorFamily: z.string().optional(),
  material: z.string().optional(),
  formality: z.string().optional(),
  silhouette: z.string().optional(),
  season: z.string().optional(),
  weight: z.string().optional(),
  pattern: z.string().optional(),
  notes: z.string().optional(),
  fitStatus: z.string().optional(),
  lensShape: z.string().optional(),
  frameColor: z.string().optional(),
};

export const saveClosetItemSchema = z.object({
  title: z.string().min(1),
  brand: z.string().default(''),
  size: z.string().default(''),
  category: z.string().default('Clothing'),
  uploadedImageId: z.string().optional(),
  uploadedImageUrl: z.string().optional(),
  sketchImageUrl: z.string().optional(),
  ...closetMetadataFields,
});

export const updateClosetItemSchema = z.object({
  title: z.string().min(1).optional(),
  brand: z.string().optional(),
  size: z.string().optional(),
  category: z.string().optional(),
  uploadedImageUrl: z.string().optional(),
  sketchImageUrl: z.string().optional(),
  ...closetMetadataFields,
});

export const generateClosetSketchSchema = z.object({
  uploadedImageId: z.string().optional(),
  uploadedImageUrl: z.string().url(),
  title: z.string().optional(),
  category: z.string().optional(),
  lensShape: z.string().optional(),
  frameColor: z.string().optional(),
});

const outfitPieceInputSchema = z.object({
  display_name: z.string().min(1),
  category: z.string().optional(),
  color: z.string().optional(),
  formality: z.string().optional(),
});

export const closetMatchSchema = z.object({
  suggestions: z.array(outfitPieceInputSchema).min(1).max(30),
  items: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        category: z.string(),
        brand: z.string().optional(),
        colorFamily: z.string().optional(),
        material: z.string().optional(),
        formality: z.string().optional(),
        lensShape: z.string().optional(),
      })
    )
    .max(100),
  /** 0 = most forgiving, 100 = most precise. Default: 50. */
  sensitivity: z.number().min(0).max(100).optional(),
  /** Item IDs to exclude — used when regenerating a specific slot after thumbs-down. */
  excludeItemIds: z.array(z.string()).optional(),
});

export const helpMePickSchema = z.object({
  stylistId: z.enum(['vittorio', 'alessandra']),
  dayType: z.string().min(1),
  vibe: z.string().min(1),
  risk: z.string().min(1),
  season: z.enum(['spring', 'summer', 'fall', 'winter']).optional(),
  rejectedIds: z.array(z.string()).optional(),
});

// ── Generate 5 Outfits (closet-only) ──────────────────────────────────────────

const closetOutfitFormalitySchema = z.enum(['business', 'smart-casual', 'casual']);

const closetOutfitWeatherContextSchema = z
  .object({
    temperatureC: z.number(),
    apparentTemperatureC: z.number().optional(),
    /** Open-Meteo WMO weather code — drives rain/snow-aware material guidance. */
    weatherCode: z.number().optional(),
    season: z.enum(['winter', 'spring', 'summer', 'fall']).optional(),
    summary: z.string().optional(),
    stylingHint: z.string().optional(),
  })
  .nullable()
  .optional();

export const generateClosetOutfitsSchema = z.object({
  formality: closetOutfitFormalitySchema,
  weatherContext: closetOutfitWeatherContextSchema,
  trendiness: z.number().min(0).max(100).optional(),
  fragranceVariety: z.number().min(0).max(100).optional(),
  /** Location-derived, for seasonal fashion trend lookup — separate from weatherContext since it isn't weather data. */
  hemisphere: z.enum(['northern', 'southern']).optional(),
  region: z.string().trim().max(200).optional(),
  /** Freeform steering guidance — occasion, style direction, things to avoid. */
  additionalDetails: z.string().trim().max(500).optional(),
  /** How many outfits to generate — defaults to 5 when omitted. */
  count: z.union([z.literal(1), z.literal(3), z.literal(5)]).optional(),
});

export const generateClosetOutfitVariationsSchema = z.object({
  formality: closetOutfitFormalitySchema,
  weatherContext: closetOutfitWeatherContextSchema,
  trendiness: z.number().min(0).max(100).optional(),
  fragranceVariety: z.number().min(0).max(100).optional(),
  hemisphere: z.enum(['northern', 'southern']).optional(),
  region: z.string().trim().max(200).optional(),
  additionalDetails: z.string().trim().max(500).optional(),
  baseItemIds: z.array(z.string()).min(2),
  swapItemIds: z.array(z.string()).min(1).max(2),
});

// Partial update: caller sends the outfit's current full item list plus the
// desired hat/bag state, and the server adds/removes just those slots — every
// other already-chosen item is left untouched, and title/whyItWorks are
// passed through unchanged since only the item list and sketch should change.
export const updateClosetOutfitAccessoriesSchema = z.object({
  itemIds: z.array(z.string()).min(2),
  title: z.string().min(1),
  whyItWorks: z.string().min(1),
  formality: closetOutfitFormalitySchema,
  includeHat: z.boolean(),
  includeBag: z.boolean(),
});

export const createClosetItemPairSchema = z.object({
  itemIds: z.array(z.string()).length(2),
});

export const setClosetOutfitFeedbackSchema = z.object({
  feedbackId: z.string().min(1),
  feedback: z.enum(['love', 'hate']).nullable(),
});

export type StylistId = 'vittorio' | 'alessandra';
export type AnalyzeClosetItemPayload = z.infer<typeof analyzeClosetItemSchema>;
export type ClassifyItemKindPayload = z.infer<typeof classifyItemKindSchema>;
export type SaveClosetItemPayload = z.infer<typeof saveClosetItemSchema>;
export type UpdateClosetItemPayload = z.infer<typeof updateClosetItemSchema>;
export type GenerateClosetSketchPayload = z.infer<typeof generateClosetSketchSchema>;
export type GenerateClosetSketchOptions = Pick<GenerateClosetSketchPayload, 'title' | 'category' | 'lensShape' | 'frameColor'>;
export type ClosetMatchPayload = z.infer<typeof closetMatchSchema>;
export type HelpMePickPayload = z.infer<typeof helpMePickSchema>;
export type GenerateClosetOutfitsPayload = z.infer<typeof generateClosetOutfitsSchema>;
export type GenerateClosetOutfitVariationsPayload = z.infer<typeof generateClosetOutfitVariationsSchema>;
export type UpdateClosetOutfitAccessoriesPayload = z.infer<typeof updateClosetOutfitAccessoriesSchema>;
export type SetClosetOutfitFeedbackPayload = z.infer<typeof setClosetOutfitFeedbackSchema>;
export type CreateClosetItemPairPayload = z.infer<typeof createClosetItemPairSchema>;

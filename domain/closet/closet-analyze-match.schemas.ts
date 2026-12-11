import { z } from 'zod';

// Extracted from backend/src/modules/closet/closet.schemas.ts (a much
// larger file covering many other endpoints this domain module doesn't
// need) -- just the two response schemas closet-prompt-builders.ts's
// callers (analyzeItem, matchItems) validate against.

export const analyzeResponseSchema = z.object({
  title: z.string(),
  category: z.string(),
  brand: z.string(),
  subcategory: z.string().nullable().optional(),
  primaryColor: z.string().nullable().optional(),
  colorFamily: z.string().nullable().optional(),
  material: z.string().nullable().optional(),
  formality: z.string().nullable().optional(),
  silhouette: z.string().nullable().optional(),
  weight: z.string().nullable().optional(),
  pattern: z.string().nullable().optional(),
  lensShape: z.string().nullable().optional(),
  frameColor: z.string().nullable().optional(),
});

export const matchResponseSchema = z.object({
  matches: z.array(
    z.object({
      suggestionIndex: z.number(),
      matchedItemId: z.string().nullable(),
    }),
  ),
});

// ── Wardrobe audit response (Item 2 P1) ──────────────────────────────────────
// One vision call per item; only the five structural audit fields plus an
// overall confidence. Title/category are deliberately absent — the audit
// never rewrites them.

export const auditResponseSchema = z.object({
  length: z.string().nullable().optional(),
  structuredSubtype: z.string().nullable().optional(),
  layeringRole: z.string().nullable().optional(),
  closure: z.string().nullable().optional(),
  collar: z.string().nullable().optional(),
  confidence: z.number().int().min(0).max(100),
});

// ── Closet sketch vision descriptions ─────────────────────────────────────────
// Also extracted from closet.schemas.ts -- consumed by closet-ai-sketch-service.ts.

export const footwearDescriptionSchema = z.object({
  type:                z.string(),
  color:               z.string(),
  colorDetails:        z.string(),
  primaryMaterial:     z.string(),
  secondaryMaterials:  z.string(),
  toeShape:            z.string(),
  silhouetteProfile:   z.string(),
  vampConstruction:    z.string(),
  fasteningSystem:     z.string(),
  soleProfile:         z.string(),
  heelType:            z.string(),
  upperPaneling:       z.string(),
  stitchingDetails:    z.string(),
  hardwareDetails:     z.string(),
  distinctiveFeatures: z.string(),
  brandLanguage:       z.string(),
  stylingNotes:        z.string(),
  mustPreserve:        z.array(z.string()).max(6),
});

export const enhancedGarmentDescriptionSchema = z.object({
  type:                z.string(),
  color:               z.string(),
  material:            z.string(),
  silhouette:          z.string(),
  details:             z.string(),
  constructionDetails: z.string(),
  standoutFeatures:    z.string(),
  stylingNotes:        z.string(),
  mustPreserve:        z.array(z.string()).max(5),
});

// Bags, watches, belts, hats, jewelry, scarves and similar non-footwear
// accessories -- previously had NO vision analysis at all (closet-sketch
// -service.ts's isAccessory branch sent the sketch model a bare "as shown"
// for color and generic hardware/stitching text, no mustPreserve, nothing
// extracted from the actual photo). A real, reported bug: a silver/grey
// Rimowa cabin case generated as deep green -- with no real color
// instruction to override it, the image model fell back to its own
// training-data association for a recognizable branded product rather
// than the photo actually provided. Mirrors enhancedGarmentDescriptionSchema.
export const accessoryDescriptionSchema = z.object({
  type:                z.string(),
  color:               z.string(),
  material:            z.string(),
  silhouette:          z.string(),
  details:             z.string(),
  constructionDetails: z.string(),
  standoutFeatures:    z.string(),
  stylingNotes:        z.string(),
  mustPreserve:        z.array(z.string()).max(5),
});

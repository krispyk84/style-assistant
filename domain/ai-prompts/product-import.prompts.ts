// Prompt construction for the "Save to Closet" product-URL import path --
// new, on-device-only functionality (no backend equivalent ever existed).
// Reuses domain/closet/closet-prompt-builders.ts's analyzeResponseSchema
// JSON schema (buildAnalyzeJsonSchema) unchanged, since the OUTPUT shape
// (title/category/brand/etc.) is identical to the existing photo-analysis
// autofill -- only the INSTRUCTIONS differ here, not the schema.
//
// Deliberately a separate instruction set from closet-prompt-builders.ts's
// ANALYZE_INSTRUCTIONS rather than widening that shared one: that
// instruction's "only return a brand if you can see it clearly" caution
// exists because a user's own free-text note is not a reliable brand
// source. A retailer's own product page is a categorically different,
// authoritative source -- it should be trusted for brand/material/color
// when explicitly stated, which is the opposite instruction.

import {
  ANALYZE_CATEGORY_LIST,
  ANALYZE_FORMALITY_OPTIONS,
  ANALYZE_SILHOUETTE_OPTIONS,
  ANALYZE_COLOR_FAMILY_OPTIONS,
  ANALYZE_WEIGHT_OPTIONS,
  ANALYZE_PATTERN_OPTIONS,
} from '../closet/closet-prompt-builders.js';
import type { ParsedProductPage } from '../product-import/parse-product-page.js';

export const PRODUCT_IMPORT_INSTRUCTIONS =
  'You are a fashion expert cataloguing a wardrobe from a retailer\'s own product page. ' +
  'The provided text is scraped directly from that page (title, description, structured product data) -- treat facts explicitly stated there (brand, material, color) as authoritative, not a guess, even without a clear view of a tag or logo in the photo. ' +
  'Use the photo (when provided) to confirm visual details and determine anything the text does not state, especially the garment\'s silhouette/cut -- retail copy often states fit directly (e.g. "slim fit", "relaxed through the thigh", "oversized"), which is a strong, reliable signal for the silhouette field; prefer it over guessing from the photo alone when both exist. ' +
  'For sunglasses, populate lensShape and frameColor instead of silhouette/weight/pattern.';

function describeParsedPage(parsed: ParsedProductPage): string {
  const lines = ['Scraped product page data (authoritative -- trust explicitly stated facts over visual guesswork):'];
  if (parsed.title) lines.push(`- Title: ${parsed.title}`);
  if (parsed.brand) lines.push(`- Brand: ${parsed.brand}`);
  if (parsed.description) lines.push(`- Description: ${parsed.description}`);
  if (parsed.color) lines.push(`- Color: ${parsed.color}`);
  if (parsed.material) lines.push(`- Material: ${parsed.material}`);
  if (parsed.price) lines.push(`- Price: ${parsed.price}${parsed.currency ? ` ${parsed.currency}` : ''}`);
  return lines.join('\n');
}

type ProductImportContentBlock =
  | { type: 'input_image'; image_url: string; detail?: 'high' }
  | { type: 'input_text'; text: string };

export function buildProductImportUserContent(
  parsed: ParsedProductPage,
  photoDataUrl: string | null,
): ProductImportContentBlock[] {
  const content: ProductImportContentBlock[] = [];
  if (photoDataUrl) {
    content.push({ type: 'input_image', image_url: photoDataUrl, detail: 'high' });
  }
  content.push({
    type: 'input_text',
    text:
      `${describeParsedPage(parsed)}\n\n` +
      `Identify this garment or accessory and return structured metadata. Categories: ${ANALYZE_CATEGORY_LIST}. Formality: ${ANALYZE_FORMALITY_OPTIONS}. Silhouette: ${ANALYZE_SILHOUETTE_OPTIONS}. ColorFamily: ${ANALYZE_COLOR_FAMILY_OPTIONS}. Weight: ${ANALYZE_WEIGHT_OPTIONS}. Pattern: ${ANALYZE_PATTERN_OPTIONS}. ` +
      'Return all fields you can determine from the page data and photo together.',
  });
  return content;
}

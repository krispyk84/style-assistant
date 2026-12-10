// New, on-device-only feature: "Save to Closet" via a pasted product URL
// (no backend equivalent ever existed -- this never shipped server-side).
// Fetches the page with a PLAIN http(s) GET only -- no headless-browser/
// JS-rendering fallback and no OpenAI-hosted browsing tool. Research before
// building this confirmed OpenAI's Responses API `web_search` tool is
// search-and-cite, not "fetch this exact URL" -- it cannot reliably visit a
// specific known page, and is documented as unreliable when combined with
// structured JSON output in the same call. A plain fetch is therefore the
// only mechanism here; a site that blocks it (confirmed live: H&M returns
// 403 to a server-side-style fetch) or renders product data only via
// client-side JS surfaces a clear "couldn't read this page" error so the
// caller falls back to the ordinary manual-entry form -- never a silent
// failure.

import { File, Directory, Paths } from 'expo-file-system';
import type { z } from 'zod';
import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { randomUuid } from '@/lib/uuid';
import { parseProductPage, hasUsableProductData, type ParsedProductPage } from '@/domain/product-import/parse-product-page';
import { buildAnalyzeJsonSchema } from '@/domain/closet/closet-prompt-builders';
import { analyzeResponseSchema } from '@/domain/closet/closet-analyze-match.schemas';
import { PRODUCT_IMPORT_INSTRUCTIONS, buildProductImportUserContent } from '@/domain/ai-prompts/product-import.prompts';

const FETCH_TIMEOUT_MS = 15_000;

// A real browser UA, not a generic fetch/Node one -- several retailers
// (confirmed live against H&M) 403 a request that identifies itself as a
// script/bot. This doesn't guarantee access (real anti-bot systems check
// far more than this header), but it's the one lever available from a
// plain fetch, and costs nothing to set.
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

export class ProductImportError extends Error {}

async function fetchProductPageHtml(url: string): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': BROWSER_USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new ProductImportError(`This page couldn't be read (the site returned an error). Try Library or Camera instead, or fill in the details manually.`);
    }
    return await response.text();
  } catch (error) {
    if (error instanceof ProductImportError) throw error;
    if (error instanceof Error && error.name === 'AbortError') {
      throw new ProductImportError('That page took too long to load. Try Library or Camera instead, or fill in the details manually.');
    }
    throw new ProductImportError("Couldn't reach that link. Check the URL and try again, or fill in the details manually.");
  } finally {
    clearTimeout(timeout);
  }
}

/** Downloads the product photo to a local temp file so it can flow through the exact same uploadImage/sketch pipeline a picked Library/Camera photo does. */
async function downloadProductImage(imageUrl: string): Promise<{ uri: string; mimeType: string }> {
  const extension = imageUrl.split('?')[0]!.split('.').pop()?.toLowerCase();
  const mimeType = extension === 'png' ? 'image/png' : extension === 'webp' ? 'image/webp' : 'image/jpeg';
  const destination = new File(new Directory(Paths.cache), `product-import-${randomUuid()}.${extension === 'png' || extension === 'webp' ? extension : 'jpg'}`);
  // Same browser User-Agent as the HTML fetch -- several CDNs (Shopify's
  // included, in practice) apply hotlink/anti-bot protection to image
  // requests independently of the page request, 403ing a request that
  // doesn't look like a real browser even when the HTML fetch succeeded.
  const downloaded = await File.downloadFileAsync(imageUrl, destination, {
    headers: { 'User-Agent': BROWSER_USER_AGENT, Accept: 'image/*' },
  });
  return { uri: downloaded.uri, mimeType };
}

function imageToDataUrl(uri: string, mimeType: string): string | null {
  try {
    const file = new File(uri);
    if (!file.exists) return null;
    return `data:${mimeType};base64,${file.base64Sync()}`;
  } catch {
    return null;
  }
}

export type ProductImportResult = {
  fields: z.infer<typeof analyzeResponseSchema>;
  /** Local file:// URI of the downloaded product photo, ready to pass to the same uploadImage() flow a picked photo goes through. Null if the page had no usable image. */
  localImageUri: string | null;
  /** The downloaded photo's real mime type -- uploadImage defaults to image/jpeg when unset, so this must be threaded through rather than dropped. Null when localImageUri is null. */
  localImageMimeType: string | null;
  /** Set only when the fields import succeeded but no photo came with it (no image found on the page, or the image download failed) -- the caller surfaces this as a non-fatal warning rather than leaving the missing photo unexplained. */
  photoWarning: string | null;
  parsed: ParsedProductPage;
};

export async function importProductFromUrlLocally(url: string, onUsage?: OnUsage): Promise<ProductImportResult> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new ProductImportError('That doesn\'t look like a valid link.');
  }
  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    throw new ProductImportError('That doesn\'t look like a valid link.');
  }

  const html = await fetchProductPageHtml(parsedUrl.toString());
  const parsed = parseProductPage(html, parsedUrl.toString());

  if (!hasUsableProductData(parsed)) {
    throw new ProductImportError("Couldn't find product details on that page. Try Library or Camera instead, or fill in the details manually.");
  }

  let localImageUri: string | null = null;
  let localImageMimeType: string | null = null;
  let photoDataUrl: string | null = null;
  let photoWarning: string | null = null;
  if (parsed.imageUrls.length > 0) {
    try {
      const downloaded = await downloadProductImage(parsed.imageUrls[0]!);
      localImageUri = downloaded.uri;
      localImageMimeType = downloaded.mimeType;
      photoDataUrl = imageToDataUrl(downloaded.uri, downloaded.mimeType);
    } catch (error) {
      // A product photo failing to download shouldn't block the rest of the
      // import -- the scraped text alone is still enough to autofill most
      // fields; the user can add a photo manually via Library/Camera after.
      // Still surfaced to the caller as a warning rather than only logged,
      // so a missing photo doesn't look unexplained.
      console.error('[product-import] photo download failed', error);
      photoWarning = "Found the product details, but couldn't load its photo. Add one via Library or Camera.";
    }
  } else {
    photoWarning = "Found the product details, but that page didn't have a usable photo. Add one via Library or Camera.";
  }

  const fields = await openAiClient.createStructuredResponse({
    schema: analyzeResponseSchema,
    jsonSchema: buildAnalyzeJsonSchema(),
    instructions: PRODUCT_IMPORT_INSTRUCTIONS,
    userContent: buildProductImportUserContent(parsed, photoDataUrl),
    feature: 'product-import',
    onUsage,
  });

  return { fields, localImageUri, localImageMimeType, photoWarning, parsed };
}

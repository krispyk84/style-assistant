// Local-first replacement for api-closet-service.ts (full cutover --
// docs/architecture/local-first-migration-assessment.md Phases 5/6). All
// data lives in lib/db (Drizzle/SQLite); AI calls go directly to OpenAI
// via lib/ai/openai-client.ts using the user's own BYOK key
// (lib/ai/api-key-store.ts) instead of the backend.
//
// Fully ported: CRUD, analyzeItem, classifyItemKind, item +
// paired-item sketch generation, helpMePick, generateOutfits,
// generateOutfitVariations, updateOutfitAccessories, setOutfitFeedback,
// analyseCloset (WP1b — deterministic score on-device + one cached AI
// interpretation; see lib/closet-ai/closet-analysis-service.ts) — all
// synchronous on-device (no job/poll -- see
// lib/closet-ai/closet-sketch-service.ts's header comment for why).

import { db } from '@/lib/db/client';
import {
  getClosetItems,
  getClosetItemById,
  createClosetItem,
  updateClosetItem as updateClosetItemRow,
  softDeleteClosetItem,
  incrementClosetItemAnchorCount,
} from '@/lib/db/repositories/closet-items.repository';
import type { ClosetItemRow } from '@/lib/db/repositories/closet-items.repository';
import { setOutfitFeedback as setOutfitFeedbackRow } from '@/lib/db/repositories/closet-outfit-feedback.repository';
import { toFrontendClosetItem } from '@/lib/db/mappers/closet-item-mapper';
import { pathFromUri, imageUriFor, deleteImage } from '@/lib/images/local-image-store';
import { thumbnailPathForImagePath } from '@/lib/images/image-paths';
import { analyzeClosetItemLocally, classifyItemKindLocally, localImageToDataUrl } from '@/lib/closet-ai/closet-ai-service';
import { generateClosetItemSketchLocally, generateClosetItemPairSketchLocally, type ClosetItemPairSource } from '@/lib/closet-ai/closet-sketch-service';
import { helpMePickLocally } from '@/lib/closet-ai/closet-help-me-pick-service';
import { generateOutfitsLocally, generateOutfitVariationsLocally, updateOutfitAccessoriesLocally } from '@/lib/closet-ai/closet-outfit-generation-service';
import { analyseClosetLocally } from '@/lib/closet-ai/closet-analysis-service';
import { loadAppSettings } from '@/lib/app-settings-storage';
import { resolveSketchJob, getSketchJob } from '@/lib/closet-ai/closet-sketch-job-registry';
import { importProductFromUrlLocally, ProductImportError } from '@/lib/product-import-ai/product-import-service';
import { recordAiUsage } from '@/lib/ai/usage-tracker';
import { AiRequestError } from '@/lib/ai/ai-request-error';
import { classifyGenerationError } from '@/lib/generation-errors';
import { randomUuid } from '@/lib/uuid';
import { mockClosetService } from '@/services/closet/mock-closet-service';
import type { ClosetService } from '@/services/closet/closet-service';
import type {
  AnalyzeClosetItemResponse,
  ClosetGeneratedOutfit,
  GenerateClosetOutfitVariationsRequest,
  GenerateClosetOutfitsRequest,
  GenerateClosetSketchResponse,
} from '@/types/api';
import type { ClosetItem } from '@/types/closet';

// Mirrors backend/src/modules/closet/closet.service.ts's local constants
// (not shared with lib/closet-match-taxonomy.ts either, there or here) --
// used only to pick a sensible default title/category when pairing a
// blazer with trousers into a suit.
const BLAZER_CATEGORIES = new Set(['Blazer', 'Sports Jacket']);
const TROUSER_CATEGORIES = new Set(['Trousers']);

/**
 * In-flight closet generation calls, keyed by request fingerprint —
 * concurrent callers share one paid request (GEN_CONSOLIDATION). Mirrors
 * closet-analysis-service's `inFlightInterpretations` and
 * outfits-generation-service's `dedupeInFlight`. The hook's in-flight
 * refs are the first line of defence; this is the service-level guard, so
 * a second concurrent call for the same work — e.g. two screen instances
 * — never starts a second paid styling request. The shared promise
 * carries the FIRST caller's AbortSignal for sketch cancellation; in
 * practice there is one caller, so this is not a live distinction.
 * The fingerprint covers every field that changes the generation
 * (formality, wardrobe scope, count / swapped items, steering text,
 * settings, and the stable weather fields — never `fetchedAt`, which
 * changes on every weather fetch and would defeat the dedupe).
 */
const inFlightClosetGenerations = new Map<string, Promise<{ outfits: ClosetGeneratedOutfit[] }>>();

function closetGenerationFingerprint(
  kind: 'outfits' | 'variations',
  request: GenerateClosetOutfitsRequest | GenerateClosetOutfitVariationsRequest,
): string {
  const weather = request.weatherContext
    ? {
        t: request.weatherContext.temperatureC,
        a: request.weatherContext.apparentTemperatureC,
        hi: request.weatherContext.dailyHighC,
        lo: request.weatherContext.dailyLowC,
        code: request.weatherContext.weatherCode,
        season: request.weatherContext.season,
      }
    : null;
  const base = {
    kind,
    formality: request.formality,
    collectionId: request.collectionId ?? null,
    additionalDetails: request.additionalDetails ?? '',
    trendiness: request.trendiness ?? null,
    fragranceVariety: request.fragranceVariety ?? null,
    hemisphere: request.hemisphere ?? null,
    region: request.region ?? null,
    weather,
  };
  if (kind === 'outfits') {
    return JSON.stringify({ ...base, count: (request as GenerateClosetOutfitsRequest).count ?? 5 });
  }
  const variations = request as GenerateClosetOutfitVariationsRequest;
  return JSON.stringify({
    ...base,
    baseItemIds: [...variations.baseItemIds].sort(),
    swapItemIds: [...variations.swapItemIds].sort(),
  });
}

function dedupeClosetGeneration(
  fingerprint: string,
  run: () => Promise<{ outfits: ClosetGeneratedOutfit[] }>,
): Promise<{ outfits: ClosetGeneratedOutfit[] }> {
  const existing = inFlightClosetGenerations.get(fingerprint);
  if (existing) return existing;
  const promise = run().finally(() => {
    if (inFlightClosetGenerations.get(fingerprint) === promise) inFlightClosetGenerations.delete(fingerprint);
  });
  inFlightClosetGenerations.set(fingerprint, promise);
  return promise;
}

function toPairSketchSource(item: ClosetItemRow): ClosetItemPairSource {
  return {
    title: item.title,
    category: item.category,
    primaryColor: item.primaryColor,
    colorFamily: item.colorFamily,
    material: item.material,
    pattern: item.pattern,
    silhouette: item.silhouette,
    imageUri: item.sketchImagePath
      ? imageUriFor(item.sketchImagePath)
      : item.uploadedImagePath
        ? imageUriFor(item.uploadedImagePath)
        : null,
  };
}

/** Converts a thrown business-rule Error (e.g. "add at least 10 items") into the ApiResponse error shape every generation method below shares -- the frontend only ever reads `.message`, not `.code`, for these flows. WP5: an AiRequestError keeps its own code (OPENAI_TIMEOUT, OPENAI_API_KEY_MISSING, …) instead of being flattened into the fallback code — the code is what lib/generation-errors.ts classifies on, and the message alone cannot carry it (the parser embeds raw provider text in the message). */
function toErrorResponse(code: string, error: unknown) {
  const preservedCode = error instanceof AiRequestError ? error.code : code;
  return { success: false as const, data: null, error: { code: preservedCode, message: error instanceof Error ? error.message : 'Something went wrong. Please try again.' } };
}

export const localFirstClosetService: ClosetService = {
  ...mockClosetService,

  async getItems() {
    const rows = await getClosetItems(db);
    // Background reconcile intentionally not implemented here -- there is
    // no backend to reconcile against (the backend has been fully retired,
    // not just deprioritized -- see CLAUDE.md's "no server-side code"
    // decision).
    return { success: true, data: { items: rows.map(toFrontendClosetItem) }, error: null };
  },

  async getItem(id: string) {
    const row = await getClosetItemById(id, db);
    if (!row) return { success: false, data: null, error: { code: 'NOT_FOUND', message: 'Closet item not found.' } };
    return { success: true, data: toFrontendClosetItem(row), error: null };
  },

  async saveItem(request) {
    const now = new Date();
    const id = randomUuid();
    const row = await createClosetItem(
      {
        id,
        title: request.title,
        brand: request.brand,
        size: request.size,
        category: request.category,
        subcategory: request.subcategory ?? null,
        primaryColor: request.primaryColor ?? null,
        colorFamily: request.colorFamily ?? null,
        material: request.material ?? null,
        formality: request.formality ?? null,
        silhouette: request.silhouette ?? null,
        season: request.season ?? null,
        weight: request.weight ?? null,
        pattern: request.pattern ?? null,
        notes: request.notes ?? null,
        fitStatus: request.fitStatus ?? null,
        lensShape: request.lensShape ?? null,
        frameColor: request.frameColor ?? null,
        uploadedImagePath: request.uploadedImageUrl ? pathFromUri(request.uploadedImageUrl) : null,
        uploadedImageThumbnailPath: request.uploadedImageUrl
          ? thumbnailPathForImagePath(pathFromUri(request.uploadedImageUrl))
          : null,
        sketchImagePath: request.sketchImageUrl ? pathFromUri(request.sketchImageUrl) : null,
        sketchImageThumbnailPath: request.sketchImageUrl
          ? thumbnailPathForImagePath(pathFromUri(request.sketchImageUrl))
          : null,
        sketchStatus: request.sketchImageUrl ? 'ready' : 'failed',
        savedAt: now,
        createdAt: now,
        updatedAt: now,
      },
      db,
    );
    return { success: true, data: toFrontendClosetItem(row), error: null };
  },

  async updateItem(request) {
    const { id, ...patch } = request;
    // A replaced image gets the replacement's thumbnail (derived from the
    // new path — null when the new image has no companion thumbnail, e.g.
    // a picker temp URI); an untouched image keeps its stored thumbnail.
    const uploadedImagePath = patch.uploadedImageUrl !== undefined ? pathFromUri(patch.uploadedImageUrl) : undefined;
    const sketchImagePath = patch.sketchImageUrl !== undefined ? pathFromUri(patch.sketchImageUrl) : undefined;
    // Read the pre-update row only when an image is actually changing, so
    // this stays a no-op extra query for the common field-only edit path.
    // Needed to clean up the file a changed path replaces -- sketch
    // regeneration now writes a fresh path every time (closet-sketch-
    // service.ts's uniqueSketchStorageId), so without this the old sketch
    // file would never be deleted and would just accumulate on disk.
    const previous =
      uploadedImagePath !== undefined || sketchImagePath !== undefined ? await getClosetItemById(id, db) : null;
    const row = await updateClosetItemRow(
      id,
      {
        ...patch,
        subcategory: patch.subcategory ?? undefined,
        uploadedImagePath,
        uploadedImageThumbnailPath:
          uploadedImagePath !== undefined ? thumbnailPathForImagePath(uploadedImagePath) : undefined,
        sketchImagePath,
        sketchImageThumbnailPath:
          sketchImagePath !== undefined ? thumbnailPathForImagePath(sketchImagePath) : undefined,
      },
      db,
    );
    if (!row) return { success: false, data: null, error: { code: 'NOT_FOUND', message: 'Closet item not found.' } };
    if (previous) {
      if (uploadedImagePath !== undefined && previous.uploadedImagePath && previous.uploadedImagePath !== uploadedImagePath) {
        deleteImage(previous.uploadedImagePath, previous.uploadedImageThumbnailPath);
      }
      if (sketchImagePath !== undefined && previous.sketchImagePath && previous.sketchImagePath !== sketchImagePath) {
        deleteImage(previous.sketchImagePath, previous.sketchImageThumbnailPath);
      }
    }
    return { success: true, data: toFrontendClosetItem(row), error: null };
  },

  async deleteItem(id: string) {
    const row = await getClosetItemById(id, db);
    if (row) deleteImage(row.uploadedImagePath, row.uploadedImageThumbnailPath);
    if (row?.sketchImagePath) deleteImage(row.sketchImagePath, row.sketchImageThumbnailPath);
    await softDeleteClosetItem(id, db);
    return { success: true, data: { deleted: true }, error: null };
  },

  async analyzeItem(request): Promise<{ success: boolean; data: AnalyzeClosetItemResponse | null; error: null }> {
    const imageUri = request.uploadedImageUrl ?? request.sketchImageUrl ?? null;
    const result = await analyzeClosetItemLocally({ imageUri, description: request.description }, recordAiUsage);
    return { success: true, data: result, error: null };
  },

  async classifyItemKind(request) {
    if (!request.uploadedImageUrl) {
      return { success: false, data: null, error: { code: 'IMAGE_UNAVAILABLE', message: 'The item image is no longer available.' } };
    }
    const result = await classifyItemKindLocally(request.uploadedImageUrl, recordAiUsage);
    return { success: true, data: result, error: null };
  },

  async generateItemSketch(request): Promise<{ success: boolean; data: GenerateClosetSketchResponse | null; error: null }> {
    const jobId = randomUuid();
    const imageUri = request.uploadedImageUrl ?? null;
    if (!imageUri) {
      resolveSketchJob(jobId, { sketchStatus: 'failed', sketchImageUrl: null });
      return { success: true, data: { jobId }, error: null };
    }

    try {
      const dataUrl = localImageToDataUrl(imageUri);
      if (!dataUrl) throw new Error('The item image is no longer available.');

      const saved = await generateClosetItemSketchLocally(
        jobId,
        dataUrl,
        { title: request.title, category: request.category, lensShape: request.lensShape, frameColor: request.frameColor },
        recordAiUsage,
      );
      // saved.imagePath is a relative storage key (lib/images/local-image-store.ts),
      // not a displayable URI -- every other path in this file resolves
      // through imageUriFor() before handing a path to the UI (see
      // lib/db/mappers/closet-item-mapper.ts's identical conversion for the
      // load path); this is the one spot that didn't, so a newly generated
      // sketch reported "ready" with nothing rendering in the Save to Closet
      // preview (a relative key like "closet-item-sketch/x.jpg" isn't a
      // valid <Image> source).
      resolveSketchJob(jobId, { sketchStatus: 'ready', sketchImageUrl: imageUriFor(saved.imagePath) });
    } catch (error) {
      // WP5: store the classified message, not the raw error — the parser
      // embeds raw provider text ("(HTTP …: …)") in image-failure messages,
      // and this string renders verbatim as GeneratedSketchPanel's
      // failedDetail / the save-to-closet sketch error.
      const message = classifyGenerationError(error).message;
      console.error('[closet-sketch] generation failed', error);
      resolveSketchJob(jobId, { sketchStatus: 'failed', sketchImageUrl: null, sketchErrorMessage: message });
    }

    return { success: true, data: { jobId }, error: null };
  },

  async getItemSketch(jobId: string) {
    const job = getSketchJob(jobId);
    if (!job) return { success: false, data: null, error: { code: 'NOT_FOUND', message: 'Sketch job not found.' } };
    return { success: true, data: job, error: null };
  },

  async recordAnchorUsed(id: string) {
    await incrementClosetItemAnchorCount(id, db);
    return { success: true, data: { recorded: true }, error: null };
  },

  async recordMatchUsed() {
    // matchCount is informational only on-device today (no server-side
    // ranking left to feed) -- accepted as a no-op rather than adding a
    // repository function with no current reader.
    return { success: true, data: { recorded: true }, error: null };
  },

  async createPairedItem([id1, id2]) {
    const [item1, item2] = await Promise.all([getClosetItemById(id1, db), getClosetItemById(id2, db)]);
    if (!item1 || !item2) {
      return { success: false, data: null, error: { code: 'NOT_FOUND', message: 'One or both items were not found.' } };
    }

    const isSuitPair =
      (BLAZER_CATEGORIES.has(item1.category) && TROUSER_CATEGORIES.has(item2.category)) ||
      (BLAZER_CATEGORIES.has(item2.category) && TROUSER_CATEGORIES.has(item1.category));
    const suitColor = item1.primaryColor || item1.colorFamily || item2.primaryColor || item2.colorFamily;
    const title = isSuitPair && suitColor ? `${suitColor} Suit` : `${item1.title} & ${item2.title}`;
    const category = isSuitPair ? 'Suit' : item1.category;

    const id = randomUuid();
    const now = new Date();

    try {
      const saved = await generateClosetItemPairSketchLocally(
        id,
        [toPairSketchSource(item1), toPairSketchSource(item2)],
        isSuitPair ? suitColor : null,
        recordAiUsage,
      );
      const row = await createClosetItem(
        {
          id,
          title,
          brand: '',
          size: '',
          category,
          sketchImagePath: saved.imagePath,
          // The pair sketch was just generated via saveImageBase64, so its
          // 400px thumbnail already exists — persist the path it returned
          // rather than re-deriving it.
          sketchImageThumbnailPath: saved.thumbnailPath,
          sketchStatus: 'ready',
          savedAt: now,
          createdAt: now,
          updatedAt: now,
        },
        db,
      );
      return { success: true, data: toFrontendClosetItem(row), error: null };
    } catch (error) {
      console.error('[closet] paired item sketch generation failed', error);
      const row = await createClosetItem(
        { id, title, brand: '', size: '', category, sketchStatus: 'failed', savedAt: now, createdAt: now, updatedAt: now },
        db,
      );
      return { success: true, data: toFrontendClosetItem(row), error: null };
    }
  },

  async helpMePick(request) {
    try {
      const result = await helpMePickLocally(request, db, recordAiUsage);
      return { success: true, data: result, error: null };
    } catch (error) {
      return toErrorResponse('HELP_ME_PICK_FAILED', error);
    }
  },

  async generateOutfits(request, options?: { signal?: AbortSignal }) {
    try {
      const result = await dedupeClosetGeneration(
        closetGenerationFingerprint('outfits', request),
        () => generateOutfitsLocally(request, db, recordAiUsage, options),
      );
      return { success: true, data: result, error: null };
    } catch (error) {
      return toErrorResponse('CLOSET_OUTFITS_INVALID', error);
    }
  },

  async generateOutfitVariations(request, options?: { signal?: AbortSignal }) {
    try {
      const result = await dedupeClosetGeneration(
        closetGenerationFingerprint('variations', request),
        () => generateOutfitVariationsLocally(request, db, recordAiUsage, options),
      );
      return { success: true, data: result, error: null };
    } catch (error) {
      return toErrorResponse('CLOSET_OUTFITS_INVALID', error);
    }
  },

  async updateOutfitAccessories(request) {
    try {
      const result = await updateOutfitAccessoriesLocally(request, db, recordAiUsage);
      return { success: true, data: result, error: null };
    } catch (error) {
      return toErrorResponse('CLOSET_OUTFITS_INVALID', error);
    }
  },

  async setOutfitFeedback(request) {
    const updated = await setOutfitFeedbackRow(request.feedbackId, request.feedback, db);
    if (!updated) {
      return { success: false, data: null, error: { code: 'OUTFIT_FEEDBACK_NOT_FOUND', message: 'No generated outfit exists for the provided id.' } };
    }
    return { success: true, data: { feedbackId: request.feedbackId, feedback: request.feedback }, error: null };
  },

  async analyseCloset(options) {
    try {
      // Personal style preferences feed the interpretation prompt and its
      // fingerprint (changing them stales the AI insights independently of
      // the score — see closet-analysis-service.ts).
      const settings = await loadAppSettings();
      const result = await analyseClosetLocally(db, {
        forceRefresh: options?.forceRefresh,
        preferences: {
          trendiness: settings.trendiness,
          lastStylingFormality: settings.lastStylingFormality,
          lastStylingClosetOnly: settings.lastStylingClosetOnly,
        },
      });
      return { success: true, data: result, error: null };
    } catch (error) {
      return toErrorResponse('CLOSET_ANALYSE_FAILED', error);
    }
  },

  async importProductFromUrl(request) {
    try {
      const result = await importProductFromUrlLocally(request.url, recordAiUsage);
      return {
        success: true,
        data: {
          fields: result.fields,
          localImageUri: result.localImageUri,
          localImageMimeType: result.localImageMimeType,
          photoWarning: result.photoWarning,
        },
        error: null,
      };
    } catch (error) {
      return toErrorResponse(error instanceof ProductImportError ? 'PRODUCT_IMPORT_FAILED' : 'PRODUCT_IMPORT_UNEXPECTED', error);
    }
  },
};

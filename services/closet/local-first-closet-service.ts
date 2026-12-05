// Local-first replacement for api-closet-service.ts (full cutover --
// docs/architecture/local-first-migration-assessment.md Phases 5/6). All
// data lives in lib/db (Drizzle/SQLite); AI calls go directly to OpenAI
// via lib/ai/openai-client.ts using the user's own BYOK key
// (lib/ai/api-key-store.ts) instead of the backend.
//
// Ported so far: full CRUD, analyzeItem, classifyItemKind, matchItems,
// item sketch generation (synchronous on-device, no job/poll -- see
// lib/closet-ai/closet-sketch-service.ts's header comment for why).
// Delegated to mockClosetService, not yet ported: createPairedItem,
// helpMePick, generateOutfits, generateOutfitVariations,
// updateOutfitAccessories, setOutfitFeedback -- the closet-OUTFIT
// generation surface (domain/closet/closet-outfit-builder.ts +
// domain/ai-prompts/closet-outfits.prompts.ts are already in domain/ from
// Phase 1, ready for whoever ports this next; same pattern as this file).

import { db } from '@/lib/db/client';
import {
  getClosetItems,
  getClosetItemById,
  createClosetItem,
  updateClosetItem as updateClosetItemRow,
  softDeleteClosetItem,
  incrementClosetItemAnchorCount,
} from '@/lib/db/repositories/closet-items.repository';
import { toFrontendClosetItem } from '@/lib/db/mappers/closet-item-mapper';
import { pathFromUri, imageUriFor, deleteImage } from '@/lib/images/local-image-store';
import { analyzeClosetItemLocally, classifyItemKindLocally, matchClosetItemsLocally, localImageToDataUrl } from '@/lib/closet-ai/closet-ai-service';
import { generateClosetItemSketchLocally } from '@/lib/closet-ai/closet-sketch-service';
import { recordAiUsage } from '@/lib/ai/usage-tracker';
import { randomUuid } from '@/lib/uuid';
import { mockClosetService } from '@/services/closet/mock-closet-service';
import type { ClosetService } from '@/services/closet/closet-service';
import type {
  AnalyzeClosetItemResponse,
  ClosetMatchResponse,
  GenerateClosetSketchResponse,
  GetClosetSketchResponse,
} from '@/types/api';
import type { ClosetItem } from '@/types/closet';

// In-memory "job" map for generateItemSketch/getItemSketch's existing
// poll-based interface (components/closet/useSaveToClosetSubmit.ts) --
// generation itself is synchronous and already complete by the time a
// jobId is handed back, so the first poll always sees 'ready'/'failed'
// immediately. Kept purely so the existing hook/UI code needs zero
// changes; a future cleanup could make generateItemSketch resolve with
// the sketch directly and drop the poll entirely.
const sketchJobs = new Map<string, GetClosetSketchResponse>();

export const localFirstClosetService: ClosetService = {
  ...mockClosetService,

  async getItems() {
    const rows = await getClosetItems(db);
    // Background reconcile intentionally not implemented here -- there is
    // no backend left to reconcile against once this is the only path
    // (per the full-cutover decision). If a future hybrid phase needs it,
    // lib/migration/migrate-closet-items.ts already has the idempotent
    // merge logic to call here.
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
        sketchImagePath: request.sketchImageUrl ? pathFromUri(request.sketchImageUrl) : null,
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
    const row = await updateClosetItemRow(
      id,
      {
        ...patch,
        subcategory: patch.subcategory ?? undefined,
        uploadedImagePath: patch.uploadedImageUrl !== undefined ? pathFromUri(patch.uploadedImageUrl) : undefined,
        sketchImagePath: patch.sketchImageUrl !== undefined ? pathFromUri(patch.sketchImageUrl) : undefined,
      },
      db,
    );
    if (!row) return { success: false, data: null, error: { code: 'NOT_FOUND', message: 'Closet item not found.' } };
    return { success: true, data: toFrontendClosetItem(row), error: null };
  },

  async deleteItem(id: string) {
    const row = await getClosetItemById(id, db);
    if (row) deleteImage(row.uploadedImagePath, null);
    if (row?.sketchImagePath) deleteImage(row.sketchImagePath, null);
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

  async matchItems(request): Promise<{ success: boolean; data: ClosetMatchResponse | null; error: null }> {
    const result = await matchClosetItemsLocally(
      {
        items: request.items,
        suggestions: request.suggestions.map((s) => ({ ...s, display_name: s.display_name })),
        excludeItemIds: request.excludeItemIds,
        sensitivity: request.sensitivity,
      },
      recordAiUsage,
    );
    return { success: true, data: result, error: null };
  },

  async generateItemSketch(request): Promise<{ success: boolean; data: GenerateClosetSketchResponse | null; error: null }> {
    const jobId = randomUuid();
    const imageUri = request.uploadedImageUrl ?? null;
    if (!imageUri) {
      sketchJobs.set(jobId, { sketchStatus: 'failed', sketchImageUrl: null });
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
      sketchJobs.set(jobId, { sketchStatus: 'ready', sketchImageUrl: imageUriFor(saved.imagePath) });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error.';
      console.error('[closet-sketch] generation failed', error);
      sketchJobs.set(jobId, { sketchStatus: 'failed', sketchImageUrl: null, sketchErrorMessage: message });
    }

    return { success: true, data: { jobId }, error: null };
  },

  async getItemSketch(jobId: string) {
    const job = sketchJobs.get(jobId);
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
};

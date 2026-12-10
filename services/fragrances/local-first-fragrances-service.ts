// On-device implementation of the fragrances service, as part of the
// local-first migration's secondary style features phase.

import { db } from '@/lib/db/client';
import { randomUuid } from '@/lib/uuid';
import { recordAiUsage } from '@/lib/ai/usage-tracker';
import { imageUriFor, pathFromUri } from '@/lib/images/local-image-store';
import {
  searchFragranceCatalog,
  findFragranceById,
  findExistingOwnership,
  createUserFragrance,
  getUserFragrance,
  listUserFragrances as listUserFragrancesRepo,
  updateUserFragrance as updateUserFragranceRepo,
  deleteUserFragrance,
  type FragranceRow,
  type UserFragranceWithCatalog,
} from '@/lib/db/repositories/fragrances.repository';
import { resolveFragranceProfileLocally, createOrReuseManualFragranceLocally } from '@/lib/fragrances-ai/fragrance-profile-service';
import { generateFragranceBottleSketchLocally } from '@/lib/fragrances-ai/fragrance-sketch-service';
import type { FragrancesService } from '@/services/fragrances/fragrances-service';
import type { ApiResponse } from '@/types/api';
import type { Fragrance, ProfileFragranceResult, UserFragrance } from '@/types/fragrance';

function toFragrance(row: FragranceRow): Fragrance {
  return {
    id: row.id,
    brand: row.brand,
    name: row.name,
    concentration: row.concentration,
    topNotes: row.topNotes as string[] | null,
    middleNotes: row.middleNotes as string[] | null,
    baseNotes: row.baseNotes as string[] | null,
    mainAccords: row.mainAccords as Fragrance['mainAccords'],
    primaryVibe: row.primaryVibe,
    secondaryVibes: row.secondaryVibes as string[] | null,
    seasonality: row.seasonality as Record<string, number> | null,
    dayNight: row.dayNight as Record<string, number> | null,
    formality: row.formality as Record<string, number> | null,
    profileSource: row.profileSource as 'llm' | 'manual',
    profileConfidence: row.profileConfidence,
  };
}

function toUserFragrance(row: UserFragranceWithCatalog): UserFragrance {
  return {
    id: row.id,
    fragranceId: row.fragranceId,
    fragrance: toFragrance(row.fragrance),
    originalImageUrl: row.originalImagePath ? imageUriFor(row.originalImagePath) : null,
    bottleSketchUrl: row.bottleSketchImagePath ? imageUriFor(row.bottleSketchImagePath) : null,
    bottleSketchStatus: row.bottleSketchStatus as UserFragrance['bottleSketchStatus'],
    isSignature: row.isSignature,
    currentVolumeMl: row.currentVolumeMl,
    userNotes: row.userNotes,
    profileOverrides: row.profileOverrides as Record<string, unknown> | null,
    createdAt: row.createdAt.toISOString(),
  };
}

function ok<T>(data: T): ApiResponse<T> {
  return { success: true, data, error: null };
}

function fail<T>(code: string, error: unknown): ApiResponse<T> {
  return { success: false, data: null, error: { code, message: error instanceof Error ? error.message : 'Something went wrong.' } };
}

// Sketch previews are generated synchronously; this map just lets
// getSketchPreview(jobId) match the existing job/poll contract the
// Add Fragrance flow's UI already expects, same as
// lib/trips-ai/trip-day-sketch-service.ts's job map.
const sketchJobs = new Map<string, { status: 'ready' | 'failed'; imagePath?: string }>();

export const localFirstFragrancesService: FragrancesService = {
  async searchCatalog(query) {
    try {
      const rows = await searchFragranceCatalog(query, db);
      return ok({ fragrances: rows.map(toFragrance) });
    } catch (error) {
      return fail('FRAGRANCE_SEARCH_FAILED', error);
    }
  },

  async profileFragrance(payload) {
    try {
      const result = await resolveFragranceProfileLocally(payload, db, recordAiUsage);
      const mapped: ProfileFragranceResult =
        result.status === 'needs_review' ? result : { status: result.status, fragrance: toFragrance(result.fragrance) };
      return ok(mapped);
    } catch (error) {
      return fail('FRAGRANCE_PROFILE_FAILED', error);
    }
  },

  async createManualFragrance(payload) {
    try {
      const fragrance = await createOrReuseManualFragranceLocally(payload, db);
      return ok(toFragrance(fragrance));
    } catch (error) {
      return fail('FRAGRANCE_CREATE_FAILED', error);
    }
  },

  async startSketchPreview(payload) {
    const jobId = randomUuid();
    try {
      const sketch = await generateFragranceBottleSketchLocally(payload, jobId, recordAiUsage);
      sketchJobs.set(jobId, { status: 'ready', imagePath: sketch.imagePath });
    } catch (error) {
      console.error('[fragrances] sketch preview generation failed', error);
      sketchJobs.set(jobId, { status: 'failed' });
    }
    return ok({ jobId });
  },

  async getSketchPreview(jobId) {
    const job = sketchJobs.get(jobId);
    if (!job) return ok({ sketchStatus: 'failed', sketchImageUrl: null });
    return ok({
      sketchStatus: job.status,
      sketchImageUrl: job.imagePath ? imageUriFor(job.imagePath) : null,
    });
  },

  async addToCloset(payload) {
    try {
      const fragrance = await findFragranceById(payload.fragranceId, db);
      if (!fragrance) return fail('NOT_FOUND', new Error('Fragrance not found in catalog.'));

      const existingOwnership = await findExistingOwnership(payload.fragranceId, db);
      if (existingOwnership) return fail('ALREADY_OWNED', new Error('This fragrance is already in your closet.'));

      const now = new Date();
      const bottleSketchImagePath = payload.bottleSketchUrl ? pathFromUri(payload.bottleSketchUrl) : null;
      const created = await createUserFragrance(
        {
          id: randomUuid(),
          fragranceId: payload.fragranceId,
          originalImagePath: payload.originalImageUrl ? pathFromUri(payload.originalImageUrl) : null,
          bottleSketchImagePath,
          bottleSketchStatus: bottleSketchImagePath ? 'ready' : 'not_started',
          isSignature: payload.isSignature ?? false,
          currentVolumeMl: payload.currentVolumeMl ?? null,
          userNotes: payload.userNotes ?? null,
          profileOverrides: payload.profileOverrides ?? null,
          createdAt: now,
          updatedAt: now,
        },
        db,
      );
      return ok(toUserFragrance(created));
    } catch (error) {
      return fail('FRAGRANCE_ADD_FAILED', error);
    }
  },

  async listUserFragrances() {
    try {
      const rows = await listUserFragrancesRepo(db);
      return ok({ fragrances: rows.map(toUserFragrance) });
    } catch (error) {
      return fail('FRAGRANCE_LIST_FAILED', error);
    }
  },

  async updateUserFragrance(id, payload) {
    try {
      const existing = await getUserFragrance(id, db);
      if (!existing) return fail('NOT_FOUND', new Error('Fragrance not found in your closet.'));

      await updateUserFragranceRepo(
        id,
        {
          isSignature: payload.isSignature,
          currentVolumeMl: payload.currentVolumeMl,
          userNotes: payload.userNotes,
          profileOverrides: payload.profileOverrides ?? undefined,
        },
        db,
      );
      const updated = await getUserFragrance(id, db);
      if (!updated) return fail('NOT_FOUND', new Error('Fragrance not found in your closet.'));
      return ok(toUserFragrance(updated));
    } catch (error) {
      return fail('FRAGRANCE_UPDATE_FAILED', error);
    }
  },

  async removeUserFragrance(id) {
    try {
      const existing = await getUserFragrance(id, db);
      if (!existing) return fail('NOT_FOUND', new Error('Fragrance not found in your closet.'));
      await deleteUserFragrance(id, db);
      return ok({ deleted: true });
    } catch (error) {
      return fail('FRAGRANCE_REMOVE_FAILED', error);
    }
  },
};

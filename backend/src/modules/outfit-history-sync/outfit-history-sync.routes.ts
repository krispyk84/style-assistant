import { Router } from 'express';

import { sendSuccess } from '../../lib/api-response.js';
import { asyncHandler } from '../../lib/async-handler.js';
import { HttpError } from '../../lib/http-error.js';
import { parseWithSchema } from '../../lib/validation.js';
import { requireAuth } from '../../middleware/auth.js';
import { outfitHistorySyncService } from './outfit-history-sync.service.js';
import {
  createSavedOutfitSchema,
  createWeekPlanItemSchema,
  deleteVersionedQuerySchema,
  updateSavedOutfitVersionedSchema,
  updateWeekPlanItemVersionedSchema,
  upsertSavedOutfitSchema,
  upsertWeekPlanItemSchema,
} from './outfit-history-sync.validation.js';

// Replaces direct-Supabase PostgREST + RPC access to `saved_outfits`/
// `week_plan` (self-hosting migration) — route shapes mirror
// ../closet-outfit-sync/closet-outfit-sync.routes.ts exactly (legacy
// upsert/delete + version-aware CAS + reconciliation-only reads), just
// renamed to this domain's field names and a distinct path prefix so they
// never collide with /outfits.

function requireParam(value: string | string[] | undefined, message: string): string {
  const resolved = Array.isArray(value) ? value[0] : value;
  if (!resolved) throw new HttpError(400, 'INVALID_REQUEST', message);
  return resolved;
}

export const outfitHistorySyncRouter = Router();

// ── Saved outfits — legacy (bare upsert/delete, no CAS) ───────────────────

outfitHistorySyncRouter.get(
  '/saved-outfits-sync',
  requireAuth,
  asyncHandler(async (request, response) => {
    const result = await outfitHistorySyncService.getSavedOutfits(request.userId!);
    return sendSuccess(response, { items: result });
  })
);

outfitHistorySyncRouter.post(
  '/saved-outfits-sync',
  requireAuth,
  asyncHandler(async (request, response) => {
    const payload = parseWithSchema(upsertSavedOutfitSchema, request.body);
    await outfitHistorySyncService.upsertSavedOutfit(request.userId!, payload);
    return sendSuccess(response, { acknowledged: true });
  })
);

outfitHistorySyncRouter.delete(
  '/saved-outfits-sync/:id',
  requireAuth,
  asyncHandler(async (request, response) => {
    const id = requireParam(request.params.id, 'Saved outfit ID is required.');
    await outfitHistorySyncService.deleteSavedOutfit(request.userId!, id);
    return sendSuccess(response, { acknowledged: true });
  })
);

// ── Saved outfits — version-aware (CAS) ────────────────────────────────────

outfitHistorySyncRouter.post(
  '/saved-outfits-sync/version-aware',
  requireAuth,
  asyncHandler(async (request, response) => {
    const payload = parseWithSchema(createSavedOutfitSchema, request.body);
    const result = await outfitHistorySyncService.createSavedOutfitVersioned(request.userId!, payload);
    return sendSuccess(response, result);
  })
);

outfitHistorySyncRouter.patch(
  '/saved-outfits-sync/:id/version-aware',
  requireAuth,
  asyncHandler(async (request, response) => {
    const id = requireParam(request.params.id, 'Saved outfit ID is required.');
    const payload = parseWithSchema(updateSavedOutfitVersionedSchema, request.body);
    const result = await outfitHistorySyncService.updateSavedOutfitVersioned(request.userId!, { id, ...payload });
    return sendSuccess(response, result);
  })
);

outfitHistorySyncRouter.delete(
  '/saved-outfits-sync/:id/version-aware',
  requireAuth,
  asyncHandler(async (request, response) => {
    const id = requireParam(request.params.id, 'Saved outfit ID is required.');
    const { baseVersion } = parseWithSchema(deleteVersionedQuerySchema, request.query);
    const result = await outfitHistorySyncService.deleteSavedOutfitVersioned(request.userId!, id, baseVersion);
    return sendSuccess(response, result);
  })
);

// ── Saved outfits — reconciliation-only read ──────────────────────────────

outfitHistorySyncRouter.get(
  '/saved-outfits-sync/for-reconciliation',
  requireAuth,
  asyncHandler(async (request, response) => {
    const result = await outfitHistorySyncService.getSavedOutfitsForReconciliation(request.userId!);
    return sendSuccess(response, { items: result });
  })
);

// ── Week plan — legacy (bare upsert/delete, no CAS) ────────────────────────

outfitHistorySyncRouter.get(
  '/week-plan-sync',
  requireAuth,
  asyncHandler(async (request, response) => {
    const result = await outfitHistorySyncService.getWeekPlan(request.userId!);
    return sendSuccess(response, { items: result });
  })
);

outfitHistorySyncRouter.post(
  '/week-plan-sync',
  requireAuth,
  asyncHandler(async (request, response) => {
    const payload = parseWithSchema(upsertWeekPlanItemSchema, request.body);
    await outfitHistorySyncService.upsertWeekPlanItem(request.userId!, payload);
    return sendSuccess(response, { acknowledged: true });
  })
);

outfitHistorySyncRouter.delete(
  '/week-plan-sync/:dayKey',
  requireAuth,
  asyncHandler(async (request, response) => {
    const dayKey = requireParam(request.params.dayKey, 'Day key is required.');
    await outfitHistorySyncService.deleteWeekPlanItem(request.userId!, dayKey);
    return sendSuccess(response, { acknowledged: true });
  })
);

// ── Week plan — version-aware (CAS) ────────────────────────────────────────

outfitHistorySyncRouter.post(
  '/week-plan-sync/version-aware',
  requireAuth,
  asyncHandler(async (request, response) => {
    const payload = parseWithSchema(createWeekPlanItemSchema, request.body);
    const result = await outfitHistorySyncService.createWeekPlanItemVersioned(request.userId!, payload);
    return sendSuccess(response, result);
  })
);

outfitHistorySyncRouter.patch(
  '/week-plan-sync/:dayKey/version-aware',
  requireAuth,
  asyncHandler(async (request, response) => {
    const dayKey = requireParam(request.params.dayKey, 'Day key is required.');
    const payload = parseWithSchema(updateWeekPlanItemVersionedSchema, request.body);
    const result = await outfitHistorySyncService.updateWeekPlanItemVersioned(request.userId!, { dayKey, ...payload });
    return sendSuccess(response, result);
  })
);

outfitHistorySyncRouter.delete(
  '/week-plan-sync/:dayKey/version-aware',
  requireAuth,
  asyncHandler(async (request, response) => {
    const dayKey = requireParam(request.params.dayKey, 'Day key is required.');
    const { baseVersion } = parseWithSchema(deleteVersionedQuerySchema, request.query);
    const result = await outfitHistorySyncService.deleteWeekPlanItemVersioned(request.userId!, dayKey, baseVersion);
    return sendSuccess(response, result);
  })
);

// ── Week plan — reconciliation-only read ───────────────────────────────────

outfitHistorySyncRouter.get(
  '/week-plan-sync/for-reconciliation',
  requireAuth,
  asyncHandler(async (request, response) => {
    const result = await outfitHistorySyncService.getWeekPlanForReconciliation(request.userId!);
    return sendSuccess(response, { items: result });
  })
);

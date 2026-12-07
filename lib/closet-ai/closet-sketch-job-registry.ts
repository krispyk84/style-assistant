import type { GetClosetSketchResponse } from '@/types/api';

// ── Shared in-memory sketch-job registry (on-device / local-first) ──────────
//
// The Wardrobe Edit, Part II: "Build from closet" previously AWAITED every
// outfit's sketch inside generateOutfitsLocally before returning at all —
// the real root cause of "wait a very long time before ANY result appears"
// on-device (the primary production path, per services/closet/index.ts's
// resolution order — the backend fallback was already job/poll-based, the
// on-device path was not). Fixed by returning outfits with sketchStatus
// 'pending' immediately and resolving each sketch asynchronously into this
// registry, reusing the EXACT SAME poll-by-jobId interface
// (closetService.getItemSketch) the frontend already calls for pending
// outfits — no frontend polling code needed to change.
//
// Was previously a private `sketchJobs` map inside
// services/closet/local-first-closet-service.ts, used only by
// generateItemSketch/getItemSketch (single garment sketches); extracted here
// so closet-outfit-generation-service.ts's batch outfit generation can
// register/resolve jobs into the exact same store.

const jobs = new Map<string, GetClosetSketchResponse>();

export function registerPendingSketchJob(jobId: string) {
  jobs.set(jobId, { sketchStatus: 'pending', sketchImageUrl: null });
}

export function resolveSketchJob(jobId: string, result: GetClosetSketchResponse) {
  jobs.set(jobId, result);
}

export function getSketchJob(jobId: string): GetClosetSketchResponse | null {
  return jobs.get(jobId) ?? null;
}

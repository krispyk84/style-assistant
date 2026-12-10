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
//
// Corrective Pass Phase 2 (P1 decoupling): this registry is now the SHARED
// sketch-job store for every illustration workflow — closet outfits, tiered
// outfits (Style a piece / multi-look / regenerate / accessory toggle), and
// trip-day sketches — all resolved through the same poll-by-jobId shape.
// The closet path's behaviour is unchanged: register → pending, resolve →
// ready/failed, read via getSketchJob. What the decoupling adds is the
// illustration state vocabulary (SketchJobState) and cancellation, so the
// UI layer can distinguish Queued / Generating / Ready / Failed /
// Cancelled per jobId without any new polling machinery.

/**
 * Illustration state per sketch job — the shared vocabulary for tier,
 * closet, and trip-day sketches (Phase 1 report §3.2).
 * - 'not-started': no job registered yet (illustration must never start
 *   before its recommendation validates — a job only exists once the
 *   recommendation is Ready and a jobId is minted for it).
 * - 'queued': registered, waiting for a concurrency lane.
 * - 'generating': the image call is in flight.
 * - 'ready' / 'failed': terminal, with the result in the registry.
 * - 'cancelled': the user cancelled outstanding work; completed results
 *   are untouched and the recommendation stays Ready.
 */
export type SketchJobState = 'not-started' | 'queued' | 'generating' | 'ready' | 'failed' | 'cancelled';

/** Stable outfit identity a job belongs to: (requestId, tier, variantIndex). */
export type SketchJobMeta = { requestId?: string; tier?: string; variantIndex?: number };

type SketchJobEntry = { result: GetClosetSketchResponse; state: SketchJobState; meta: SketchJobMeta };

const jobs = new Map<string, SketchJobEntry>();

export function registerPendingSketchJob(jobId: string, meta: SketchJobMeta = {}) {
  jobs.set(jobId, { result: { sketchStatus: 'pending', sketchImageUrl: null }, state: 'queued', meta });
}

export function resolveSketchJob(jobId: string, result: GetClosetSketchResponse) {
  const existing = jobs.get(jobId);
  const state: SketchJobState = result.sketchStatus === 'ready' ? 'ready' : result.sketchStatus === 'failed' ? 'failed' : 'queued';
  jobs.set(jobId, { result, state, meta: existing?.meta ?? {} });
}

export function getSketchJob(jobId: string): GetClosetSketchResponse | null {
  return jobs.get(jobId)?.result ?? null;
}

/** Illustration state for a job, or null when no job with that id exists. */
export function getSketchJobState(jobId: string): SketchJobState | null {
  return jobs.get(jobId)?.state ?? null;
}

/** The stable outfit identity a job was registered with, or null when unknown. */
export function getSketchJobMeta(jobId: string): SketchJobMeta | null {
  const entry = jobs.get(jobId);
  return entry ? { ...entry.meta } : null;
}

/** Sets a job's illustration state without touching its stored result. No-op for unknown jobIds. */
export function setSketchJobState(jobId: string, state: SketchJobState): void {
  const entry = jobs.get(jobId);
  if (!entry) return;
  entry.state = state;
}

/**
 * Marks a queued/generating job Cancelled. Returns false when the job is
 * unknown or already terminal (ready/failed/cancelled) — a completed
 * illustration is never un-completed by a cancel. Cancelling only flips
 * the illustration STATE; the stored poll result is left as-is (the
 * shared GetClosetSketchResponse wire shape has no 'cancelled' — the tier
 * poll entry getOutfitSketch maps state → its own response type, which
 * does carry it). The runner that owns the job is responsible for
 * aborting its own in-flight work (see outfits-generation-service's
 * per-job AbortController) and for not applying a late result.
 */
export function cancelSketchJob(jobId: string): boolean {
  const entry = jobs.get(jobId);
  if (!entry) return false;
  if (entry.state === 'ready' || entry.state === 'failed' || entry.state === 'cancelled') return false;
  entry.state = 'cancelled';
  return true;
}

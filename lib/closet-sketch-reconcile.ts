import { db } from '@/lib/db/client';
import { reconcileStaleClosetSketches } from '@/lib/db/repositories/closet-items.repository';

/**
 * Fires the "flip stuck pending closet sketches to retryable failed"
 * startup reconciliation — never blocks the caller and never throws. The
 * in-memory sketch-job registry is gone on restart, so a closetItems row
 * still `pending` would otherwise stay pending forever (review-b §d);
 * flipping it to `failed` makes the UI offer retry instead of a spinner
 * that never resolves. Called from AppSessionProvider's cold-start effect,
 * alongside ensureSeasonalTrends — same fire-and-forget, never-throws
 * pattern, no second startup hook.
 */
export function ensureClosetSketchReconciliation() {
  void (async () => {
    try {
      const flipped = await reconcileStaleClosetSketches(db);
      if (flipped > 0) {
        console.log('[closet-sketch] startup reconciliation: flipped stuck pending sketch(es) to failed', { flipped });
      }
    } catch {
      // Best-effort — the app continues normally on existing sketch data either way.
    }
  })();
}

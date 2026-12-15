// Project Rotation Package 5, Workstream G — lifecycle wiring around
// reconcile-care-batches.ts's reconcileCareBatchesOnLaunch, mirroring
// lib/closet-sketch-reconcile.ts's ensureClosetSketchReconciliation
// fire-and-forget pattern (never blocks the caller, never throws to the
// UI) — but deliberately takes an injectable `database` param, rather
// than importing lib/db/client.ts's singleton directly, so this module
// stays testable against a real SQLite engine (createTestDb()) the way
// every repository/service function in this codebase already is. The
// real call site (contexts/app-session-provider.tsx) passes the real
// db singleton explicitly.
//
// Protects against concurrent/repeated execution with a module-level
// in-flight guard: a cold-start call and a near-simultaneous app-resume
// call share the SAME run rather than each starting their own — this is
// on top of (not instead of) reconcileCareBatchesOnLaunch's own
// idempotency (ROTATION_DATA_MODEL.md §4's "safe to run more than once
// per day"), which only guarantees two SEQUENTIAL runs don't duplicate
// effects, not that two genuinely overlapping runs can't race on the
// same row read-then-write.

import type { AnyVestureDb } from '../../lib/db/repositories/closet-items.repository';
import { getLocalDayKey } from '../../lib/week-days';
import { reconcileCareBatchesOnLaunch } from './reconcile-care-batches';

let inFlight: Promise<void> | null = null;

export type EnsureCareBatchesReconciliationOptions = {
  now?: Date;
  /** Karim's app-settings-storage.ts careServiceAutoAssumeReturn preference — this module stays settings-free, so the caller reads and passes it through (default true, matching reconcileCareBatchesOnLaunch's own default). */
  autoAssumeReturn?: boolean;
};

/**
 * Fire-and-forget, concurrency-guarded trigger. Call sites never await
 * this (cold launch, app resume, a care-screen focus refresh) — it
 * never throws, and a caller that genuinely needs to know when a run
 * finishes (tests, or a screen wanting to refetch after reconciliation)
 * can still await the returned promise.
 */
export function ensureCareBatchesReconciliation(database: AnyVestureDb, opts: EnsureCareBatchesReconciliationOptions = {}): Promise<void> {
  if (inFlight) return inFlight;
  const now = opts.now ?? new Date();
  inFlight = (async () => {
    try {
      await reconcileCareBatchesOnLaunch(getLocalDayKey(now), database, { now, autoAssumeReturn: opts.autoAssumeReturn });
    } catch {
      // Best-effort — the app continues normally on existing care-batch data either way, same convention as ensureClosetSketchReconciliation.
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/** Test-only seam to reset the module-level in-flight guard between test cases. */
export function __resetCareBatchesReconciliationGuardForTests(): void {
  inFlight = null;
}

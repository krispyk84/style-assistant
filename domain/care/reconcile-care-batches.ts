// Project Rotation Package 3 — offline/cold-launch professional-care
// reconciliation (ROTATION_DATA_MODEL.md §4). Intended to be called once
// from the app's existing startup hydration sequence (app/_layout.tsx) —
// not wired in during this pass (no UI/startup-wiring package has landed
// yet); this module and its tests stand alone, ready for that one call
// site once Package 5 exists.
//
// Distinct from care-service.ts's `getBatch`/`reconcilePastDueBatches`:
// those only ever roll a batch up from REAL, already-happened task
// completions (always `returnConfirmed: true`). This routine is the
// optimistic one — "the app was closed for a while, there's no reliable
// signal either way, so (per approved decision #8, enabled by default)
// assume a past-due batch's remaining garments really did come back" —
// and it does so by actually completing those tasks through the real
// care-service entry point, THEN writing the batch's final 'returned'
// state itself, directly, with `returnConfirmed: false` and an
// "assumed" note (ROTATION's "distinguish assumed return from confirmed
// return") — never relying on `getBatch`'s own lazy rollup for this,
// since that always marks a completion confirmed.
//
// Idempotent by construction, not by a separate dedup check: it only
// ever touches batches still in a pending-rollup status
// (care-service.ts's BATCHES_PENDING_ROLLUP), and completing every batch
// it touches moves it OUT of that set — a second run on the same (or any
// later) date finds nothing left to act on.

import type { AnyVestureDb } from '../../lib/db/repositories/closet-items.repository';
import {
  createCareTask,
  getCareTasksByBatch,
  type CareTaskRow,
} from '../../lib/db/repositories/care-tasks.repository';
import {
  createProfessionalCareBatch as repoCreateBatch,
  getProfessionalCareBatchById,
  updateProfessionalCareBatch,
  type ProfessionalCareBatchRow,
} from '../../lib/db/repositories/professional-care-batches.repository';
import { getLocalDayKey } from '../../lib/week-days';
import * as careService from '../../lib/garment-care/care-service';

export type ReconcileOnLaunchOptions = {
  /** Default true per approved decision #8 ("enabled by default"). A future caller threads app-settings-storage's careServiceAutoAssumeReturn preference through here once Package 5 exists — this module itself has no AsyncStorage dependency. */
  autoAssumeReturn?: boolean;
  now?: Date;
};

/**
 * Scans every batch past its expected return date and not yet fully
 * returned, and (when `autoAssumeReturn` is enabled, the default)
 * completes its remaining active care tasks and marks the batch
 * ASSUMED-returned.
 */
export async function reconcileCareBatchesOnLaunch(asOfDateKey: string, database: AnyVestureDb, options: ReconcileOnLaunchOptions = {}): Promise<void> {
  const autoAssumeReturn = options.autoAssumeReturn ?? true;
  if (!autoAssumeReturn) return;

  const now = options.now ?? new Date();
  const staleBatches = await careService.getBatchesNeedingLaunchReconciliation(asOfDateKey, database);
  for (const batch of staleBatches) {
    const tasks = (await getCareTasksByBatch(batch.id, database)).filter((t) => t.status !== 'cancelled');
    if (tasks.length === 0) continue; // nothing was ever actually sent out in this batch — nothing to assume-return.
    const active = tasks.filter((t) => t.status === 'queued' || t.status === 'in-progress');
    for (const task of active) {
      await careService.completeCareTask(task.id, database, { now });
    }
    await updateProfessionalCareBatch(
      batch.id,
      { status: 'returned', actualReturnDate: getLocalDayKey(now), returnConfirmed: false, returnNote: 'Auto-assumed returned.' },
      database,
    );
  }
}

export async function getBatchStatus(batchId: string, database: AnyVestureDb): Promise<ProfessionalCareBatchRow> {
  const batch = await getProfessionalCareBatchById(batchId, database);
  if (!batch) throw new Error(`getBatchStatus: batch ${batchId} not found.`);
  return batch;
}

export type SeedBatchForTestInput = {
  pickupDate: string;
  expectedReturnDate: string;
  itemIds: string[];
  status?: string;
  actualReturnDate?: string | null;
};

/**
 * Test-only scaffolding — constructs a batch (and one queued/done
 * professional-dry-clean task per item) directly via the repositories,
 * bypassing care-service's own creation defaults, so a test can seed an
 * exact starting status/date combination the real creation flow would
 * never produce on its own (e.g. a batch seeded as already 'returned').
 * Never used by any real (non-test) call site.
 */
export async function seedBatchForTest(input: SeedBatchForTestInput, database: AnyVestureDb): Promise<ProfessionalCareBatchRow> {
  const status = input.status ?? 'picked-up';
  const batch = await repoCreateBatch(
    {
      pickupDate: input.pickupDate,
      expectedReturnDate: input.expectedReturnDate,
      expectedReturnTime: '18:00',
      status,
      actualReturnDate: input.actualReturnDate ?? null,
      returnNote: null,
      returnConfirmed: status === 'returned',
    },
    database,
  );
  const now = new Date();
  for (const itemId of input.itemIds) {
    const taskPatch: Partial<CareTaskRow> = status === 'returned' ? { completedAt: now } : {};
    await createCareTask(
      {
        closetItemId: itemId,
        taskType: 'professional-dry-clean',
        status: status === 'returned' ? 'done' : 'queued',
        resetsWearCounter: true,
        professionalCareBatchId: batch.id,
        queuedAt: now,
        ...taskPatch,
      },
      database,
    );
  }
  return batch;
}

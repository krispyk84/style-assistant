// Garment care service (Project Rotation Package 3) — deterministic
// domain logic over Package 1's care-task/professional-care-batch
// repositories, connected to Package 2's wear service through the seam
// it already left: recomputeGarmentProjection (exported from
// wear-service.ts specifically for this file to call after a care-task
// completion changes a garment's lastCleanedAt).
//
// Batch status is ALWAYS a rollup computed here from its care_tasks'
// real states (ROTATION_DATA_MODEL.md §2) — never hand-set by a caller,
// and never as a side effect of completing a single task (see
// completeCareTask's own module comment for the real, caught bug that
// came from trying it that way). Two rollup paths exist on purpose:
// `getBatch` lazily promotes a batch to 'returned' the moment every one
// of its CURRENT tasks is done, and never anything else; the explicit,
// date-aware `reconcilePastDueBatches` is the only place
// 'partially-returned' or 'delayed' can be produced.
//
// Assumed vs. confirmed return (approved decision #8): `getBatch`'s and
// `reconcilePastDueBatches`'s own rollups only ever run against REAL
// task completions, so they always write `returnConfirmed: true`. The
// cold-launch reconciliation routine (domain/care/reconcile-care-
// batches.ts) is the one path that completes tasks nothing actually
// confirmed — it writes the batch's final 'returned' state itself,
// directly, with `returnConfirmed: false` and an "assumed" note, rather
// than going through either rollup above. `correctAssumedReturn` is the
// one place an assumed return can later be corrected either direction.

import type { AnyVestureDb } from '../db/repositories/closet-items.repository';
import { getClosetItemById, updateClosetItem, type ClosetItemRow } from '../db/repositories/closet-items.repository';
import {
  createCareTask,
  getCareTaskById,
  getCareTasksByClosetItem,
  getCareTasksByBatch,
  completeCareTask as repoCompleteCareTask,
  cancelCareTask as repoCancelCareTask,
  postponeCareTask as repoPostponeCareTask,
  reopenCareTask as repoReopenCareTask,
  type CareTaskRow,
} from '../db/repositories/care-tasks.repository';
import {
  createProfessionalCareBatch as repoCreateBatch,
  getProfessionalCareBatchById,
  getProfessionalCareBatchesByStatuses,
  updateProfessionalCareBatch,
  type ProfessionalCareBatchRow,
} from '../db/repositories/professional-care-batches.repository';
import { logWearEvent, recomputeGarmentProjection } from '../wear-tracking/wear-service';
import { getLocalDayKey, computeExpectedReturnDate } from '../week-days';
import {
  resolveGarmentGroupForCategory,
  getCareProfile,
  resolveResetsWearCounter,
  resolveEffectiveCareMethod,
  type CareMethod,
} from '@/domain/closet/garment-care-defaults';

const DEFAULT_RETURN_OFFSET_DAYS = 4; // Monday pickup -> Friday return, Karim's stated preference; always overridable, never the only path.
const BATCHES_PENDING_ROLLUP = ['scheduled', 'picked-up', 'partially-returned', 'delayed'];

function effectiveWearsBeforeClean(item: Pick<ClosetItemRow, 'category' | 'wearsBeforeCleanOverride'>): number | null {
  if (item.wearsBeforeCleanOverride != null) return item.wearsBeforeCleanOverride;
  return getCareProfile(resolveGarmentGroupForCategory(item.category)).defaultWearsBeforeClean;
}

/**
 * Connects the care service to wear-event creation (the Package 2 seam):
 * an ad-hoc single-garment wear, going through the REAL wear-service
 * entry point rather than writing to wearsSinceClean directly — so this
 * is never a second, competing counter-increment mechanism.
 */
export async function recordWear(closetItemId: string, database: AnyVestureDb, now: Date = new Date()): Promise<void> {
  await logWearEvent(
    { sourceType: 'ad-hoc', wornDate: getLocalDayKey(now), outfitLabel: 'Quick wear', items: [{ closetItemId, wasPlanned: false }] },
    database,
    now,
  );
}

export async function getWearsSinceClean(closetItemId: string, database: AnyVestureDb): Promise<number> {
  const item = await getClosetItemById(closetItemId, database);
  return item?.wearsSinceClean ?? 0;
}

/**
 * True once wearsSinceClean has reached the garment's effective
 * threshold (override, else category default) — never true for a
 * garment with no threshold (accessories, unmapped categories), and
 * never true when the garment's own `careMethodOverride` is explicitly
 * `'none'` regardless of the category default or wear count (an
 * individual-garment override, per Package 3's "individual garment
 * overrides" requirement — e.g. a delicate piece Karim has decided never
 * gets automatic care tracking).
 */
export async function needsCare(closetItemId: string, database: AnyVestureDb): Promise<boolean> {
  const item = await getClosetItemById(closetItemId, database);
  if (!item) return false;
  const profile = getCareProfile(resolveGarmentGroupForCategory(item.category));
  if (resolveEffectiveCareMethod(profile, item.careMethodOverride as CareMethod | null) === 'none') return false;
  const threshold = effectiveWearsBeforeClean(item);
  if (threshold == null) return false;
  return item.wearsSinceClean >= threshold;
}

export async function setCareOverride(
  closetItemId: string,
  patch: { careMethodOverride?: CareMethod | null; wearsBeforeCleanOverride?: number | null },
  database: AnyVestureDb,
): Promise<void> {
  await updateClosetItem(closetItemId, patch, database);
}

/** Explicit, reversible manual availability override (Package 4 authorization) — pass null to reverse it. */
export async function setManualAvailabilityOverride(closetItemId: string, value: 'unavailable' | null, database: AnyVestureDb): Promise<void> {
  await updateClosetItem(closetItemId, { manualAvailabilityOverride: value }, database);
}

export type QueueCareTaskOptions = { batchId?: string; now?: Date };

/**
 * Manual addition to the care queue works for ANY garment regardless of
 * category (an explicit action is never blocked) — only the AUTOMATIC
 * reconciliation path (none implemented in this pass; Package 5/6's own
 * job to call this) would need to consult `isAccessoryGarmentGroup`
 * before calling this on a garment's behalf. Duplicate-active-task
 * prevention: an existing queued/in-progress task of the SAME taskType
 * for this garment is returned unchanged rather than creating a second.
 */
export async function queueCareTask(closetItemId: string, taskType: CareMethod, database: AnyVestureDb, opts: QueueCareTaskOptions = {}): Promise<CareTaskRow> {
  const existingActive = (await getCareTasksByClosetItem(closetItemId, database)).find(
    (t) => t.taskType === taskType && (t.status === 'queued' || t.status === 'in-progress'),
  );
  if (existingActive) return existingActive;

  const item = await getClosetItemById(closetItemId, database);
  const profile = getCareProfile(resolveGarmentGroupForCategory(item?.category));
  const resetsWearCounter = resolveResetsWearCounter(profile, taskType);
  const now = opts.now ?? new Date();
  const created = await createCareTask(
    { closetItemId, taskType, status: 'queued', resetsWearCounter, professionalCareBatchId: opts.batchId ?? null, queuedAt: now },
    database,
  );

  if (opts.batchId) {
    // Garments only become "sent out" when explicitly included in a handoff batch (Package 3 authorization) — never implicitly from a home task.
    const batch = await getProfessionalCareBatchById(opts.batchId, database);
    await updateClosetItem(closetItemId, { availabilityStatus: 'at-cleaner', expectedAvailableAt: batch?.expectedReturnDate ?? null }, database);
  }
  return created;
}

export type CompleteCareTaskOptions = {
  /** "YYYY-MM-DD" — backdates the completion (e.g. an early return) instead of using the real current time. */
  completedOn?: string;
  now?: Date;
};

/**
 * Idempotent (Package 1's completed-timestamp guard). When the completed
 * task's `resetsWearCounter` is true, writes `lastCleanedAt` and
 * recomputes the garment's wear projection through the real wear-service
 * seam (never a second counter-reset mechanism). When the task belongs to
 * a professional-care batch, clears that ONE garment's sent-out status
 * immediately — its own return is real, independent of whether sibling
 * garments in the same batch are still out.
 *
 * Deliberately never touches the BATCH's own status/rollup — see
 * `getBatch`'s and `reconcilePastDueBatches`'s module comments for why.
 * An earlier version of this function auto-promoted the batch to
 * 'returned' the instant every CURRENTLY-EXISTING task in it was done —
 * a real, caught bug: a batch's tasks can legitimately be queued across
 * more than one `queueCareTask` call (e.g. two garments dropped off
 * together but logged a moment apart), so "every task that exists right
 * now is done" is not the same claim as "every garment in this batch has
 * come back," and the two-garment acceptance fixture (Workstream D
 * scenario 11b) caught the difference directly: completing the first
 * garment's task before the second was even queued was prematurely
 * closing out the whole batch.
 */
export async function completeCareTask(taskId: string, database: AnyVestureDb, opts: CompleteCareTaskOptions = {}): Promise<CareTaskRow | null> {
  const existing = await getCareTaskById(taskId, database);
  if (!existing) return null;
  const completedAt = opts.completedOn ? parseCompletionDate(opts.completedOn) : (opts.now ?? new Date());
  const updated = await repoCompleteCareTask(taskId, completedAt, database);
  if (!updated) return updated;

  if (updated.resetsWearCounter) {
    await updateClosetItem(updated.closetItemId, { lastCleanedAt: completedAt }, database);
    await recomputeGarmentProjection(updated.closetItemId, database);
  }
  if (updated.professionalCareBatchId) {
    await updateClosetItem(updated.closetItemId, { availabilityStatus: null, expectedAvailableAt: null }, database);
  }
  return updated;
}

function parseCompletionDate(dayKey: string): Date {
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
}

export async function cancelCareTask(taskId: string, database: AnyVestureDb, now: Date = new Date()): Promise<CareTaskRow | null> {
  return repoCancelCareTask(taskId, now, database);
}

/** "I'm not ready to decide" — reverts an in-progress task back to queued without cancelling it; a no-op on anything not currently in progress. */
export async function postponeCareTask(taskId: string, database: AnyVestureDb): Promise<CareTaskRow | null> {
  return repoPostponeCareTask(taskId, database);
}

/**
 * Manual override: mark a garment wearable without completing an
 * OPTIONAL care step (Package 3 authorization — e.g. skip pressing after
 * laundering). Cancels the queued/in-progress optional task rather than
 * completing it, so it never silently counts as done. Refuses to skip a
 * MANDATORY step — correct the garment's needsCare state via a real
 * completion (or a category/override change) instead.
 */
export async function skipOptionalCareStep(taskId: string, database: AnyVestureDb, now: Date = new Date()): Promise<CareTaskRow | null> {
  const task = await getCareTaskById(taskId, database);
  if (!task) return null;
  const item = await getClosetItemById(task.closetItemId, database);
  const profile = getCareProfile(resolveGarmentGroupForCategory(item?.category));
  const step = profile.steps.find((s) => s.taskType === task.taskType);
  if (step?.mandatory) {
    throw new Error(`skipOptionalCareStep: "${task.taskType}" is a mandatory care step for this garment and cannot be skipped.`);
  }
  return cancelCareTask(taskId, database, now);
}

/** Chronological (queued-at) order — "home-laundry then professional-press," not insertion order. */
export async function getCareTaskHistory(closetItemId: string, database: AnyVestureDb): Promise<CareTaskRow[]> {
  const tasks = await getCareTasksByClosetItem(closetItemId, database);
  return [...tasks].sort((a, b) => a.queuedAt.getTime() - b.queuedAt.getTime());
}

export type CreateProfessionalCareBatchInput = {
  pickupDate: string;
  /** Defaults to pickupDate + DEFAULT_RETURN_OFFSET_DAYS when omitted — never hardcoded as the ONLY path; a real caller threads app-settings-storage's configured careServiceReturnOffsetDays through here once Package 5 exists. */
  returnOffsetDays?: number;
  expectedReturnDate?: string;
  expectedReturnTime?: string;
};

/** A garment becomes "sent out" only once its care task is queued with this batch's id (see queueCareTask) — creating a batch on its own has no effect on any garment. Starts 'picked-up': this call itself represents the moment of handoff, never a future-dated plan (there is no separate "pick up" transition modeled in this pass). */
export async function createProfessionalCareBatch(input: CreateProfessionalCareBatchInput, database: AnyVestureDb): Promise<ProfessionalCareBatchRow> {
  const expectedReturnDate = input.expectedReturnDate ?? computeExpectedReturnDate(input.pickupDate, input.returnOffsetDays ?? DEFAULT_RETURN_OFFSET_DAYS);
  return repoCreateBatch(
    {
      pickupDate: input.pickupDate,
      expectedReturnDate,
      expectedReturnTime: input.expectedReturnTime ?? '18:00',
      status: 'picked-up',
      actualReturnDate: null,
      returnNote: null,
      returnConfirmed: false,
    },
    database,
  );
}

/**
 * Reads a batch, lazily promoting it to 'returned' the moment EVERY one
 * of its current (non-cancelled) tasks is done — this is the ONLY place
 * that promotion happens (never as a side effect of completing a single
 * task; see completeCareTask's module comment for why). Never downgrades
 * or touches an already-'returned' batch, so it can't clobber a
 * cold-launch-assumed return's `returnConfirmed: false`/note. Never
 * produces 'partially-returned' or 'delayed' itself — those are strictly
 * `reconcilePastDueBatches`'s job, since they need an "as of" date this
 * function doesn't take.
 */
export async function getBatch(batchId: string, database: AnyVestureDb): Promise<ProfessionalCareBatchRow | null> {
  const batch = await getProfessionalCareBatchById(batchId, database);
  if (!batch || batch.status === 'returned') return batch;
  const tasks = (await getCareTasksByBatch(batchId, database)).filter((t) => t.status !== 'cancelled');
  if (tasks.length === 0 || !tasks.every((t) => t.status === 'done')) return batch;
  const latestCompletedAt = tasks.reduce<Date | null>((max, t) => (t.completedAt && (!max || t.completedAt > max) ? t.completedAt : max), null);
  const updated = await updateProfessionalCareBatch(
    batchId,
    { status: 'returned', actualReturnDate: getLocalDayKey(latestCompletedAt ?? new Date()), returnNote: 'All items returned.', returnConfirmed: true },
    database,
  );
  return updated ?? batch;
}

/** Every batch not yet fully 'returned' — the reconciliation routines' shared read path. */
export async function getBatchesNeedingRollup(database: AnyVestureDb): Promise<ProfessionalCareBatchRow[]> {
  return getProfessionalCareBatchesByStatuses(BATCHES_PENDING_ROLLUP, database);
}

/** Project Rotation domain/care's cold-launch routine's own read path: batches past their expected return date and not yet fully returned. */
export async function getBatchesNeedingLaunchReconciliation(asOfDateKey: string, database: AnyVestureDb): Promise<ProfessionalCareBatchRow[]> {
  const pending = await getBatchesNeedingRollup(database);
  return pending.filter((b) => b.expectedReturnDate < asOfDateKey);
}

/**
 * A conservative, explicit, date-aware rollup pass over current task
 * states — never auto-completes a task itself (that is the cold-launch
 * routine's own, separate job). The only function that can produce
 * 'partially-returned' or 'delayed', since both need an "as of" date.
 */
export async function reconcilePastDueBatches(asOfDateKey: string, database: AnyVestureDb): Promise<void> {
  const batches = await getBatchesNeedingRollup(database);
  for (const batch of batches) {
    const tasks = (await getCareTasksByBatch(batch.id, database)).filter((t) => t.status !== 'cancelled');
    if (tasks.length === 0) continue;
    const doneCount = tasks.filter((t) => t.status === 'done').length;
    const pastDue = asOfDateKey > batch.expectedReturnDate;

    let nextStatus = batch.status;
    let returnNote = batch.returnNote;
    if (doneCount === tasks.length) {
      nextStatus = 'returned';
      returnNote = 'All items returned.';
    } else if (doneCount > 0) {
      nextStatus = 'partially-returned';
      returnNote = `${doneCount} of ${tasks.length} items returned.`;
    } else if (pastDue) {
      nextStatus = 'delayed';
      returnNote = 'Return is delayed past the expected date.';
    }
    if (nextStatus !== batch.status) {
      await updateProfessionalCareBatch(
        batch.id,
        { status: nextStatus, returnNote, returnConfirmed: nextStatus === 'returned' },
        database,
      );
    }
  }
}

export type AssumedReturnCorrection = { confirmedReturnDate: string } | { stillOutstanding: true };

/**
 * Corrects an ASSUMED return after the fact (ROTATION's "if an assumed
 * return is subsequently corrected, reconcile availability, care
 * completion, and wears-since-care projections correctly" requirement).
 * `{ confirmedReturnDate }`: the assumption was right, just never
 * verified — upgrades the batch's confidence flag only, no task/garment
 * state changes needed (they're already correct). `{ stillOutstanding:
 * true }`: the assumption was WRONG — reopens every auto-completed task
 * in the batch (back to queued), reverses their wear-counter-reset
 * effect via a live recompute, and restores each garment's sent-out
 * availability state.
 */
export async function correctAssumedReturn(batchId: string, correction: AssumedReturnCorrection, database: AnyVestureDb): Promise<ProfessionalCareBatchRow | null> {
  const batch = await getProfessionalCareBatchById(batchId, database);
  if (!batch) return null;

  if ('stillOutstanding' in correction) {
    const tasks = await getCareTasksByBatch(batchId, database);
    for (const task of tasks) {
      if (task.status !== 'done') continue;
      await repoReopenCareTask(task.id, database);
      if (task.resetsWearCounter) {
        await updateClosetItem(task.closetItemId, { lastCleanedAt: null }, database);
        await recomputeGarmentProjection(task.closetItemId, database);
      }
      await updateClosetItem(task.closetItemId, { availabilityStatus: 'at-cleaner', expectedAvailableAt: batch.expectedReturnDate }, database);
    }
    return updateProfessionalCareBatch(
      batchId,
      { status: 'delayed', actualReturnDate: null, returnConfirmed: false, returnNote: 'Assumed return corrected — still outstanding.' },
      database,
    );
  }

  return updateProfessionalCareBatch(
    batchId,
    { status: 'returned', actualReturnDate: correction.confirmedReturnDate, returnConfirmed: true, returnNote: 'Return confirmed.' },
    database,
  );
}

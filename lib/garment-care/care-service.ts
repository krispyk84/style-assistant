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
import type { ClosetItem } from '@/types/closet';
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
import {
  recordCareBatchMembershipEvent,
  getCareBatchMembershipEvents,
  type CareBatchMembershipEventRow,
} from '../db/repositories/care-batch-membership-events.repository';
import { logWearEvent, recomputeGarmentProjection } from '../wear-tracking/wear-service';
import { getLocalDayKey, computeExpectedReturnDate } from '../week-days';
import {
  resolveGarmentGroupForCategory,
  getCareProfile,
  getEffectiveCareProfile,
  isCareStepMandatory,
  isAccessoryGarmentGroup,
  resolveResetsWearCounter,
  resolveEffectiveCareMethod,
  type CareMethod,
  type CarePreferenceOverrides,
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

/**
 * Project Swiss ER07 (Round 3): the Care Dashboard's own "Needs attention"
 * count (`app/useCareDashboard.ts`), reused here so Closet's own "⋯
 * Closet tools" menu can show the same real number instead of always
 * defaulting to 0 — one shared count, not two competing computations.
 * Deliberately simpler than the Dashboard's own full row-building loop
 * (which also excludes items already in an active task): this is a
 * lightweight badge count, not the row list itself, so it accepts the
 * small, documented approximation of not excluding those. Accessories are
 * excluded, same rule as the Dashboard (Package 3's isAccessoryGarmentGroup).
 */
export async function countItemsNeedingAttention(
  items: Pick<ClosetItem, 'id' | 'category'>[],
  database: AnyVestureDb,
): Promise<number> {
  let count = 0;
  for (const item of items) {
    if (isAccessoryGarmentGroup(resolveGarmentGroupForCategory(item.category))) continue;
    if (await needsCare(item.id, database)) count += 1;
  }
  return count;
}

/**
 * Daily Cycle package — "Connect confirmation to garment care." Called
 * right after a wear is logged/confirmed, for exactly the garments that
 * were just worn (never a full-closet rescan). Reuses the IDENTICAL
 * effective-method/threshold resolution the Dashboard's own "Needs
 * attention" rows and countItemsNeedingAttention already use — never a
 * second rule. Accessories (isAccessoryGarmentGroup) and a garment's own
 * careMethodOverride: 'none' are excluded from this AUTOMATIC path, exactly
 * as they already are everywhere else in this service; a manual
 * queueCareTask call is never affected. Queues only the profile's PRIMARY
 * step (profile.steps[0]) — preserving the existing multi-step model
 * (e.g. a dress shirt's subsequent optional professional-press step is
 * still only ever queued through the existing manual/Dashboard flow, same
 * as before this function existed) rather than inventing new auto-chaining.
 * queueCareTask is itself idempotent (an already-active task of the same
 * type is returned unchanged, never duplicated), so this is safe to call
 * every time a day is (re)confirmed. Returns the subset of the given
 * garments that need care RIGHT NOW (whether a task was freshly queued or
 * already existed) — the caller's own "N pieces need care" success copy.
 */
export async function evaluateCareAfterWear(
  closetItemIds: string[],
  database: AnyVestureDb,
  preferences: CarePreferenceOverrides = {},
): Promise<string[]> {
  const needingCare: string[] = [];
  for (const closetItemId of new Set(closetItemIds)) {
    const item = await getClosetItemById(closetItemId, database);
    if (!item) continue;
    const group = resolveGarmentGroupForCategory(item.category);
    if (isAccessoryGarmentGroup(group)) continue;
    const profile = getEffectiveCareProfile(group, preferences);
    const method = resolveEffectiveCareMethod(profile, item.careMethodOverride as CareMethod | null);
    if (method === 'none') continue;
    if (!(await needsCare(closetItemId, database))) continue;
    await queueCareTask(closetItemId, method, database);
    needingCare.push(closetItemId);
  }
  return needingCare;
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

type QueueCareTaskCoreOptions = QueueCareTaskOptions & {
  /**
   * Package 5 Decision 1 hook: whether a successful queue against
   * `batchId` should mark the garment sent-out. Omitted (the default)
   * resolves from the batch's own status — `undefined`/non-'draft' marks
   * sent-out (preserves every pre-Decision-1 caller's behavior exactly,
   * since `createProfessionalCareBatch` still produces an immediately-
   * handed-off batch); `'draft'` does not, which is the whole point of
   * the draft/preparation state (ROTATION_PACKAGE_5_REPORT.md §4) — being
   * queued into a draft batch is purely a to-do list entry, never an
   * availability change. `addGarmentToDraftBatch`/`correctBatchMembership`
   * pass an explicit `forceSentOut` instead of relying on this inference.
   */
  forceSentOut?: boolean;
};

async function queueCareTaskCore(closetItemId: string, taskType: CareMethod, database: AnyVestureDb, opts: QueueCareTaskCoreOptions = {}): Promise<CareTaskRow> {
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
    const batch = await getProfessionalCareBatchById(opts.batchId, database);
    const shouldMarkSentOut = opts.forceSentOut ?? batch?.status !== 'draft';
    if (shouldMarkSentOut) {
      // Garments only become "sent out" when explicitly included in a HANDED-OFF batch (Package 3 authorization, refined by Package 5 Decision 1) — never implicitly from a home task, and never merely from being added to a batch still in 'draft'.
      await updateClosetItem(closetItemId, { availabilityStatus: 'at-cleaner', expectedAvailableAt: batch?.expectedReturnDate ?? null }, database);
    }
  }
  return created;
}

/**
 * Manual addition to the care queue works for ANY garment regardless of
 * category (an explicit action is never blocked) — only the AUTOMATIC
 * reconciliation path (none implemented in this pass) would need to
 * consult `isAccessoryGarmentGroup` before calling this on a garment's
 * behalf. Duplicate-active-task prevention: an existing queued/in-progress
 * task of the SAME taskType for this garment is returned unchanged rather
 * than creating a second. Passing a `batchId` whose batch is already
 * handed off (not 'draft') marks the garment sent-out immediately, exactly
 * as before Decision 1 — this function's own external behavior is
 * unchanged; only the new draft-aware functions below behave differently.
 */
export async function queueCareTask(closetItemId: string, taskType: CareMethod, database: AnyVestureDb, opts: QueueCareTaskOptions = {}): Promise<CareTaskRow> {
  return queueCareTaskCore(closetItemId, taskType, database, opts);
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

/**
 * "Correct an erroneous completion" (Package 5, Workstream B) for a
 * single, standalone care task — the individual-task sibling of
 * `correctAssumedReturn`'s batch-wide reopen branch. A no-op (returns the
 * row unchanged) on anything not currently 'done', mirroring this
 * service's existing idempotency conventions rather than erroring on a
 * double-tap. Reverses the wear-counter-reset effect via a live
 * recompute when the completion had one, and clears a batch-linked
 * garment's "returned" availability back to sent-out.
 */
export async function correctCareTaskCompletion(taskId: string, database: AnyVestureDb): Promise<CareTaskRow | null> {
  const existing = await getCareTaskById(taskId, database);
  if (!existing || existing.status !== 'done') return existing;
  const reopened = await repoReopenCareTask(taskId, database);
  if (!reopened) return reopened;

  if (reopened.resetsWearCounter) {
    await updateClosetItem(reopened.closetItemId, { lastCleanedAt: null }, database);
    await recomputeGarmentProjection(reopened.closetItemId, database);
  }
  if (reopened.professionalCareBatchId) {
    const batch = await getProfessionalCareBatchById(reopened.professionalCareBatchId, database);
    await updateClosetItem(reopened.closetItemId, { availabilityStatus: 'at-cleaner', expectedAvailableAt: batch?.expectedReturnDate ?? null }, database);
  }
  return reopened;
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
export async function skipOptionalCareStep(
  taskId: string,
  database: AnyVestureDb,
  now: Date = new Date(),
  preferences: CarePreferenceOverrides = {},
): Promise<CareTaskRow | null> {
  const task = await getCareTaskById(taskId, database);
  if (!task) return null;
  const item = await getClosetItemById(task.closetItemId, database);
  const group = resolveGarmentGroupForCategory(item?.category);
  // Individual override > category preference > generic default: a garment with careMethodOverride: 'none' never reaches this function via automatic task creation in the first place, but a manually-queued task is still checked against the EFFECTIVE profile (the dress-shirt-mandatory-pressing preference included), never the raw generic default.
  const profile = getEffectiveCareProfile(group, preferences);
  if (isCareStepMandatory(profile, task.taskType as CareMethod)) {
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
  now?: Date;
};

/**
 * A garment becomes "sent out" only once its care task is queued with
 * this batch's id (see queueCareTask) — creating a batch on its own has
 * no effect on any garment. Starts 'picked-up': this call itself
 * represents the moment of handoff, never a future-dated plan.
 *
 * Kept for back-compat (every pre-Decision-1 caller and test fixture
 * uses this immediate-handoff entry point) and for a genuine one-step ad
 * hoc handoff where there is nothing to prepare. **New UI call sites
 * should prefer `createDraftBatch` + `confirmBatchHandoff` below** — the
 * two-phase lifecycle Decision 1 introduces specifically so a batch being
 * assembled never marks its candidate garments unavailable before the
 * real handoff happens (see `createDraftBatch`'s own comment for the
 * disclosed ambiguity this resolves).
 */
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
      handedOffAt: input.now ?? new Date(),
    },
    database,
  );
}

export type CreateDraftBatchInput = { pickupDate: string; returnOffsetDays?: number; now?: Date };

/**
 * Package 5 Decision 1 — resolves the ambiguity Package 3/4 disclosed:
 * `getBatch`'s read-time rollup couldn't distinguish "genuinely the only
 * garment in this batch" from "more garments are coming," because nothing
 * tracked intended membership. A batch now starts here, in 'draft':
 * garments can be freely added via `addGarmentToDraftBatch` and removed
 * via `removeGarmentFromDraftBatch` with NO effect on their availability
 * (draft membership is purely a to-do list), and a draft batch can never
 * reach 'returned'/'partially-returned'/'delayed' (`getBatch` and
 * `reconcilePastDueBatches` both skip it explicitly). `expectedReturnDate`
 * is only ever a provisional placeholder while draft — never displayed to
 * the user in this status (Package 5 UI obligation) — and is recomputed
 * for real at `confirmBatchHandoff`, which is the only transition out of
 * 'draft'.
 */
export async function createDraftBatch(input: CreateDraftBatchInput, database: AnyVestureDb): Promise<ProfessionalCareBatchRow> {
  const provisionalExpectedReturn = computeExpectedReturnDate(input.pickupDate, input.returnOffsetDays ?? DEFAULT_RETURN_OFFSET_DAYS);
  return repoCreateBatch(
    {
      pickupDate: input.pickupDate,
      expectedReturnDate: provisionalExpectedReturn,
      expectedReturnTime: null,
      status: 'draft',
      actualReturnDate: null,
      returnNote: null,
      returnConfirmed: false,
      handedOffAt: null,
    },
    database,
  );
}

async function assertBatchIsDraft(batchId: string, database: AnyVestureDb, callerName: string): Promise<ProfessionalCareBatchRow> {
  const batch = await getProfessionalCareBatchById(batchId, database);
  if (!batch) throw new Error(`${callerName}: batch ${batchId} not found.`);
  if (batch.status !== 'draft') {
    throw new Error(`${callerName}: batch ${batchId} is not in draft status (status: "${batch.status}") — use correctBatchMembership for a post-handoff change.`);
  }
  return batch;
}

/**
 * Adds one garment's care task to a batch still being prepared. Throws if
 * the batch has already been handed off (use `correctBatchMembership`
 * instead) — a draft batch's whole point is that membership is still
 * changing freely. Logged to the audit trail (`isCorrection: false`) so a
 * batch's full history is reconstructable even before handoff.
 */
export async function addGarmentToDraftBatch(batchId: string, closetItemId: string, taskType: CareMethod, database: AnyVestureDb, opts: { now?: Date } = {}): Promise<CareTaskRow> {
  await assertBatchIsDraft(batchId, database, 'addGarmentToDraftBatch');
  const task = await queueCareTaskCore(closetItemId, taskType, database, { batchId, now: opts.now, forceSentOut: false });
  await recordCareBatchMembershipEvent(
    { professionalCareBatchId: batchId, closetItemId, careTaskId: task.id, action: 'added', isCorrection: false, note: null, occurredAt: opts.now ?? new Date() },
    database,
  );
  return task;
}

/**
 * Removes a garment's care task from a batch still being prepared.
 * Cancels the task outright (it was never really "queued" meaningfully
 * outside the draft) rather than hard-deleting, consistent with this
 * service's existing cancellation convention. A no-op if the task isn't
 * actually a member of this batch.
 */
export async function removeGarmentFromDraftBatch(batchId: string, taskId: string, database: AnyVestureDb, opts: { now?: Date } = {}): Promise<void> {
  await assertBatchIsDraft(batchId, database, 'removeGarmentFromDraftBatch');
  const task = await getCareTaskById(taskId, database);
  if (!task || task.professionalCareBatchId !== batchId) return;
  const now = opts.now ?? new Date();
  await repoCancelCareTask(taskId, now, database);
  await recordCareBatchMembershipEvent(
    { professionalCareBatchId: batchId, closetItemId: task.closetItemId, careTaskId: taskId, action: 'removed', isCorrection: false, note: null, occurredAt: now },
    database,
  );
}

export type ConfirmBatchHandoffOptions = { expectedReturnDate?: string; expectedReturnTime?: string; returnOffsetDays?: number; now?: Date };

/**
 * The explicit, one-way transition out of 'draft'. Finalizes the batch's
 * initial membership (every current, non-cancelled task at the moment of
 * the call), records the real handoff timestamp (`handedOffAt`),
 * establishes the real expected return (an ad hoc override, else computed
 * from the configured cadence — never the draft's own provisional
 * placeholder), and marks EVERY included garment unavailable in one pass.
 * Throws on an empty or already-handed-off batch — there is nothing to
 * confirm in either case.
 */
export async function confirmBatchHandoff(batchId: string, database: AnyVestureDb, opts: ConfirmBatchHandoffOptions = {}): Promise<ProfessionalCareBatchRow> {
  const batch = await assertBatchIsDraft(batchId, database, 'confirmBatchHandoff');
  const tasks = (await getCareTasksByBatch(batchId, database)).filter((t) => t.status !== 'cancelled');
  if (tasks.length === 0) throw new Error(`confirmBatchHandoff: batch ${batchId} has no garments to hand off.`);

  const now = opts.now ?? new Date();
  const expectedReturnDate = opts.expectedReturnDate ?? computeExpectedReturnDate(batch.pickupDate, opts.returnOffsetDays ?? DEFAULT_RETURN_OFFSET_DAYS);
  const expectedReturnTime = opts.expectedReturnTime ?? '18:00';

  for (const task of tasks) {
    await updateClosetItem(task.closetItemId, { availabilityStatus: 'at-cleaner', expectedAvailableAt: expectedReturnDate }, database);
  }

  const updated = await updateProfessionalCareBatch(batchId, { status: 'picked-up', expectedReturnDate, expectedReturnTime, handedOffAt: now }, database);
  if (!updated) throw new Error(`confirmBatchHandoff: failed to update batch ${batchId}.`);
  return updated;
}

export type BatchMembershipCorrection =
  | { action: 'add'; closetItemId: string; taskType: CareMethod; note?: string }
  | { action: 'remove'; taskId: string; note?: string };

/**
 * Post-handoff membership changes (Package 5 Decision 1 — "subsequent
 * membership corrections must be explicit, auditable actions," never a
 * silent edit). Throws if the batch is still 'draft' — use
 * `addGarmentToDraftBatch`/`removeGarmentFromDraftBatch` there instead,
 * since a draft correction isn't really a "correction" of anything yet.
 * An 'add' here marks the newly-added garment sent-out immediately
 * (matching the batch's own already-handed-off state); a 'remove' here
 * restores the removed garment's availability (it was mistakenly
 * included). Every call is logged with `isCorrection: true`.
 */
export async function correctBatchMembership(batchId: string, correction: BatchMembershipCorrection, database: AnyVestureDb, now: Date = new Date()): Promise<void> {
  const batch = await getProfessionalCareBatchById(batchId, database);
  if (!batch) throw new Error(`correctBatchMembership: batch ${batchId} not found.`);
  if (batch.status === 'draft') {
    throw new Error(`correctBatchMembership: batch ${batchId} is still in draft — use addGarmentToDraftBatch/removeGarmentFromDraftBatch instead.`);
  }

  if (correction.action === 'add') {
    const task = await queueCareTaskCore(correction.closetItemId, correction.taskType, database, { batchId, now, forceSentOut: true });
    await updateClosetItem(correction.closetItemId, { availabilityStatus: 'at-cleaner', expectedAvailableAt: batch.expectedReturnDate }, database);
    await recordCareBatchMembershipEvent(
      { professionalCareBatchId: batchId, closetItemId: correction.closetItemId, careTaskId: task.id, action: 'added', isCorrection: true, note: correction.note ?? null, occurredAt: now },
      database,
    );
    return;
  }

  const task = await getCareTaskById(correction.taskId, database);
  if (!task || task.professionalCareBatchId !== batchId) return;
  await repoCancelCareTask(correction.taskId, now, database);
  await updateClosetItem(task.closetItemId, { availabilityStatus: null, expectedAvailableAt: null }, database);
  await recordCareBatchMembershipEvent(
    { professionalCareBatchId: batchId, closetItemId: task.closetItemId, careTaskId: correction.taskId, action: 'removed', isCorrection: true, note: correction.note ?? null, occurredAt: now },
    database,
  );
}

/** A batch's full membership audit trail, oldest first — every draft add/remove and every post-handoff correction. */
export async function getBatchMembershipHistory(batchId: string, database: AnyVestureDb): Promise<CareBatchMembershipEventRow[]> {
  return getCareBatchMembershipEvents(batchId, database);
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
  if (!batch || batch.status === 'returned' || batch.status === 'draft') return batch; // a draft batch can never be rolled up — see createDraftBatch's comment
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

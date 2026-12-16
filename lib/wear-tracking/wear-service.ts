// Wear service (Project Rotation Package 2) — deterministic domain
// logic on top of Package 1's wear-events repository. See
// ROTATION_DATA_MODEL.md §4 for the state-machine rules this
// implements and lib/wear-tracking/__tests__/wear-service.rotation-r0.test.ts
// for the acceptance scenarios it's driven against.
//
// Garment-identity invariant: EVERY item passed to `logWearEvent` or
// `correctWearEvent` must already carry a resolved `closetItemId` — a
// suggested-but-unowned AI piece can never be logged as actual wear
// (the approval doc's "Do not count suggested but unowned garments as
// actual wear", and the reason the fast one-tap confirmation path is
// only ever offered when every piece already has a confident closet
// match: if it didn't, there would be nothing valid to pass here, and
// the caller must route through the full checklist instead). This
// service has no separate "ambiguous identity" branch — the single
// `UnresolvedGarmentIdentityError` guard below is what both the fast
// path and the checklist path are constrained by.
//
// Projection reconciliation (closet_items.wearsSinceClean/lastWornAt):
// ROTATION_DATA_MODEL.md §4 describes correction/undo as needing to
// "reverse and reapply" these projections. This implementation instead
// RECOMPUTES them from the authoritative wear_events/wear_event_items
// history every time a garment's active wear rows could have changed
// (log, undo, correct) — a correctness-equivalent, drift-proof
// implementation of the same requirement: there is no incremental
// counter to get out of sync in the first place. `wearsSinceClean`
// counts active wear_event_items rows newer than the garment's
// `lastCleanedAt` (null = count all) — Package 2 never writes
// `lastCleanedAt` itself (that's Package 3, on care-task completion),
// so today this is simply "every active wear since forever," but the
// filter is already correct for when Package 3 lands.

import type { AnyVestureDb } from '../db/repositories/closet-items.repository';
import { getClosetItemById, updateClosetItem } from '../db/repositories/closet-items.repository';
import {
  upsertPlannedWearEvent,
  createAdHocWearEvent,
  getWearEventsByDate,
  getWearEventItems,
  getWearEventWithItems,
  getPlannedWearEventForDay,
  softDeleteWearEvent,
  replaceWearEventItems,
  getActiveWearEventItemsForClosetItem,
  type WearEventItemInput,
  type WearEventWithItems,
} from '../db/repositories/wear-events.repository';
import { getLocalDayKey, parseDayKey } from '../week-days';

export class UnresolvedGarmentIdentityError extends Error {
  constructor(
    message = 'Every piece in a wear confirmation must already have a resolved closet item — suggested-but-unowned garments can never be logged as actual wear. Route through the full "What you wore" checklist to resolve or swap it first.',
  ) {
    super(message);
    this.name = 'UnresolvedGarmentIdentityError';
  }
}

export class FutureWearDateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FutureWearDateError';
  }
}

export type LogWearEventItemInput = {
  closetItemId: string;
  role?: string | null;
  wasPlanned: boolean;
  /** Override for the denormalized label snapshot; defaults to the real closet item's current title. */
  itemLabelSnapshot?: string;
};

export type LogWearEventInput =
  | {
      sourceType: 'planned';
      sourceWeekPlanItemId: string;
      /** Project Rotation Package 6, Workstream D — the week_plan_items row's own requestId at logging time, stamped onto the event so a later stale-vs-current comparison (see week-wear-confirmation.ts's confirmPlannedDay) can tell a mere sketch refresh (same requestId) apart from a genuine outfit replacement (different requestId). Optional for direct logWearEvent callers that don't go through confirmPlannedDay (e.g. existing unit tests) — a null value is treated as "always current" by that comparison, never as a mismatch. */
      sourceRequestId?: string | null;
      wornDate: string;
      outfitLabel: string;
      notes?: string | null;
      items: LogWearEventItemInput[];
    }
  | {
      sourceType: 'ad-hoc';
      wornDate: string;
      outfitLabel: string;
      notes?: string | null;
      items: LogWearEventItemInput[];
    };

export type CorrectWearEventInput = { items: LogWearEventItemInput[] };

function validateWornDate(wornDate: string, now: Date): void {
  const today = getLocalDayKey(now);
  // "YYYY-MM-DD" strings compare lexicographically exactly as they compare chronologically — no Date-parsing/timezone subtlety needed.
  if (wornDate > today) {
    throw new FutureWearDateError(`Cannot log a wear event for ${wornDate} — it is in the future (today is ${today}). Historical corrections to today or any past date remain supported.`);
  }
}

function validateItems(items: LogWearEventItemInput[]): void {
  if (items.length === 0) throw new Error('A wear event must include at least one garment.');
  for (const item of items) {
    if (!item.closetItemId) throw new UnresolvedGarmentIdentityError();
  }
}

async function resolveItemInputs(items: LogWearEventItemInput[], database: AnyVestureDb): Promise<WearEventItemInput[]> {
  return Promise.all(
    items.map(async (item) => {
      const snapshot = item.itemLabelSnapshot ?? (await getClosetItemById(item.closetItemId, database))?.title ?? item.closetItemId;
      return { closetItemId: item.closetItemId, itemLabelSnapshot: snapshot, role: item.role ?? null, wasPlanned: item.wasPlanned };
    }),
  );
}

/**
 * Recomputes wearsSinceClean/lastWornAt for one garment directly from its
 * active wear history — see module comment for why this is recompute-based
 * rather than incremental. Exported specifically as the seam Package 3
 * (Care Service) calls after writing a new `lastCleanedAt` on a care-task
 * completion — the wear-service's own log/undo/correct call sites above
 * already call it themselves; this export is for callers OUTSIDE this
 * module whose action also changes which wear rows count (a cleaning
 * event), not a second parallel implementation.
 */
export async function recomputeGarmentProjection(closetItemId: string, database: AnyVestureDb): Promise<void> {
  const closetItem = await getClosetItemById(closetItemId, database);
  if (!closetItem) return; // hard-deleted — nothing to project onto (history itself survives via item_label_snapshot)
  const activeRows = await getActiveWearEventItemsForClosetItem(closetItemId, database);
  const lastCleanedAt = closetItem.lastCleanedAt;
  let wearsSinceClean = 0;
  let lastWornAt: Date | null = null;
  for (const { event } of activeRows) {
    const wornAt = parseDayKey(event.wornDate);
    if (!lastWornAt || wornAt.getTime() > lastWornAt.getTime()) lastWornAt = wornAt;
    if (!lastCleanedAt || wornAt.getTime() > lastCleanedAt.getTime()) wearsSinceClean += 1;
  }
  await updateClosetItem(closetItemId, { wearsSinceClean, lastWornAt }, database);
}

async function reconcileProjections(previousClosetItemIds: string[], newItems: { closetItemId: string | null }[], database: AnyVestureDb): Promise<void> {
  const newClosetItemIds = newItems.map((i) => i.closetItemId).filter((id): id is string => Boolean(id));
  const touched = new Set([...previousClosetItemIds, ...newClosetItemIds]);
  for (const id of touched) await recomputeGarmentProjection(id, database);
}

/**
 * Single entry point for BOTH the fast (unchanged-outfit) and exception
 * (checklist) confirmation paths — they differ only in which items they
 * pass and each item's `wasPlanned` flag, never in which function they
 * call. `wasModified` is derived, never caller-supplied: true the
 * moment any item's `wasPlanned` is false.
 *
 * Idempotent for `sourceType: 'planned'` — a second call with the same
 * (sourceWeekPlanItemId, wornDate) upserts in place (stable event id,
 * no duplicate row), per ROTATION_DATA_MODEL.md §4. Ad-hoc calls always
 * create a genuinely new, separate event.
 */
export async function logWearEvent(input: LogWearEventInput, database: AnyVestureDb, now: Date = new Date()): Promise<WearEventWithItems> {
  validateWornDate(input.wornDate, now);
  validateItems(input.items);
  const resolvedItems = await resolveItemInputs(input.items, database);
  const wasModified = input.items.some((item) => !item.wasPlanned);

  if (input.sourceType === 'planned') {
    if (!input.sourceWeekPlanItemId) {
      throw new Error('logWearEvent: sourceWeekPlanItemId is required when sourceType is "planned".');
    }
    const previous = await getPlannedWearEventForDay(input.sourceWeekPlanItemId, input.wornDate, database);
    const previousItemIds = previous
      ? (await getWearEventItems(previous.id, database)).map((i) => i.closetItemId).filter((id): id is string => Boolean(id))
      : [];
    const created = await upsertPlannedWearEvent(
      {
        wornDate: input.wornDate,
        sourceWeekPlanItemId: input.sourceWeekPlanItemId,
        sourceRequestId: input.sourceRequestId ?? null,
        outfitLabel: input.outfitLabel,
        wasModified,
        notes: input.notes ?? null,
      },
      resolvedItems,
      database,
    );
    await reconcileProjections(previousItemIds, created.items, database);
    return created;
  }

  const created = await createAdHocWearEvent({ wornDate: input.wornDate, outfitLabel: input.outfitLabel, wasModified, notes: input.notes ?? null }, resolvedItems, database);
  await reconcileProjections([], created.items, database);
  return created;
}

/** Every non-deleted wear event logged for a day (planned + ad-hoc) — the "multiple outfits worn the same day" surface. */
export async function listWearEventsForDate(wornDate: string, database: AnyVestureDb): Promise<WearEventWithItems[]> {
  return getWearEventsByDate(wornDate, database);
}

/** `closetItems.wearsSinceClean` for one garment — 0 (never 0/undefined ambiguity) for a garment with no rows / not found. */
export async function getGarmentWearCounter(closetItemId: string, database: AnyVestureDb): Promise<number> {
  const item = await getClosetItemById(closetItemId, database);
  return item?.wearsSinceClean ?? 0;
}

/**
 * Full-event undo ("I didn't actually wear that"). Reverses the wear
 * counter/last-worn effect on every garment that was in the event by
 * recomputing their projections after the soft-delete — see module
 * comment. Idempotent: undoing an already-undone (or nonexistent)
 * event is a silent no-op, never an error, matching the care-task
 * completed-timestamp idempotency precedent (Package 1).
 */
export async function undoWearEvent(wearEventId: string, database: AnyVestureDb): Promise<void> {
  const existing = await getWearEventWithItems(wearEventId, database);
  if (!existing) return;
  await softDeleteWearEvent(wearEventId, database);
  const closetItemIds = existing.items.map((i) => i.closetItemId).filter((id): id is string => Boolean(id));
  for (const id of new Set(closetItemIds)) await recomputeGarmentProjection(id, database);
}

/**
 * Correction ("I wore different pieces than I first logged") — the
 * event id stays stable; its item list is replaced. Reverses the wear
 * counter off every garment no longer present and reapplies it to
 * every garment newly present (by recomputation, so a garment that
 * appears in both the old and new item lists is correctly left
 * untouched rather than decremented-then-incremented).
 */
export async function correctWearEvent(wearEventId: string, patch: CorrectWearEventInput, database: AnyVestureDb): Promise<WearEventWithItems> {
  const existing = await getWearEventWithItems(wearEventId, database);
  if (!existing) throw new Error(`correctWearEvent: wear event ${wearEventId} not found.`);
  validateItems(patch.items);
  const resolvedItems = await resolveItemInputs(patch.items, database);
  const wasModified = patch.items.some((item) => !item.wasPlanned);
  const previousClosetItemIds = existing.items.map((i) => i.closetItemId).filter((id): id is string => Boolean(id));

  const updatedItems = await replaceWearEventItems(wearEventId, resolvedItems, wasModified, database);
  await reconcileProjections(previousClosetItemIds, updatedItems, database);

  const refreshed = await getWearEventWithItems(wearEventId, database);
  if (!refreshed) throw new Error(`correctWearEvent: wear event ${wearEventId} disappeared mid-correction.`);
  return refreshed;
}

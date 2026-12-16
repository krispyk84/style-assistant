// Project Rotation Package 5, Workstream A — pure support logic for
// Week's wear-confirmation flow. Kept free of lib/db/client.ts's own
// import (every function here takes an injectable `database` param,
// matching this codebase's repository convention) so it stays directly
// unit-testable.
//
// Why this exists rather than calling wear-service.ts's logWearEvent
// directly with a `sourceWeekPlanItemId`: Week's OWN existing behavior
// (lib/week-plan-storage.ts's upsertWeekPlanItemForDay) hard-DELETEs and
// re-INSERTs the week_plan_items row for a day on every background
// sketch refresh (app/(app)/useWeekPlan.ts's hydrate(), which runs on
// every screen focus) — so a week_plan_items.id is NOT a stable
// identifier across a real session the way Package 2's "upsert keyed on
// (sourceWeekPlanItemId, wornDate)" design assumed. A wear_events row
// that referenced the old id gets silently SET NULL on its own FK the
// next time Week refreshes, which would otherwise make a second
// "confirm" tap create a DUPLICATE event instead of upserting in place —
// a genuine, disclosed architectural gap in the R0 schema design (see
// ROTATION_PACKAGE_5_REPORT.md §8 for the full writeup), not something
// silently guessed past. The fix here doesn't touch the schema: it makes
// (wornDate, sourceType: 'planned') the PRACTICAL idempotency key at this
// call site, by looking up any existing planned event for that date
// directly and routing to `correctWearEvent` (same event id, replaced
// items) instead of a fresh `logWearEvent` call whenever one is found.

import type { AnyVestureDb } from '../db/repositories/closet-items.repository';
import type { WearEventWithItems } from '../db/repositories/wear-events.repository';
import { getWeekPlanItemByDayKey } from '../db/repositories/week-plan-items.repository';
import { logWearEvent, correctWearEvent, undoWearEvent, listWearEventsForDate, type LogWearEventItemInput } from './wear-service';
import type { LabeledPiece } from '../outfit-piece-display';

export type WeekWearConfirmationRole = 'anchor' | 'key-piece' | 'shoes' | 'accessory';

/** Derives the shared piece-role vocabulary from an AI-recommendation's own label text — no second taxonomy, see ROTATION_DATA_MODEL.md §2. */
export function roleForLabel(label: string, isAnchor?: boolean): WeekWearConfirmationRole {
  if (isAnchor) return 'anchor';
  if (label.startsWith('Shoe')) return 'shoes';
  if (label.startsWith('Accessory')) return 'accessory';
  return 'key-piece';
}

/**
 * The one entry point BOTH the fast path (unchanged outfit) and the
 * exception-path checklist call — they differ only in which `items` they
 * pass, never in which function. Looks up any existing PLANNED wear event
 * already logged for this exact date, and compares it against the
 * CURRENT plan before deciding what to do with it (Project Rotation
 * Package 6, Workstream D — see the module header comment for why a
 * plain date-only lookup, Package 5's original fix, is not by itself
 * enough):
 *
 * - No existing event → log a fresh one.
 * - An existing event whose `sourceRequestId` matches the CURRENT plan's
 *   `requestId` (or is `null` — a confirmation logged before this column
 *   existed, never retroactively judged) → this is the SAME logical
 *   outfit, just a planner-row recreation (a sketch refresh, or any other
 *   write that re-upserts the identical outfit) — correct the existing
 *   event in place (stable event id, never a duplicate).
 * - An existing event whose `sourceRequestId` genuinely DIFFERS from the
 *   current plan's `requestId` → the plan was legitimately REPLACED with
 *   a different outfit since that confirmation was logged (e.g. "Change
 *   outfit"). That old confirmation is now stale and describes an outfit
 *   that is no longer the day's plan — retiring it (soft-delete, never a
 *   silent overwrite of its own historical item list) and logging a
 *   genuinely fresh event for the outfit actually being confirmed now.
 *   The retired event's own record is preserved, intact, as history.
 *
 * `sourceWeekPlanItemId`/`sourceRequestId` are deliberately resolved
 * HERE, fresh, via `getWeekPlanItemByDayKey(dayKey)`, rather than
 * accepted as caller-supplied params — the caller (Week's own UI) may be
 * holding values captured before the LAST background refresh replaced
 * the row (see module header comment), and `wear_events.
 * source_week_plan_item_id` is a real enforced FK: passing a stale id
 * would fail the constraint outright, not just silently misbehave.
 * Throws if no week_plan_items row exists for `dayKey` at all (a genuine
 * caller error — there is no plan to confirm).
 */
export async function confirmPlannedDay(
  input: { dayKey: string; outfitLabel: string; items: LogWearEventItemInput[] },
  database: AnyVestureDb,
  now: Date = new Date(),
): Promise<WearEventWithItems> {
  const planRow = await getWeekPlanItemByDayKey(input.dayKey, database);
  if (!planRow) throw new Error(`confirmPlannedDay: no week_plan_items row found for ${input.dayKey} — nothing to confirm.`);

  const existing = (await listWearEventsForDate(input.dayKey, database)).find((e) => e.sourceType === 'planned');
  const existingIsStale = existing != null && existing.sourceRequestId != null && existing.sourceRequestId !== planRow.requestId;

  if (existing && !existingIsStale) {
    return correctWearEvent(existing.id, { items: input.items }, database);
  }
  if (existingIsStale) {
    await undoWearEvent(existing!.id, database);
  }
  return logWearEvent(
    {
      sourceType: 'planned',
      sourceWeekPlanItemId: planRow.id,
      sourceRequestId: planRow.requestId,
      wornDate: input.dayKey,
      outfitLabel: input.outfitLabel,
      items: input.items,
    },
    database,
    now,
  );
}

/**
 * Whether the day's CURRENT plan (identified by `currentRequestId` — the
 * week_plan_items row's own requestId, stable across a sketch refresh,
 * different after a real "Change outfit") already has a logged
 * (non-deleted) wear event that is actually FOR that plan — the
 * "awaiting confirmation" gate's other half (besides date <= today).
 * Project Rotation Package 6, Workstream D: a stale confirmation left
 * behind by a since-replaced outfit (`sourceRequestId` differs) must
 * never read as "this day is confirmed" — the caller never confirmed
 * wearing the CURRENT plan. A `null` `sourceRequestId` (logged before
 * this column existed) is treated as matching, same as confirmPlannedDay.
 */
export async function hasLoggedWearForDate(wornDate: string, currentRequestId: string, database: AnyVestureDb): Promise<boolean> {
  const events = await listWearEventsForDate(wornDate, database);
  return events.some((e) => e.sourceType === 'planned' && (e.sourceRequestId == null || e.sourceRequestId === currentRequestId));
}

/**
 * Fast-path eligibility: EVERY piece in the outfit must carry a
 * CONFIDENTLY established closet identity — Project Rotation Package 6,
 * Workstream C. A non-null `matchedClosetItem` alone is not enough: Build
 * from closet / closet-only days resolve pieces by direct id
 * (`matchTier: null`, confidencePercent 100 — a certainty, not a scored
 * guess), but the free-text AI-anchor pipeline's pieces go through
 * `findBestClosetMatch`'s FUZZY scorer, which can return a non-null match
 * at the 'alternative' or 'close' tier — a real candidate, but explicitly
 * NOT "exact" (see lib/closet-match.ts's MatchTier doc comment: a pair can
 * score ~92% and still be the wrong garment). Before this fix,
 * `isFastPathEligible` treated any non-null match — including a weak
 * 'alternative'-tier guess — as fully resolved, which could have offered
 * the irreversible-feeling one-tap wear confirmation for an outfit
 * containing only a guessed match. The confidence rule is therefore:
 * `matchTier === null` (a direct/certain reference) OR `matchTier ===
 * 'exact'` (the one fuzzy tier with both category-exact AND no
 * subtype/silhouette conflict) — 'close' and 'alternative' are real
 * candidates but not confident enough for this specific, high-trust
 * action, so they correctly route to the exception-path checklist
 * instead. An outfit with zero pieces is never eligible (nothing to
 * confirm).
 */
export function isFastPathEligible(pieces: Pick<LabeledPiece, 'matchedClosetItem' | 'matchTier'>[]): boolean {
  return pieces.length > 0 && pieces.every((p) => p.matchedClosetItem != null && (p.matchTier == null || p.matchTier === 'exact'));
}

/** Converts the already-resolved, fast-path-eligible pieces into logWearEvent's item shape — every piece here is owned by construction, so `wasPlanned` is always true. */
export function buildUnchangedWearItems(pieces: LabeledPiece[]): LogWearEventItemInput[] {
  return pieces
    .filter((p): p is LabeledPiece & { matchedClosetItem: NonNullable<LabeledPiece['matchedClosetItem']> } => p.matchedClosetItem != null)
    .map((p) => ({ closetItemId: p.matchedClosetItem.id, role: roleForLabel(p.label, p.isAnchor), wasPlanned: true }));
}

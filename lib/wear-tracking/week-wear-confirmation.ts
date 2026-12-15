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
import { logWearEvent, correctWearEvent, listWearEventsForDate, type LogWearEventItemInput } from './wear-service';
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
 * already logged for this exact date; if one exists, corrects it in place
 * (stable event id — a true re-confirmation, never a duplicate); otherwise
 * creates a fresh one.
 *
 * `sourceWeekPlanItemId` is deliberately resolved HERE, fresh, via
 * `getWeekPlanItemByDayKey(dayKey)`, rather than accepted as a caller-
 * supplied param — the caller (Week's own UI) may be holding an id captured
 * before the LAST background refresh replaced the row (see module header
 * comment), and `wear_events.source_week_plan_item_id` is a real enforced
 * FK: passing a stale id would fail the constraint outright, not just
 * silently misbehave. Resolving it at the moment of the actual write
 * sidesteps that correctly. Throws if no week_plan_items row exists for
 * `dayKey` at all (a genuine caller error — there is no plan to confirm).
 */
export async function confirmPlannedDay(
  input: { dayKey: string; outfitLabel: string; items: LogWearEventItemInput[] },
  database: AnyVestureDb,
  now: Date = new Date(),
): Promise<WearEventWithItems> {
  const existing = (await listWearEventsForDate(input.dayKey, database)).find((e) => e.sourceType === 'planned');
  if (existing) {
    return correctWearEvent(existing.id, { items: input.items }, database);
  }
  const planRow = await getWeekPlanItemByDayKey(input.dayKey, database);
  if (!planRow) throw new Error(`confirmPlannedDay: no week_plan_items row found for ${input.dayKey} — nothing to confirm.`);
  return logWearEvent(
    { sourceType: 'planned', sourceWeekPlanItemId: planRow.id, wornDate: input.dayKey, outfitLabel: input.outfitLabel, items: input.items },
    database,
    now,
  );
}

/** Whether a planned day already has a logged (non-deleted) wear event for its date — the "awaiting confirmation" gate's other half (besides date <= today). */
export async function hasLoggedWearForDate(wornDate: string, database: AnyVestureDb): Promise<boolean> {
  const events = await listWearEventsForDate(wornDate, database);
  return events.some((e) => e.sourceType === 'planned');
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

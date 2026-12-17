import { describe, expect, it } from 'vitest';
import { createTestDb } from '../../db/__tests__/test-db';
import { createClosetItem } from '../../db/repositories/closet-items.repository';
import { upsertWeekPlanItemForDay } from '../../db/repositories/week-plan-items.repository';
import {
  confirmPlannedDay,
  hasLoggedWearForDate,
  isFastPathEligible,
  buildUnchangedWearItems,
  buildPiecesFromWearEvent,
  roleForLabel,
  declinePlannedDay,
  isDayDeclined,
  undoDecline,
} from '../week-wear-confirmation';
import { listWearEventsForDate, undoWearEvent, logWearEvent } from '../wear-service';
import type { LabeledPiece } from '../../outfit-piece-display';

// Project Rotation Package 5, Workstream A — the practical upsert this
// flow depends on, since week_plan_items.id is not actually stable
// across Week's own background refresh (see week-wear-confirmation.ts's
// header comment for the full architectural finding). confirmPlannedDay
// resolves the CURRENT week_plan_items row itself (via
// getWeekPlanItemByDayKey), fresh, at the moment of the write — so the
// caller never has to track a row id that might already be stale.

async function seedSuit(db: ReturnType<typeof createTestDb>, id = 'suit-1') {
  const now = new Date();
  return createClosetItem({ id, title: 'Grey Suit', category: 'Suit', savedAt: now, createdAt: now, updatedAt: now } as never, db);
}

/**
 * Seeds a real week_plan_items row for `dayKey`. Calling this twice for
 * the SAME dayKey reproduces Week's own upsertWeekPlanItemForDay
 * behavior exactly: a hard delete-then-insert that gives the day a
 * brand-new row id — the real-world trigger confirmPlannedDay is built
 * to tolerate.
 */
async function seedWeekPlanItem(db: ReturnType<typeof createTestDb>, id: string, dayKey: string, requestId = 'req-1') {
  const now = new Date();
  return upsertWeekPlanItemForDay(
    { id, dayKey, dayLabel: 'Thursday', source: 'create-a-look', requestId, input: {}, recommendation: {}, assignedAt: now, deletedAt: null },
    db,
  );
}

describe('confirmPlannedDay', () => {
  it('a second confirmation for the SAME dayKey, even after Week\'s own background refresh gave the row a brand-new id, corrects the same event rather than duplicating it', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const items = [{ closetItemId: suit.id, role: 'key-piece' as const, wasPlanned: true }];

    await seedWeekPlanItem(db, 'row-id-A', '2026-12-10');
    const first = await confirmPlannedDay({ dayKey: '2026-12-10', outfitLabel: 'Grey Suit Look', items }, db);
    // Simulates Week's own replaceWeekPlan hard-delete-then-insert: the SAME dayKey gets a brand-new row id before the user re-confirms.
    await seedWeekPlanItem(db, 'row-id-B-different', '2026-12-10');
    const second = await confirmPlannedDay({ dayKey: '2026-12-10', outfitLabel: 'Grey Suit Look', items }, db);

    expect(second.id).toBe(first.id); // same event, corrected in place — never a duplicate
    const eventsForDate = await listWearEventsForDate('2026-12-10', db);
    expect(eventsForDate.filter((e) => e.sourceType === 'planned')).toHaveLength(1);
  });

  it('creates a fresh event when none exists yet for that date, resolving the real current row id itself', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    await seedWeekPlanItem(db, 'row-id-A', '2026-12-11');
    const created = await confirmPlannedDay({ dayKey: '2026-12-11', outfitLabel: 'Grey Suit Look', items: [{ closetItemId: suit.id, role: 'key-piece', wasPlanned: true }] }, db);
    expect(created.items).toHaveLength(1);
  });

  it('throws when no week_plan_items row exists for that day — nothing to confirm', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    await expect(
      confirmPlannedDay({ dayKey: '2026-12-11', outfitLabel: 'Grey Suit Look', items: [{ closetItemId: suit.id, role: 'key-piece', wasPlanned: true }] }, db),
    ).rejects.toThrow(/no week_plan_items row/);
  });

  it('after an undo, re-confirming the same day resurrects the same event (upsertPlannedWearEvent\'s own "existing" lookup is not deletedAt-filtered — verified, not a bug: flipping back to "yes I wore it" for the same plan/date is the same confirmation, not a new one)', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const items = [{ closetItemId: suit.id, role: 'key-piece' as const, wasPlanned: true }];
    await seedWeekPlanItem(db, 'row-id-A', '2026-12-12');
    const first = await confirmPlannedDay({ dayKey: '2026-12-12', outfitLabel: 'Grey Suit Look', items }, db);
    await undoWearEvent(first.id, db);
    expect(await hasLoggedWearForDate('2026-12-12', 'req-1', db)).toBe(false);

    const second = await confirmPlannedDay({ dayKey: '2026-12-12', outfitLabel: 'Grey Suit Look', items }, db);
    expect(second.id).toBe(first.id);
    expect(second.deletedAt).toBeNull();
  });
});

describe('Project Rotation Package 6, Workstream D — wear-event identity regression investigation', () => {
  it('REPRODUCTION: confirming Outfit A, then legitimately replacing the day with Outfit B, must NOT leave Outfit A\'s stale confirmation misattributed to Outfit B', async () => {
    const db = createTestDb();
    const suitA = await seedSuit(db, 'suit-a');
    const suitB = await seedSuit(db, 'suit-b');

    // 1. Plan Outfit A for the day, confirm it was worn as planned.
    await seedWeekPlanItem(db, 'row-A', '2026-12-14', 'req-outfit-a');
    const confirmedA = await confirmPlannedDay(
      { dayKey: '2026-12-14', outfitLabel: 'Outfit A', items: [{ closetItemId: suitA.id, role: 'key-piece', wasPlanned: true }] },
      db,
    );
    expect(await hasLoggedWearForDate('2026-12-14', 'req-outfit-a', db)).toBe(true);

    // 2. The user legitimately replaces the day's plan with a DIFFERENT
    // outfit (Outfit B) — a real "Change outfit" action, not a sketch
    // refresh. This is the exact same repository call a sketch refresh
    // uses (upsertWeekPlanItemForDay), but with a genuinely different
    // requestId/recommendation — the signal a mere refresh never has.
    await seedWeekPlanItem(db, 'row-B', '2026-12-14', 'req-outfit-b');

    // 3. The day must NOT read as "already confirmed" for the CURRENT
    // plan (Outfit B) — the user never confirmed wearing Outfit B's
    // garments. Before the fix, hasLoggedWearForDate found Outfit A's
    // stale 'planned' event by date alone and wrongly reported the day
    // as confirmed, regardless of which outfit was actually asked about.
    expect(await hasLoggedWearForDate('2026-12-14', 'req-outfit-b', db)).toBe(false);

    // 4. Confirming Outfit B "as planned" must create/correct an event
    // that actually reflects Outfit B's real garments — never silently
    // keep Outfit A's stale item list under the hood.
    const confirmedB = await confirmPlannedDay(
      { dayKey: '2026-12-14', outfitLabel: 'Outfit B', items: [{ closetItemId: suitB.id, role: 'key-piece', wasPlanned: true }] },
      db,
    );
    expect(confirmedB.items.map((i) => i.closetItemId)).toEqual([suitB.id]);

    // 5. Outfit A's original, separate historical record must still
    // exist and still be correct — replacing the PLAN must never rewrite
    // or delete a genuinely already-recorded past wear event.
    const allEventsForDate = await (await import('../wear-service')).listWearEventsForDate('2026-12-14', db);
    const planned = allEventsForDate.filter((e) => e.sourceType === 'planned' && !e.deletedAt);
    // Exactly one ACTIVE planned record for the date (Outfit B's) — Outfit
    // A's superseded confirmation is retired (soft-deleted), never a
    // second simultaneously-active "planned" row for the same date.
    expect(planned).toHaveLength(1);
    expect(planned[0]!.items.map((i) => i.closetItemId)).toEqual([suitB.id]);
  });

  it('a mere sketch refresh (same requestId, new week_plan_items row id) still corrects in place — confirmed above in the "second confirmation" tests; this pins that the DISTINGUISHING signal is requestId, not the row id', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    await seedWeekPlanItem(db, 'row-A', '2026-12-09', 'req-same');
    const first = await confirmPlannedDay({ dayKey: '2026-12-09', outfitLabel: 'Grey Suit Look', items: [{ closetItemId: suit.id, role: 'key-piece', wasPlanned: true }] }, db);
    // Sketch refresh: SAME requestId, brand-new row id.
    await seedWeekPlanItem(db, 'row-A-refreshed', '2026-12-09', 'req-same');
    expect(await hasLoggedWearForDate('2026-12-09', 'req-same', db)).toBe(true);
    const second = await confirmPlannedDay({ dayKey: '2026-12-09', outfitLabel: 'Grey Suit Look', items: [{ closetItemId: suit.id, role: 'key-piece', wasPlanned: true }] }, db);
    expect(second.id).toBe(first.id);
  });

  it('the full 5-step scenario: plan → confirm → sketch-refresh recreates the planner row → reopen → confirm/correct again — exactly one wear_events row, and a separate same-day ad hoc event is untouched throughout', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db, 'suit-full-scenario');
    const sneakers = await seedSuit(db, 'sneakers-full-scenario');
    const dayKey = '2026-12-08';

    // An unrelated, separately-logged ad hoc wear event on the SAME date
    // — "multiple legitimate wear events on a single date" — seeded
    // first so every step below can confirm it stays completely
    // untouched, never merged with or confused for the planned event.
    const adHoc = await logWearEvent(
      { sourceType: 'ad-hoc', wornDate: dayKey, outfitLabel: 'Quick gym run', items: [{ closetItemId: sneakers.id, role: 'key-piece', wasPlanned: false }] },
      db,
    );

    // 1. Plan an outfit for the day.
    await seedWeekPlanItem(db, 'planner-row-v1', dayKey, 'req-full-scenario');

    // 2. Confirm actual wear ("Yes, as planned").
    const firstConfirmation = await confirmPlannedDay(
      { dayKey, outfitLabel: 'Grey Suit Look', items: [{ closetItemId: suit.id, role: 'key-piece', wasPlanned: true }] },
      db,
    );

    // 3. A sketch refresh recreates the day's week_plan_items row — same
    // requestId (the outfit itself hasn't changed), brand-new row id,
    // exactly what useWeekPlan.ts's hydrate()/replaceWeekPlan() does on
    // every screen focus.
    await seedWeekPlanItem(db, 'planner-row-v2-after-refresh', dayKey, 'req-full-scenario');

    // 4. Reopen the planned outfit — the day still correctly reads as
    // confirmed for its (unchanged) current plan.
    expect(await hasLoggedWearForDate(dayKey, 'req-full-scenario', db)).toBe(true);

    // 5. Confirm (or correct) actual wear again.
    const secondConfirmation = await confirmPlannedDay(
      { dayKey, outfitLabel: 'Grey Suit Look', items: [{ closetItemId: suit.id, role: 'key-piece', wasPlanned: true }] },
      db,
    );

    // The SAME logical wear confirmation — stable event id, never a duplicate.
    expect(secondConfirmation.id).toBe(firstConfirmation.id);
    const allEventsForDate = await listWearEventsForDate(dayKey, db);
    const activePlanned = allEventsForDate.filter((e) => e.sourceType === 'planned' && !e.deletedAt);
    expect(activePlanned).toHaveLength(1);

    // The separate ad hoc event is exactly as it was — a genuinely
    // different wear event, never touched by any of the above.
    const stillAdHoc = allEventsForDate.find((e) => e.id === adHoc.id);
    expect(stillAdHoc?.deletedAt).toBeNull();
    expect(stillAdHoc?.items.map((i) => i.closetItemId)).toEqual([sneakers.id]);

    // All told: exactly two active events for the day — one planned, one ad hoc — never collapsed into one, never duplicated.
    expect(allEventsForDate.filter((e) => !e.deletedAt)).toHaveLength(2);
  });
});

describe('hasLoggedWearForDate', () => {
  it('false for a date with no planned event; true once one is logged', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    await seedWeekPlanItem(db, 'row-id-A', '2026-12-13');
    expect(await hasLoggedWearForDate('2026-12-13', 'req-1', db)).toBe(false);
    await confirmPlannedDay({ dayKey: '2026-12-13', outfitLabel: 'Grey Suit Look', items: [{ closetItemId: suit.id, role: 'key-piece', wasPlanned: true }] }, db);
    expect(await hasLoggedWearForDate('2026-12-13', 'req-1', db)).toBe(true);
  });
});

describe('isFastPathEligible', () => {
  it('true only when every piece has a resolved closet item', () => {
    const owned = { matchedClosetItem: { id: 'x' } } as unknown as LabeledPiece;
    const unowned = { matchedClosetItem: null } as unknown as LabeledPiece;
    expect(isFastPathEligible([owned, owned])).toBe(true);
    expect(isFastPathEligible([owned, unowned])).toBe(false);
    expect(isFastPathEligible([])).toBe(false);
  });

  it('Project Rotation Package 6, Workstream C — a direct/certain reference (matchTier omitted/null) is confident; an "exact" fuzzy tier is confident; "close" and "alternative" are NOT, even though matchedClosetItem is non-null', () => {
    const direct = { matchedClosetItem: { id: 'x' } } as unknown as LabeledPiece; // Build-from-closet / closet-only — matchTier omitted
    const exactFuzzy = { matchedClosetItem: { id: 'x' }, matchTier: 'exact' } as unknown as LabeledPiece;
    const closeFuzzy = { matchedClosetItem: { id: 'x' }, matchTier: 'close' } as unknown as LabeledPiece;
    const alternativeFuzzy = { matchedClosetItem: { id: 'x' }, matchTier: 'alternative' } as unknown as LabeledPiece;

    expect(isFastPathEligible([direct])).toBe(true);
    expect(isFastPathEligible([exactFuzzy])).toBe(true);
    expect(isFastPathEligible([closeFuzzy])).toBe(false);
    expect(isFastPathEligible([alternativeFuzzy])).toBe(false);
    // One weak guess among otherwise-confident pieces still routes the WHOLE outfit to the checklist.
    expect(isFastPathEligible([direct, exactFuzzy, alternativeFuzzy])).toBe(false);
  });
});

describe('roleForLabel', () => {
  it('maps label text to the shared role vocabulary', () => {
    expect(roleForLabel('Starting Piece', true)).toBe('anchor');
    expect(roleForLabel('Shoes')).toBe('shoes');
    expect(roleForLabel('Shoe 2')).toBe('shoes');
    expect(roleForLabel('Accessory 1')).toBe('accessory');
    expect(roleForLabel('Key Piece')).toBe('key-piece');
  });
});

describe('buildUnchangedWearItems', () => {
  it('converts every owned piece, defaulting wasPlanned to true', () => {
    const pieces = [
      { label: 'Starting Piece', value: 'Navy Blazer', matchedClosetItem: { id: 'blazer-1' }, confidencePercent: 100, isAnchor: true },
      { label: 'Shoes', value: 'Brown Loafers', matchedClosetItem: { id: 'shoes-1' }, confidencePercent: 90 },
    ] as unknown as LabeledPiece[];
    const items = buildUnchangedWearItems(pieces);
    expect(items).toEqual([
      { closetItemId: 'blazer-1', role: 'anchor', wasPlanned: true },
      { closetItemId: 'shoes-1', role: 'shoes', wasPlanned: true },
    ]);
  });
});

describe('buildPiecesFromWearEvent', () => {
  it('rehydrates a representative label per stored role so a resubmission round-trips to the same role, and resolves closetItemId against the given pool', () => {
    const closetPool = [{ id: 'blazer-1', title: 'Navy Blazer' }, { id: 'shoes-1', title: 'Brown Loafers' }] as unknown as LabeledPiece['matchedClosetItem'][];
    const event = {
      items: [
        { closetItemId: 'blazer-1', itemLabelSnapshot: 'Navy Blazer', role: 'anchor' },
        { closetItemId: 'shoes-1', itemLabelSnapshot: 'Brown Loafers', role: 'shoes' },
        { closetItemId: null, itemLabelSnapshot: 'Deleted Scarf', role: 'accessory' },
      ],
    };
    const pieces = buildPiecesFromWearEvent(event, closetPool as never);
    expect(pieces[0]).toMatchObject({ label: 'Starting piece', isAnchor: true, value: 'Navy Blazer' });
    expect(roleForLabel(pieces[0]!.label, pieces[0]!.isAnchor)).toBe('anchor');
    expect(pieces[1]).toMatchObject({ label: 'Shoes', value: 'Brown Loafers' });
    expect(roleForLabel(pieces[1]!.label)).toBe('shoes');
    expect(pieces[2]).toMatchObject({ matchedClosetItem: null, confidencePercent: 0, value: 'Deleted Scarf' });
    expect(roleForLabel(pieces[2]!.label)).toBe('accessory');
  });
});

describe('declinePlannedDay / isDayDeclined / undoDecline', () => {
  it('records a decline against the day\'s current plan, with no wear event created', async () => {
    const db = createTestDb();
    await seedWeekPlanItem(db, 'row-decline-a', '2026-12-16', 'req-decline');
    await declinePlannedDay('2026-12-16', db);
    expect(await isDayDeclined('2026-12-16', 'req-decline', db)).toBe(true);
    expect((await listWearEventsForDate('2026-12-16', db)).filter((e) => !e.deletedAt)).toHaveLength(0);
  });

  it('a decline left behind by a since-replaced plan never reads as declined for the CURRENT plan', async () => {
    const db = createTestDb();
    await seedWeekPlanItem(db, 'row-decline-b1', '2026-12-17', 'req-outfit-a');
    await declinePlannedDay('2026-12-17', db);
    expect(await isDayDeclined('2026-12-17', 'req-outfit-a', db)).toBe(true);

    // A real "Change outfit" replaces the day's plan with a different outfit.
    await seedWeekPlanItem(db, 'row-decline-b2', '2026-12-17', 'req-outfit-b');
    expect(await isDayDeclined('2026-12-17', 'req-outfit-b', db)).toBe(false);
  });

  it('confirming a day after it was declined clears the decline — the two states are mutually exclusive', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    await seedWeekPlanItem(db, 'row-decline-c', '2026-12-02', 'req-decline-c');
    await declinePlannedDay('2026-12-02', db);
    expect(await isDayDeclined('2026-12-02', 'req-decline-c', db)).toBe(true);

    await confirmPlannedDay({ dayKey: '2026-12-02', outfitLabel: 'Grey Suit Look', items: [{ closetItemId: suit.id, role: 'key-piece', wasPlanned: true }] }, db);
    expect(await isDayDeclined('2026-12-02', 'req-decline-c', db)).toBe(false);
    expect(await hasLoggedWearForDate('2026-12-02', 'req-decline-c', db)).toBe(true);
  });

  it('declining a day after it was confirmed clears the wear event (switching confirmed -> not-worn)', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    await seedWeekPlanItem(db, 'row-decline-d', '2026-12-03', 'req-decline-d');
    await confirmPlannedDay({ dayKey: '2026-12-03', outfitLabel: 'Grey Suit Look', items: [{ closetItemId: suit.id, role: 'key-piece', wasPlanned: true }] }, db);
    expect(await hasLoggedWearForDate('2026-12-03', 'req-decline-d', db)).toBe(true);

    await declinePlannedDay('2026-12-03', db);
    expect(await hasLoggedWearForDate('2026-12-03', 'req-decline-d', db)).toBe(false);
    expect(await isDayDeclined('2026-12-03', 'req-decline-d', db)).toBe(true);
  });

  it('undoDecline clears an active decline without creating anything new, and is a no-op when there is none', async () => {
    const db = createTestDb();
    await seedWeekPlanItem(db, 'row-decline-e', '2026-12-20', 'req-decline-e');
    await declinePlannedDay('2026-12-20', db);
    await undoDecline('2026-12-20', db);
    expect(await isDayDeclined('2026-12-20', 'req-decline-e', db)).toBe(false);
    await expect(undoDecline('2026-12-20', db)).resolves.not.toThrow();
  });

  it('throws when no week_plan_items row exists for that day — nothing to decline', async () => {
    const db = createTestDb();
    await expect(declinePlannedDay('2026-12-21', db)).rejects.toThrow(/no week_plan_items row/);
  });
});

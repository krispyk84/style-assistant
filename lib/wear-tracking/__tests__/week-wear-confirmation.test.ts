import { describe, expect, it } from 'vitest';
import { createTestDb } from '../../db/__tests__/test-db';
import { createClosetItem } from '../../db/repositories/closet-items.repository';
import { upsertWeekPlanItemForDay } from '../../db/repositories/week-plan-items.repository';
import { confirmPlannedDay, hasLoggedWearForDate, isFastPathEligible, buildUnchangedWearItems, roleForLabel } from '../week-wear-confirmation';
import { listWearEventsForDate, undoWearEvent } from '../wear-service';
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
async function seedWeekPlanItem(db: ReturnType<typeof createTestDb>, id: string, dayKey: string) {
  const now = new Date();
  return upsertWeekPlanItemForDay(
    { id, dayKey, dayLabel: 'Thursday', source: 'create-a-look', requestId: 'req-1', input: {}, recommendation: {}, assignedAt: now, deletedAt: null },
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
    expect(await hasLoggedWearForDate('2026-12-12', db)).toBe(false);

    const second = await confirmPlannedDay({ dayKey: '2026-12-12', outfitLabel: 'Grey Suit Look', items }, db);
    expect(second.id).toBe(first.id);
    expect(second.deletedAt).toBeNull();
  });
});

describe('hasLoggedWearForDate', () => {
  it('false for a date with no planned event; true once one is logged', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    await seedWeekPlanItem(db, 'row-id-A', '2026-12-13');
    expect(await hasLoggedWearForDate('2026-12-13', db)).toBe(false);
    await confirmPlannedDay({ dayKey: '2026-12-13', outfitLabel: 'Grey Suit Look', items: [{ closetItemId: suit.id, role: 'key-piece', wasPlanned: true }] }, db);
    expect(await hasLoggedWearForDate('2026-12-13', db)).toBe(true);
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

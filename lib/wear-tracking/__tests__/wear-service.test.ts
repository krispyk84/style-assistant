import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from '../../db/__tests__/test-db';
import { createClosetItem, getClosetItemById } from '../../db/repositories/closet-items.repository';
import { upsertWeekPlanItemForDay, getWeekPlanItemByDayKey } from '../../db/repositories/week-plan-items.repository';
import {
  logWearEvent,
  listWearEventsForDate,
  getGarmentWearCounter,
  undoWearEvent,
  correctWearEvent,
  UnresolvedGarmentIdentityError,
  FutureWearDateError,
} from '../wear-service';
import { randomUuid } from '@/lib/uuid';

// Local-time construction, deliberately not `new Date('2026-12-15')` — an
// ISO date-only string parses as UTC midnight, which reads back as the
// PREVIOUS day via Date's local getters in a negative-UTC-offset
// timezone, exactly the bug class lib/week-days.ts's own header comment
// (and CLAUDE.md's Week section) warns about. `getLocalDayKey`/
// `validateWornDate` both operate on local components, so the fixture's
// "now" must be constructed the same way to compare correctly.
const TEST_NOW = new Date(2026, 11, 15);

// ── Why this file exists ─────────────────────────────────────────────────────
// Project Rotation Package 2 — acceptance-gate coverage for requirements
// the pre-written wear-service.rotation-r0.test.ts fixture (now active,
// see that file) doesn't itself exercise: the future-date cutoff and
// unresolved-garment-identity rejections from the R0 approval doc's
// "Wear confirmation interaction amendment" and approved decision #5,
// accidental-duplicate-submission prevention, multiple legitimate
// wear events on one date, and planned-outfit/illustration
// non-mutation. Real `wear-tracking/wear-service.ts`, not a stand-in.

async function seedItem(db: TestDb, overrides: { id?: string; title?: string } = {}) {
  const now = new Date();
  return createClosetItem({ id: overrides.id ?? `item-${randomUuid()}`, title: overrides.title ?? 'Navy Blazer', category: 'Blazer', savedAt: now, createdAt: now, updatedAt: now } as never, db);
}

async function seedPlan(db: TestDb, dayKey: string) {
  const now = new Date();
  const created = await upsertWeekPlanItemForDay(
    { id: `plan-${randomUuid()}`, dayKey, dayLabel: dayKey, source: 'create-a-look', requestId: `req-${randomUuid()}`, input: { foo: 'bar' }, recommendation: { pieces: ['navy blazer'] }, assignedAt: now },
    db,
  );
  return created;
}

describe('wear-service — validation gates', () => {
  it('rejects a future worn date (approved decision #5 — no arbitrary historical cutoff, but never the future)', async () => {
    const db: TestDb = createTestDb();
    const item = await seedItem(db);
    const tomorrow = '2099-01-01';
    await expect(
      logWearEvent({ sourceType: 'ad-hoc', wornDate: tomorrow, outfitLabel: 'Too-soon look', items: [{ closetItemId: item.id, wasPlanned: false }] }, db, TEST_NOW),
    ).rejects.toThrow(FutureWearDateError);
  });

  it('accepts today and any past date, including a deliberately old historical correction date', async () => {
    const db: TestDb = createTestDb();
    const item = await seedItem(db);
    const now = TEST_NOW;
    await expect(logWearEvent({ sourceType: 'ad-hoc', wornDate: '2026-12-15', outfitLabel: 'Today', items: [{ closetItemId: item.id, wasPlanned: false }] }, db, now)).resolves.toBeTruthy();
    await expect(logWearEvent({ sourceType: 'ad-hoc', wornDate: '2020-01-01', outfitLabel: 'Ancient history', items: [{ closetItemId: item.id, wasPlanned: false }] }, db, now)).resolves.toBeTruthy();
  });

  it('rejects an item with no resolved closetItemId — the one-tap/fast path must never be offered an unresolved garment', async () => {
    const db: TestDb = createTestDb();
    await expect(
      logWearEvent({ sourceType: 'ad-hoc', wornDate: '2026-12-01', outfitLabel: 'Ambiguous look', items: [{ closetItemId: '' as unknown as string, wasPlanned: false }] }, db, TEST_NOW),
    ).rejects.toThrow(UnresolvedGarmentIdentityError);
  });

  it('rejects an empty item list', async () => {
    const db: TestDb = createTestDb();
    await expect(logWearEvent({ sourceType: 'ad-hoc', wornDate: '2026-12-01', outfitLabel: 'Nothing worn?', items: [] }, db, TEST_NOW)).rejects.toThrow();
  });
});

describe('wear-service — duplicate-submission and multi-outfit-per-day behavior', () => {
  it('a double-tap of the fast-path confirm (same planned day, same input) is idempotent — one row, counter incremented once', async () => {
    const db: TestDb = createTestDb();
    const item = await seedItem(db);
    const plan = await seedPlan(db, '2026-12-10');
    const now = TEST_NOW;
    const input = { sourceType: 'planned' as const, sourceWeekPlanItemId: plan.id, wornDate: '2026-12-10', outfitLabel: 'Office look', items: [{ closetItemId: item.id, wasPlanned: true }] };

    const first = await logWearEvent(input, db, now);
    const second = await logWearEvent(input, db, now); // simulated accidental double-tap
    expect(second.id).toBe(first.id);
    expect(await listWearEventsForDate('2026-12-10', db)).toHaveLength(1);
    expect(await getGarmentWearCounter(item.id, db)).toBe(1); // not 2 — the duplicate tap never double-counts
  });

  it('multiple legitimate outfits worn the same day each count toward wear history independently', async () => {
    const db: TestDb = createTestDb();
    const blazer = await seedItem(db, { title: 'Navy Blazer' });
    const gymKit = await seedItem(db, { title: 'Gym Kit' });
    const now = TEST_NOW;
    await logWearEvent({ sourceType: 'ad-hoc', wornDate: '2026-12-11', outfitLabel: 'Morning gym', items: [{ closetItemId: gymKit.id, wasPlanned: false }] }, db, now);
    await logWearEvent({ sourceType: 'ad-hoc', wornDate: '2026-12-11', outfitLabel: 'Office in the afternoon', items: [{ closetItemId: blazer.id, wasPlanned: false }] }, db, now);

    const events = await listWearEventsForDate('2026-12-11', db);
    expect(events).toHaveLength(2);
    expect(await getGarmentWearCounter(gymKit.id, db)).toBe(1);
    expect(await getGarmentWearCounter(blazer.id, db)).toBe(1);
  });
});

describe('wear-service — planned outfit / illustration preservation', () => {
  it('confirming (or correcting) a wear event never mutates the source week_plan_items row', async () => {
    const db: TestDb = createTestDb();
    const item = await seedItem(db);
    const substitute = await seedItem(db, { title: 'Grey Trousers' });
    const plan = await seedPlan(db, '2026-12-12');
    const now = TEST_NOW;

    await logWearEvent({ sourceType: 'planned', sourceWeekPlanItemId: plan.id, wornDate: '2026-12-12', outfitLabel: 'Office look', items: [{ closetItemId: item.id, wasPlanned: true }] }, db, now);
    const afterLog = await getWeekPlanItemByDayKey('2026-12-12', db);
    expect(afterLog).toEqual(plan); // byte-for-byte unchanged — recommendation/input/assignedAt all identical

    const event = await logWearEvent({ sourceType: 'planned', sourceWeekPlanItemId: plan.id, wornDate: '2026-12-12', outfitLabel: 'Office look', items: [{ closetItemId: item.id, wasPlanned: true }] }, db, now);
    await correctWearEvent(event.id, { items: [{ closetItemId: substitute.id, wasPlanned: false }] }, db);
    const afterCorrection = await getWeekPlanItemByDayKey('2026-12-12', db);
    expect(afterCorrection).toEqual(plan); // still unchanged after a correction, not just after the first confirm
  });

  it('undo reverses the wear counter and leaves the garment record otherwise untouched', async () => {
    const db: TestDb = createTestDb();
    const item = await seedItem(db);
    const now = TEST_NOW;
    const event = await logWearEvent({ sourceType: 'ad-hoc', wornDate: '2026-12-01', outfitLabel: 'Quick undo test', items: [{ closetItemId: item.id, wasPlanned: false }] }, db, now);
    expect(await getGarmentWearCounter(item.id, db)).toBe(1);

    await undoWearEvent(event.id, db);
    expect(await getGarmentWearCounter(item.id, db)).toBe(0);
    const garment = await getClosetItemById(item.id, db);
    expect(garment?.title).toBe('Navy Blazer'); // undo touches only the wear projection, nothing else on the garment row

    // Undoing an already-undone event is a silent no-op, never an error.
    await expect(undoWearEvent(event.id, db)).resolves.toBeUndefined();
    await expect(undoWearEvent('nonexistent-event-id', db)).resolves.toBeUndefined();
  });
});

import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from './test-db';
import {
  getWeekPlanItems,
  getWeekPlanItemsBySource,
  getWeekPlanItemByDayKey,
  upsertWeekPlanItemForDay,
  removeWeekPlanItemByDayKey,
} from '../repositories/week-plan-items.repository';

function freshItem(overrides: Partial<Parameters<typeof upsertWeekPlanItemForDay>[0]> = {}) {
  const now = new Date();
  return {
    id: overrides.id ?? `item-${Math.random().toString(36).slice(2)}`,
    dayKey: '2026-01-01',
    dayLabel: 'Thursday, Jan 1',
    source: 'create-a-look',
    requestId: 'request-123',
    input: { anchorItemDescription: 'navy blazer' },
    recommendation: { tier: 'smart-casual', title: 'Example' },
    assignedAt: now,
    ...overrides,
  };
}

describe('week-plan-items.repository', () => {
  it('creates and reads a week-plan item, round-tripping JSON columns', async () => {
    const db: TestDb = createTestDb();
    const created = await upsertWeekPlanItemForDay(freshItem(), db);
    const fetched = await getWeekPlanItemByDayKey(created.dayKey, db);
    expect(fetched?.recommendation).toEqual({ tier: 'smart-casual', title: 'Example' });
  });

  it('getWeekPlanItemsBySource only returns rows for that generation surface', async () => {
    const db: TestDb = createTestDb();
    await upsertWeekPlanItemForDay(freshItem({ dayKey: '2026-01-01', source: 'create-a-look' }), db);
    await upsertWeekPlanItemForDay(freshItem({ dayKey: '2026-01-02', source: 'closet-only' }), db);
    expect((await getWeekPlanItemsBySource('create-a-look', db)).map((i) => i.dayKey)).toEqual(['2026-01-01']);
    expect((await getWeekPlanItemsBySource('closet-only', db)).map((i) => i.dayKey)).toEqual(['2026-01-02']);
  });

  describe('upsertWeekPlanItemForDay', () => {
    it('replaces whatever was previously assigned to that day, even under a different id/source', async () => {
      const db: TestDb = createTestDb();
      await upsertWeekPlanItemForDay(freshItem({ id: 'first', dayKey: '2026-01-01', source: 'create-a-look', recommendation: { tier: 'casual', title: 'First' } }), db);
      await upsertWeekPlanItemForDay(freshItem({ id: 'second', dayKey: '2026-01-01', source: 'closet-only', recommendation: { tier: 'casual', title: 'Second' } }), db);

      const all = await getWeekPlanItems(db);
      expect(all).toHaveLength(1);
      expect(all[0]!.id).toBe('second');
      expect(all[0]!.recommendation).toEqual({ tier: 'casual', title: 'Second' });
    });

    it('does not disturb a different day\'s assignment', async () => {
      const db: TestDb = createTestDb();
      await upsertWeekPlanItemForDay(freshItem({ dayKey: '2026-01-01' }), db);
      await upsertWeekPlanItemForDay(freshItem({ dayKey: '2026-01-02' }), db);
      expect((await getWeekPlanItems(db)).map((i) => i.dayKey).sort()).toEqual(['2026-01-01', '2026-01-02']);
    });
  });

  it('removeWeekPlanItemByDayKey hard-deletes so the same day can be reassigned afterward without a unique-index conflict', async () => {
    const db: TestDb = createTestDb();
    await upsertWeekPlanItemForDay(freshItem({ dayKey: '2026-01-01' }), db);
    await removeWeekPlanItemByDayKey('2026-01-01', db);
    expect(await getWeekPlanItemByDayKey('2026-01-01', db)).toBeNull();

    // Re-assigning the same day afterward must not throw a unique-constraint error.
    await expect(upsertWeekPlanItemForDay(freshItem({ dayKey: '2026-01-01' }), db)).resolves.toBeDefined();
  });
});

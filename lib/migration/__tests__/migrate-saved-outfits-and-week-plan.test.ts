import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from '../../db/__tests__/test-db';
import { migrateSavedOutfits } from '../migrate-saved-outfits';
import { migrateWeekPlan } from '../migrate-week-plan';
import { getSavedOutfitById } from '../../db/repositories/saved-outfits.repository';
import { getWeekPlanItemByDayKey, upsertWeekPlanItemForDay } from '../../db/repositories/week-plan-items.repository';
import type { SavedOutfit } from '@/types/style';
import type { WeekPlannedOutfit } from '@/types/style';

function baseSavedOutfit(overrides: Partial<SavedOutfit> = {}): SavedOutfit {
  return {
    id: overrides.id ?? `req-${Math.random().toString(36).slice(2)}:smart-casual`,
    requestId: 'req-1',
    savedAt: new Date(2024, 0, 1).toISOString(),
    input: { anchorItemDescription: 'navy blazer' } as never,
    recommendation: { tier: 'smart-casual', title: 'Example' } as never,
    ...overrides,
  };
}

function baseWeekItem(overrides: Partial<WeekPlannedOutfit> = {}): WeekPlannedOutfit {
  return {
    dayKey: overrides.dayKey ?? '2026-01-01',
    dayLabel: 'Thursday, Jan 1',
    requestId: 'req-1',
    assignedAt: new Date(2024, 0, 1).toISOString(),
    input: { anchorItemDescription: 'navy blazer' } as never,
    recommendation: { tier: 'smart-casual', title: 'Example' } as never,
    ...overrides,
  };
}

describe('migrateSavedOutfits', () => {
  it('migrates a new saved outfit as source=create-a-look, no image download needed', async () => {
    const db: TestDb = createTestDb();
    const result = await migrateSavedOutfits([baseSavedOutfit({ id: 'a' })], db);
    expect(result.migrated).toBe(1);
    const stored = await getSavedOutfitById('a', db);
    expect(stored?.source).toBe('create-a-look');
    expect(stored?.recommendation).toEqual({ tier: 'smart-casual', title: 'Example' });
  });

  it('is idempotent: an id already present locally is left untouched', async () => {
    const db: TestDb = createTestDb();
    await migrateSavedOutfits([baseSavedOutfit({ id: 'a' })], db);
    const second = await migrateSavedOutfits([baseSavedOutfit({ id: 'a' })], db);
    expect(second.alreadyPresent).toBe(1);
    expect(second.migrated).toBe(0);
  });
});

describe('migrateWeekPlan', () => {
  it('migrates a new week-plan item as source=create-a-look', async () => {
    const db: TestDb = createTestDb();
    const result = await migrateWeekPlan([baseWeekItem({ dayKey: '2026-01-01' })], db);
    expect(result.migrated).toBe(1);
    const stored = await getWeekPlanItemByDayKey('2026-01-01', db);
    expect(stored?.source).toBe('create-a-look');
  });

  it('never replaces a day already occupied locally, regardless of which source holds it', async () => {
    const db: TestDb = createTestDb();
    await upsertWeekPlanItemForDay(
      { id: 'local-1', dayKey: '2026-01-01', dayLabel: 'Thu', source: 'closet-only', requestId: 'outfit-1', input: { formality: 'casual' }, recommendation: {}, assignedAt: new Date(), deletedAt: null },
      db,
    );

    const result = await migrateWeekPlan([baseWeekItem({ dayKey: '2026-01-01' })], db);
    expect(result.alreadyPresent).toBe(1);
    expect(result.migrated).toBe(0);

    // The pre-existing local row must survive untouched.
    const stored = await getWeekPlanItemByDayKey('2026-01-01', db);
    expect(stored?.id).toBe('local-1');
    expect(stored?.source).toBe('closet-only');
  });
});

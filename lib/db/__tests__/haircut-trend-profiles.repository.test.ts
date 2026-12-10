import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from './test-db';
import {
  findCurrentHaircutTrendProfile,
  findMostRecentValidHaircutTrendProfile,
  createValidHaircutTrendProfile,
  createInvalidHaircutTrendProfile,
} from '../repositories/haircut-trend-profiles.repository';
import type { HaircutTrendProfileResponse } from '@/domain/haircut/haircut-trends.schemas';

const KEY = { season: 'winter', year: 2026, fashionGender: 'menswear' as const, hemisphere: 'northern' as const };

function fakeProfile(overrides: Partial<HaircutTrendProfileResponse> = {}): HaircutTrendProfileResponse {
  return {
    season: 'winter',
    year: 2026,
    region: 'North America',
    generatedAt: new Date().toISOString(),
    styles: [] as never,
    ...overrides,
  };
}

describe('haircut-trend-profiles.repository', () => {
  it('creates a valid profile and finds it as current', async () => {
    const db: TestDb = createTestDb();
    await createValidHaircutTrendProfile(KEY, 'North America', fakeProfile(), db);
    const found = await findCurrentHaircutTrendProfile(KEY, db);
    expect(found?.status).toBe('valid');
  });

  it('upserts in place on a second valid generation for the same key', async () => {
    const db: TestDb = createTestDb();
    await createValidHaircutTrendProfile(KEY, 'North America', fakeProfile({ region: 'North America' }), db);
    await createValidHaircutTrendProfile(KEY, 'Europe', fakeProfile({ region: 'Europe' }), db);

    const found = await findCurrentHaircutTrendProfile(KEY, db);
    expect(found?.region).toBe('Europe');
  });

  it('createInvalid never overwrites an already-valid profile', async () => {
    const db: TestDb = createTestDb();
    await createValidHaircutTrendProfile(KEY, 'North America', fakeProfile(), db);
    await createInvalidHaircutTrendProfile(KEY, 'North America', 'bad response', { styles: 'not an array' }, db);

    const found = await findCurrentHaircutTrendProfile(KEY, db);
    expect(found?.status).toBe('valid');
  });

  it('findMostRecentValid falls back across seasons when the current one has no profile', async () => {
    const db: TestDb = createTestDb();
    await createValidHaircutTrendProfile({ ...KEY, season: 'fall', year: 2025 }, null, fakeProfile({ season: 'fall', year: 2025 }), db);

    expect(await findCurrentHaircutTrendProfile(KEY, db)).toBeNull();
    const stale = await findMostRecentValidHaircutTrendProfile('menswear', 'northern', db);
    expect(stale?.season).toBe('fall');
  });
});

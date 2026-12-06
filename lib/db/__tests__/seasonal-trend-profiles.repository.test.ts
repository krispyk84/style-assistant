import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from './test-db';
import {
  findCurrentSeasonalTrendProfile,
  findMostRecentValidSeasonalTrendProfile,
  createValidSeasonalTrendProfile,
  createInvalidSeasonalTrendProfile,
} from '../repositories/seasonal-trend-profiles.repository';
import type { SeasonalTrendProfileResponse } from '@/domain/seasonal/seasonal-trends.schemas';

const KEY = { season: 'winter', year: 2026, fashionGender: 'menswear' as const, hemisphere: 'northern' as const };

function fakeProfile(overrides: Partial<SeasonalTrendProfileResponse> = {}): SeasonalTrendProfileResponse {
  return {
    season: 'winter',
    year: 2026,
    fashionGender: 'menswear',
    region: 'North America',
    generatedAt: new Date().toISOString(),
    business: [] as never,
    smartCasual: [] as never,
    casual: [] as never,
    ...overrides,
  };
}

describe('seasonal-trend-profiles.repository', () => {
  it('creates a valid profile and finds it as current', async () => {
    const db: TestDb = createTestDb();
    await createValidSeasonalTrendProfile(KEY, 'North America', fakeProfile(), db);
    const found = await findCurrentSeasonalTrendProfile(KEY, db);
    expect(found?.status).toBe('valid');
  });

  it('upserts in place on a second valid generation for the same key, instead of conflicting', async () => {
    const db: TestDb = createTestDb();
    await createValidSeasonalTrendProfile(KEY, 'North America', fakeProfile({ region: 'North America' }), db);
    await createValidSeasonalTrendProfile(KEY, 'Europe', fakeProfile({ region: 'Europe' }), db);

    const found = await findCurrentSeasonalTrendProfile(KEY, db);
    expect(found?.region).toBe('Europe');
  });

  it('createInvalid never overwrites an already-valid profile', async () => {
    const db: TestDb = createTestDb();
    await createValidSeasonalTrendProfile(KEY, 'North America', fakeProfile(), db);
    await createInvalidSeasonalTrendProfile(KEY, 'North America', 'bad response', { business: 'not an array' }, db);

    const found = await findCurrentSeasonalTrendProfile(KEY, db);
    expect(found?.status).toBe('valid');
  });

  it('findMostRecentValid falls back across seasons when the current one has no profile', async () => {
    const db: TestDb = createTestDb();
    await createValidSeasonalTrendProfile({ ...KEY, season: 'fall', year: 2025 }, null, fakeProfile({ season: 'fall', year: 2025 }), db);

    expect(await findCurrentSeasonalTrendProfile(KEY, db)).toBeNull();
    const stale = await findMostRecentValidSeasonalTrendProfile('menswear', 'northern', db);
    expect(stale?.season).toBe('fall');
  });
});

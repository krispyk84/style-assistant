import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from './test-db';
import {
  findCurrentSeasonalColorPalette,
  findMostRecentValidSeasonalColorPalette,
  createValidSeasonalColorPalette,
  createInvalidSeasonalColorPalette,
} from '../repositories/seasonal-color-palettes.repository';
import type { SeasonalColorPaletteResponse } from '@/domain/seasonal-colors/seasonal-colors.schemas';

const KEY = { season: 'winter', year: 2026, fashionGender: 'menswear' as const, hemisphere: 'northern' as const };

function fakePalette(overrides: Partial<SeasonalColorPaletteResponse> = {}): SeasonalColorPaletteResponse {
  return {
    season: 'winter',
    year: 2026,
    fashionGender: 'menswear',
    region: 'North America',
    generatedAt: new Date().toISOString(),
    colors: [] as never,
    ...overrides,
  };
}

describe('seasonal-color-palettes.repository', () => {
  it('creates a valid palette and finds it as current', async () => {
    const db: TestDb = createTestDb();
    await createValidSeasonalColorPalette(KEY, 'North America', fakePalette(), db);
    const found = await findCurrentSeasonalColorPalette(KEY, db);
    expect(found?.status).toBe('valid');
  });

  it('upserts in place on a second valid generation for the same key', async () => {
    const db: TestDb = createTestDb();
    await createValidSeasonalColorPalette(KEY, 'North America', fakePalette({ region: 'North America' }), db);
    await createValidSeasonalColorPalette(KEY, 'Europe', fakePalette({ region: 'Europe' }), db);

    const found = await findCurrentSeasonalColorPalette(KEY, db);
    expect(found?.region).toBe('Europe');
  });

  it('createInvalid never overwrites an already-valid palette', async () => {
    const db: TestDb = createTestDb();
    await createValidSeasonalColorPalette(KEY, 'North America', fakePalette(), db);
    await createInvalidSeasonalColorPalette(KEY, 'North America', 'bad response', { colors: 'not an array' }, db);

    const found = await findCurrentSeasonalColorPalette(KEY, db);
    expect(found?.status).toBe('valid');
  });

  it('findMostRecentValid falls back across seasons when the current one has no palette', async () => {
    const db: TestDb = createTestDb();
    await createValidSeasonalColorPalette({ ...KEY, season: 'fall', year: 2025 }, null, fakePalette({ season: 'fall', year: 2025 }), db);

    expect(await findCurrentSeasonalColorPalette(KEY, db)).toBeNull();
    const stale = await findMostRecentValidSeasonalColorPalette('menswear', 'northern', db);
    expect(stale?.season).toBe('fall');
  });
});

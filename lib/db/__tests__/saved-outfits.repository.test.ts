import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from './test-db';
import {
  getSavedOutfits,
  getSavedOutfitById,
  getSavedOutfitsBySource,
  createSavedOutfit,
  softDeleteSavedOutfit,
  upsertSavedOutfit,
} from '../repositories/saved-outfits.repository';

function freshOutfit(overrides: Partial<Parameters<typeof createSavedOutfit>[0]> = {}) {
  const now = new Date();
  return {
    id: overrides.id ?? `outfit-${Math.random().toString(36).slice(2)}`,
    requestId: 'request-123',
    source: 'create-a-look',
    input: { anchorItemDescription: 'navy blazer' },
    recommendation: { tier: 'smart-casual', title: 'Example' },
    savedAt: now,
    ...overrides,
  };
}

describe('saved-outfits.repository', () => {
  it('creates and reads a saved outfit, round-tripping JSON columns', async () => {
    const db: TestDb = createTestDb();
    const created = await createSavedOutfit(freshOutfit(), db);

    const fetched = await getSavedOutfitById(created.id, db);
    expect(fetched?.recommendation).toEqual({ tier: 'smart-casual', title: 'Example' });
    expect(fetched?.input).toEqual({ anchorItemDescription: 'navy blazer' });
  });

  it('excludes soft-deleted outfits from the list, newest saved first', async () => {
    const db: TestDb = createTestDb();
    await createSavedOutfit(freshOutfit({ id: 'old', savedAt: new Date(2020, 0, 1) }), db);
    await createSavedOutfit(freshOutfit({ id: 'new', savedAt: new Date(2024, 0, 1) }), db);
    await softDeleteSavedOutfit('old', db);

    const list = await getSavedOutfits(db);
    expect(list.map((o) => o.id)).toEqual(['new']);
  });

  it('a soft-deleted outfit is still fetchable by id as null, not an error', async () => {
    const db: TestDb = createTestDb();
    const created = await createSavedOutfit(freshOutfit(), db);
    await softDeleteSavedOutfit(created.id, db);
    expect(await getSavedOutfitById(created.id, db)).toBeNull();
  });

  it('getSavedOutfitsBySource only returns rows for that generation surface', async () => {
    const db: TestDb = createTestDb();
    await createSavedOutfit(freshOutfit({ id: 'a', source: 'create-a-look' }), db);
    await createSavedOutfit(freshOutfit({ id: 'b', source: 'closet-only' }), db);
    expect((await getSavedOutfitsBySource('create-a-look', db)).map((o) => o.id)).toEqual(['a']);
    expect((await getSavedOutfitsBySource('closet-only', db)).map((o) => o.id)).toEqual(['b']);
  });

  describe('upsertSavedOutfit', () => {
    it('inserts a new row when the id does not exist yet', async () => {
      const db: TestDb = createTestDb();
      await upsertSavedOutfit(freshOutfit({ id: 'new-id' }), db);
      expect(await getSavedOutfitById('new-id', db)).not.toBeNull();
    });

    it('replaces the existing row\'s content when the id already exists', async () => {
      const db: TestDb = createTestDb();
      await upsertSavedOutfit(freshOutfit({ id: 'x', recommendation: { tier: 'casual', title: 'First' } }), db);
      await upsertSavedOutfit(freshOutfit({ id: 'x', recommendation: { tier: 'casual', title: 'Second' } }), db);

      const rows = await getSavedOutfits(db);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.recommendation).toEqual({ tier: 'casual', title: 'Second' });
    });

    it('resurrects a soft-deleted row when the same id is saved again, clearing the tombstone', async () => {
      const db: TestDb = createTestDb();
      await upsertSavedOutfit(freshOutfit({ id: 'x' }), db);
      await softDeleteSavedOutfit('x', db);
      expect(await getSavedOutfitById('x', db)).toBeNull();

      await upsertSavedOutfit(freshOutfit({ id: 'x' }), db);
      expect(await getSavedOutfitById('x', db)).not.toBeNull();
    });
  });
});

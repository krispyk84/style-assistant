import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from './test-db';
import {
  findFragranceByCanonicalKey,
  findFragranceById,
  createFragrance,
  searchFragranceCatalog,
  createUserFragrance,
  getUserFragrance,
  listUserFragrances,
  updateUserFragrance,
  deleteUserFragrance,
  findExistingOwnership,
} from '../repositories/fragrances.repository';

function freshFragrance(overrides: Partial<Parameters<typeof createFragrance>[0]> = {}) {
  const now = new Date();
  return {
    id: overrides.id ?? `frag-${Math.random().toString(36).slice(2)}`,
    brand: 'Creed',
    name: 'Aventus',
    normalizedBrand: 'creed',
    normalizedName: 'aventus',
    canonicalKey: `creed::aventus::unknown-${Math.random()}`,
    profileSource: 'manual' as const,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('fragrances.repository', () => {
  it('creates and finds a fragrance by canonical key', async () => {
    const db: TestDb = createTestDb();
    await createFragrance(freshFragrance({ canonicalKey: 'creed::aventus::unknown' }), db);
    const found = await findFragranceByCanonicalKey('creed::aventus::unknown', db);
    expect(found?.brand).toBe('Creed');
  });

  it('searchFragranceCatalog matches brand or name case-insensitively', async () => {
    const db: TestDb = createTestDb();
    await createFragrance(freshFragrance({ brand: 'Tom Ford', name: 'Oud Wood', canonicalKey: 'tf::ow::unknown' }), db);
    await createFragrance(freshFragrance({ brand: 'Dior', name: 'Sauvage', canonicalKey: 'dior::sauvage::unknown' }), db);
    const results = await searchFragranceCatalog('oud', db);
    expect(results).toHaveLength(1);
    expect(results[0]!.brand).toBe('Tom Ford');
  });

  describe('user fragrance ownership', () => {
    it('creates a user fragrance and attaches its catalog entry', async () => {
      const db: TestDb = createTestDb();
      const fragrance = await createFragrance(freshFragrance(), db);
      const now = new Date();
      const owned = await createUserFragrance(
        { id: 'uf-1', fragranceId: fragrance.id, isSignature: true, createdAt: now, updatedAt: now },
        db,
      );
      expect(owned.fragrance.name).toBe('Aventus');
      expect(owned.isSignature).toBe(true);
    });

    it('findExistingOwnership detects a fragrance already owned, independent of lookup order', async () => {
      const db: TestDb = createTestDb();
      const fragrance = await createFragrance(freshFragrance(), db);
      const now = new Date();
      await createUserFragrance({ id: 'uf-1', fragranceId: fragrance.id, createdAt: now, updatedAt: now }, db);

      expect(await findExistingOwnership(fragrance.id, db)).not.toBeNull();
      expect(await findExistingOwnership('some-other-fragrance-id', db)).toBeNull();
    });

    it('listUserFragrances returns every owned row with its catalog entry attached', async () => {
      const db: TestDb = createTestDb();
      const a = await createFragrance(freshFragrance({ canonicalKey: 'a' }), db);
      const b = await createFragrance(freshFragrance({ brand: 'Dior', canonicalKey: 'b' }), db);
      const now = new Date();
      await createUserFragrance({ id: 'uf-a', fragranceId: a.id, createdAt: now, updatedAt: now }, db);
      await createUserFragrance({ id: 'uf-b', fragranceId: b.id, createdAt: now, updatedAt: now }, db);

      const owned = await listUserFragrances(db);
      expect(owned).toHaveLength(2);
      expect(owned.map((o) => o.fragrance.brand).sort()).toEqual(['Creed', 'Dior']);
    });

    it('updateUserFragrance merges fields without disturbing the catalog row', async () => {
      const db: TestDb = createTestDb();
      const fragrance = await createFragrance(freshFragrance(), db);
      const now = new Date();
      await createUserFragrance({ id: 'uf-1', fragranceId: fragrance.id, userNotes: 'original', createdAt: now, updatedAt: now }, db);

      await updateUserFragrance('uf-1', { userNotes: 'updated', isSignature: true }, db);
      const updated = await getUserFragrance('uf-1', db);
      expect(updated?.userNotes).toBe('updated');
      expect(updated?.isSignature).toBe(true);
      expect(updated?.fragrance.brand).toBe('Creed');
    });

    it('deleteUserFragrance removes only the ownership row, never the shared catalog entry', async () => {
      const db: TestDb = createTestDb();
      const fragrance = await createFragrance(freshFragrance(), db);
      const now = new Date();
      await createUserFragrance({ id: 'uf-1', fragranceId: fragrance.id, createdAt: now, updatedAt: now }, db);

      expect(await deleteUserFragrance('uf-1', db)).toBe(true);
      expect(await getUserFragrance('uf-1', db)).toBeNull();
      expect(await findFragranceById(fragrance.id, db)).not.toBeNull();
    });
  });
});

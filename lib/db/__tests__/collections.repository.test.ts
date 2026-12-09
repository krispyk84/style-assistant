import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from './test-db';
import {
  getWardrobeCollections,
  getWardrobeCollectionById,
  createWardrobeCollection,
  updateWardrobeCollection,
  softDeleteWardrobeCollection,
  getWardrobeCollectionItemIds,
  getWardrobeCollectionsForItem,
  addWardrobeCollectionMembers,
  removeWardrobeCollectionMembers,
  getWardrobeCollectionMemberCounts,
} from '../repositories/collections.repository';
import { createClosetItem, getClosetItemById } from '../repositories/closet-items.repository';

// ── Why this file exists ─────────────────────────────────────────────────────
// C01 — Wardrobes (Collections). Migration 0005 adds the `collections` +
// `collection_memberships` tables. These tests pin the round-trip through
// the real migrated SQLite engine (createTestDb runs the generated
// migration SQL) and the membership invariants the feature rests on:
// deleting a wardrobe never deletes garments; removing an item from a
// wardrobe never deletes the item; one garment can belong to several
// wardrobes; duplicate membership is impossible.

function freshWardrobe(overrides: { id?: string; name?: string; description?: string | null } = {}) {
  const now = new Date();
  return {
    id: overrides.id ?? `wardrobe-${Math.random().toString(36).slice(2)}`,
    name: overrides.name ?? 'Business wardrobe',
    description: overrides.description ?? null,
    createdAt: now,
    updatedAt: now,
  };
}

function freshItem(overrides: { id?: string; title?: string } = {}) {
  const now = new Date();
  return {
    id: overrides.id ?? `item-${Math.random().toString(36).slice(2)}`,
    title: overrides.title ?? 'Navy blazer',
    category: 'Blazer',
    savedAt: now,
    createdAt: now,
    updatedAt: now,
  };
}

async function seedItem(db: TestDb, overrides: { id?: string; title?: string } = {}) {
  return createClosetItem(freshItem(overrides), db);
}

describe('wardrobe collections (migration 0005)', () => {
  it('creates and reads back a wardrobe', async () => {
    const db: TestDb = createTestDb();
    const created = await createWardrobeCollection(freshWardrobe({ name: 'Business wardrobe' }), db);
    expect(created.name).toBe('Business wardrobe');
    expect(created.description).toBeNull();

    const fetched = await getWardrobeCollectionById(created.id, db);
    expect(fetched?.id).toBe(created.id);
    expect((await getWardrobeCollections(db)).map((w) => w.id)).toContain(created.id);
  });

  it('renames a wardrobe and updates updatedAt', async () => {
    const db: TestDb = createTestDb();
    const created = await createWardrobeCollection(freshWardrobe({ name: 'Work' }), db);
    const renamed = await updateWardrobeCollection(created.id, { name: 'Business wardrobe' }, db);
    expect(renamed?.name).toBe('Business wardrobe');
    expect((await getWardrobeCollectionById(created.id, db))?.name).toBe('Business wardrobe');
  });

  it('adds members idempotently — duplicate membership is impossible', async () => {
    const db: TestDb = createTestDb();
    const wardrobe = await createWardrobeCollection(freshWardrobe(), db);
    const item = await seedItem(db);
    expect(await addWardrobeCollectionMembers(wardrobe.id, [item.id], db)).toBe(1);
    expect(await addWardrobeCollectionMembers(wardrobe.id, [item.id], db)).toBe(0);
    expect(await addWardrobeCollectionMembers(wardrobe.id, [item.id, item.id], db)).toBe(0);
    expect(await getWardrobeCollectionItemIds(wardrobe.id, db)).toEqual(new Set([item.id]));
  });

  it('one garment can belong to several wardrobes', async () => {
    const db: TestDb = createTestDb();
    const business = await createWardrobeCollection(freshWardrobe({ name: 'Business wardrobe' }), db);
    const evening = await createWardrobeCollection(freshWardrobe({ name: 'Evening wear' }), db);
    const item = await seedItem(db);
    await addWardrobeCollectionMembers(business.id, [item.id], db);
    await addWardrobeCollectionMembers(evening.id, [item.id], db);
    expect((await getWardrobeCollectionsForItem(item.id, db)).map((w) => w.id).sort()).toEqual(
      [business.id, evening.id].sort(),
    );
  });

  it('removing an item from a wardrobe keeps the garment', async () => {
    const db: TestDb = createTestDb();
    const wardrobe = await createWardrobeCollection(freshWardrobe(), db);
    const item = await seedItem(db);
    await addWardrobeCollectionMembers(wardrobe.id, [item.id], db);
    expect(await removeWardrobeCollectionMembers(wardrobe.id, [item.id], db)).toBe(1);
    expect(await getWardrobeCollectionItemIds(wardrobe.id, db)).toEqual(new Set());
    expect((await getClosetItemById(item.id, db))?.id).toBe(item.id);
  });

  it('deleting a wardrobe removes memberships but keeps the garments', async () => {
    const db: TestDb = createTestDb();
    const wardrobe = await createWardrobeCollection(freshWardrobe(), db);
    const item = await seedItem(db);
    await addWardrobeCollectionMembers(wardrobe.id, [item.id], db);
    await softDeleteWardrobeCollection(wardrobe.id, db);
    expect(await getWardrobeCollectionById(wardrobe.id, db)).toBeNull();
    expect(await getWardrobeCollections(db)).toEqual([]);
    expect(await getWardrobeCollectionItemIds(wardrobe.id, db)).toEqual(new Set());
    expect((await getClosetItemById(item.id, db))?.id).toBe(item.id);
  });

  it('member counts exclude empty wardrobes and deleted wardrobes', async () => {
    const db: TestDb = createTestDb();
    const business = await createWardrobeCollection(freshWardrobe({ name: 'Business wardrobe' }), db);
    const empty = await createWardrobeCollection(freshWardrobe({ name: 'Empty' }), db);
    const itemA = await seedItem(db, { title: 'Navy blazer' });
    const itemB = await seedItem(db, { title: 'Grey trousers' });
    await addWardrobeCollectionMembers(business.id, [itemA.id, itemB.id], db);
    const counts = await getWardrobeCollectionMemberCounts(db);
    expect(counts.get(business.id)).toBe(2);
    expect(counts.has(empty.id)).toBe(false);
    await softDeleteWardrobeCollection(business.id, db);
    expect((await getWardrobeCollectionMemberCounts(db)).has(business.id)).toBe(false);
  });

  it('membership reads return an empty set for an unknown wardrobe', async () => {
    const db: TestDb = createTestDb();
    expect(await getWardrobeCollectionItemIds('no-such-wardrobe', db)).toEqual(new Set());
  });
});

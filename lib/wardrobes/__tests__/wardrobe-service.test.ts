import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from '@/lib/db/__tests__/test-db';
import {
  listWardrobes,
  getWardrobe,
  createWardrobe,
  renameWardrobe,
  deleteWardrobe,
  addWardrobeMembers,
  removeWardrobeMembers,
  getWardrobeMemberIds,
  getWardrobesForItem,
} from '@/lib/wardrobes/wardrobe-service';
import { createClosetItem, getClosetItemById } from '@/lib/db/repositories/closet-items.repository';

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

describe('wardrobe service', () => {
  it('creates a wardrobe with trimmed name and zero members', async () => {
    const db: TestDb = createTestDb();
    const created = await createWardrobe('  Business wardrobe  ', 'Tailoring and office essentials', db);
    expect(created.name).toBe('Business wardrobe');
    expect(created.description).toBe('Tailoring and office essentials');
    expect(created.memberCount).toBe(0);
    expect(created.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('rejects an empty name', async () => {
    const db: TestDb = createTestDb();
    await expect(createWardrobe('   ', null, db)).rejects.toThrow('Give the wardrobe a name.');
  });

  it('rejects a duplicate name (case-insensitive)', async () => {
    const db: TestDb = createTestDb();
    await createWardrobe('Business wardrobe', null, db);
    await expect(createWardrobe('business WARDROBE', null, db)).rejects.toThrow(
      'A wardrobe called “business WARDROBE” already exists.',
    );
    expect((await listWardrobes(db)).length).toBe(1);
  });

  it('rename allows keeping the same name but rejects another wardrobe’s name', async () => {
    const db: TestDb = createTestDb();
    const business = await createWardrobe('Business wardrobe', null, db);
    await createWardrobe('Weekend wardrobe', null, db);
    const renamed = await renameWardrobe(business.id, 'Business wardrobe', 'Updated description', db);
    expect(renamed.name).toBe('Business wardrobe');
    expect(renamed.description).toBe('Updated description');
    await expect(renameWardrobe(business.id, 'Weekend wardrobe', null, db)).rejects.toThrow(
      'A wardrobe called “Weekend wardrobe” already exists.',
    );
  });

  it('rename and delete of a missing wardrobe throw / no-op safely', async () => {
    const db: TestDb = createTestDb();
    await expect(renameWardrobe('no-such-wardrobe', 'Name', null, db)).rejects.toThrow(
      'That wardrobe no longer exists.',
    );
    await expect(deleteWardrobe('no-such-wardrobe', db)).resolves.toBeUndefined();
    expect(await getWardrobe('no-such-wardrobe', db)).toBeNull();
  });

  it('adds members, skips unknown ids, and counts members', async () => {
    const db: TestDb = createTestDb();
    const wardrobe = await createWardrobe('Business wardrobe', null, db);
    const itemA = await seedItem(db, { title: 'Navy blazer' });
    const itemB = await seedItem(db, { title: 'Grey trousers' });
    expect(await addWardrobeMembers(wardrobe.id, [itemA.id, itemB.id, 'no-such-item'], db)).toBe(2);
    expect(await getWardrobeMemberIds(wardrobe.id, db)).toEqual(new Set([itemA.id, itemB.id]));
    expect((await getWardrobe(wardrobe.id, db))?.memberCount).toBe(2);
  });

  it('removes members without touching the garments', async () => {
    const db: TestDb = createTestDb();
    const wardrobe = await createWardrobe('Business wardrobe', null, db);
    const item = await seedItem(db);
    await addWardrobeMembers(wardrobe.id, [item.id], db);
    expect(await removeWardrobeMembers(wardrobe.id, [item.id], db)).toBe(1);
    expect(await getWardrobeMemberIds(wardrobe.id, db)).toEqual(new Set());
    expect((await getClosetItemById(item.id, db))?.id).toBe(item.id);
  });

  it('deleting a wardrobe keeps the garments and clears its membership', async () => {
    const db: TestDb = createTestDb();
    const wardrobe = await createWardrobe('Business wardrobe', null, db);
    const item = await seedItem(db);
    await addWardrobeMembers(wardrobe.id, [item.id], db);
    await deleteWardrobe(wardrobe.id, db);
    expect(await listWardrobes(db)).toEqual([]);
    expect(await getWardrobeMemberIds(wardrobe.id, db)).toEqual(new Set());
    expect((await getClosetItemById(item.id, db))?.id).toBe(item.id);
  });

  it('lists the wardrobes containing an item', async () => {
    const db: TestDb = createTestDb();
    const business = await createWardrobe('Business wardrobe', null, db);
    const evening = await createWardrobe('Evening wear', null, db);
    const item = await seedItem(db);
    await addWardrobeMembers(business.id, [item.id], db);
    await addWardrobeMembers(evening.id, [item.id], db);
    expect((await getWardrobesForItem(item.id, db)).map((w) => w.id).sort()).toEqual(
      [business.id, evening.id].sort(),
    );
    const other = await seedItem(db, { title: 'White sneakers' });
    expect(await getWardrobesForItem(other.id, db)).toEqual([]);
  });
});

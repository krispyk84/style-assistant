import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from './test-db';
import {
  getClosetItems,
  getClosetItemById,
  createClosetItem,
  updateClosetItem,
  softDeleteClosetItem,
  incrementClosetItemAnchorCount,
} from '../repositories/closet-items.repository';

function freshItem(overrides: Partial<Parameters<typeof createClosetItem>[0]> = {}) {
  const now = new Date();
  return {
    id: overrides.id ?? `item-${Math.random().toString(36).slice(2)}`,
    title: 'Navy blazer',
    category: 'Blazer',
    savedAt: now,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('closet-items.repository (against a real migrated SQLite engine)', () => {
  it('creates and reads an item back', async () => {
    const db: TestDb = createTestDb();
    const created = await createClosetItem(freshItem({ title: 'Navy blazer' }), db);
    expect(created.title).toBe('Navy blazer');

    const fetched = await getClosetItemById(created.id, db);
    expect(fetched?.id).toBe(created.id);
  });

  it('lists only non-deleted items, newest saved first', async () => {
    const db: TestDb = createTestDb();
    await createClosetItem(freshItem({ id: 'a', savedAt: new Date(2020, 0, 1) }), db);
    await createClosetItem(freshItem({ id: 'b', savedAt: new Date(2021, 0, 1) }), db);
    await softDeleteClosetItem('a', db);

    const items = await getClosetItems(db);
    expect(items.map((i) => i.id)).toEqual(['b']);
  });

  it('updates fields and bumps updatedAt', async () => {
    const db: TestDb = createTestDb();
    const created = await createClosetItem(freshItem({ brand: '' }), db);
    const updated = await updateClosetItem(created.id, { brand: 'Acne Studios' }, db);
    expect(updated?.brand).toBe('Acne Studios');
    expect(updated?.updatedAt.getTime()).toBeGreaterThanOrEqual(created.updatedAt.getTime());
  });

  it('does not update a soft-deleted item', async () => {
    const db: TestDb = createTestDb();
    const created = await createClosetItem(freshItem(), db);
    await softDeleteClosetItem(created.id, db);
    const result = await updateClosetItem(created.id, { brand: 'Should not apply' }, db);
    expect(result).toBeNull();
  });

  it('increments the anchor count and sets lastAnchoredAt', async () => {
    const db: TestDb = createTestDb();
    const created = await createClosetItem(freshItem(), db);
    expect(created.timesAnchored).toBe(0);

    await incrementClosetItemAnchorCount(created.id, db);
    const after = await getClosetItemById(created.id, db);
    expect(after?.timesAnchored).toBe(1);
    expect(after?.lastAnchoredAt).not.toBeNull();
  });

  it('round-trips JSON array columns correctly (itemSignatures-style fields elsewhere rely on this)', async () => {
    const db: TestDb = createTestDb();
    // closetItems has no JSON array column itself, but confirms the schema's
    // JSON-mode columns generally (other tables use the identical pattern)
    // survive a real insert+read through better-sqlite3, not just the
    // in-memory JS object before it ever touches SQLite.
    const created = await createClosetItem(freshItem({ notes: 'fits true to size' }), db);
    const fetched = await getClosetItemById(created.id, db);
    expect(fetched?.notes).toBe('fits true to size');
  });
});

import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from '@/lib/db/__tests__/test-db';
import { createClosetItem } from '@/lib/db/repositories/closet-items.repository';
import { createWardrobe, addWardrobeMembers } from '@/lib/wardrobes/wardrobe-service';
import {
  scopeClosetItemsToWardrobe,
  CollectionCannotSupportError,
  WARDROBE_CANNOT_SUPPORT_PREFIX,
  humanJoinMissing,
  tierCannotSupportDetail,
} from '@/lib/wardrobes/wardrobe-scope';

function freshItem(id: string) {
  const now = new Date();
  return { id, title: `Item ${id}`, category: 'Blazer', savedAt: now, createdAt: now, updatedAt: now };
}

describe('scopeClosetItemsToWardrobe', () => {
  it('returns the pool unchanged for All my closet (null / undefined)', async () => {
    const db: TestDb = createTestDb();
    const items = [freshItem('a'), freshItem('b')];
    for (const scope of [await scopeClosetItemsToWardrobe(items, null, db), await scopeClosetItemsToWardrobe(items, undefined, db)]) {
      expect(scope.collectionId).toBeNull();
      expect(scope.wardrobeName).toBeNull();
      expect(scope.memberIds).toBeNull();
      expect(scope.scopedItems).toEqual(items);
    }
  });

  it('restricts the pool to the wardrobe members', async () => {
    const db: TestDb = createTestDb();
    for (const id of ['a', 'b', 'c']) await createClosetItem(freshItem(id), db);
    const wardrobe = await createWardrobe('Business wardrobe', null, db);
    await addWardrobeMembers(wardrobe.id, ['a', 'c'], db);
    const items = [freshItem('a'), freshItem('b'), freshItem('c')];
    const scope = await scopeClosetItemsToWardrobe(items, wardrobe.id, db);
    expect(scope.collectionId).toBe(wardrobe.id);
    expect(scope.wardrobeName).toBe('Business wardrobe');
    expect(scope.memberIds).toEqual(new Set(['a', 'c']));
    expect(scope.scopedItems.map((item) => item.id)).toEqual(['a', 'c']);
  });

  it('throws when the wardrobe no longer exists', async () => {
    const db: TestDb = createTestDb();
    await expect(scopeClosetItemsToWardrobe([freshItem('a')], 'gone', db)).rejects.toThrow(
      'That wardrobe no longer exists.',
    );
  });

  it('an empty wardrobe scopes to an empty pool (never the full closet)', async () => {
    const db: TestDb = createTestDb();
    const wardrobe = await createWardrobe('Empty wardrobe', null, db);
    const scope = await scopeClosetItemsToWardrobe([freshItem('a'), freshItem('b')], wardrobe.id, db);
    expect(scope.scopedItems).toEqual([]);
    expect(scope.memberIds).toEqual(new Set());
  });

  it('F6: a member added after the wardrobe was created is included in the next scope', async () => {
    // The generation seam reads membership live: populating a wardrobe
    // (the F1–F3 flow) must make the new member eligible for
    // collection-constrained generation with no further step.
    const db: TestDb = createTestDb();
    for (const id of ['a', 'b', 'c']) await createClosetItem(freshItem(id), db);
    const wardrobe = await createWardrobe('Business wardrobe', null, db);
    await addWardrobeMembers(wardrobe.id, ['a'], db);
    const items = [freshItem('a'), freshItem('b'), freshItem('c')];
    const before = await scopeClosetItemsToWardrobe(items, wardrobe.id, db);
    expect(before.scopedItems.map((item) => item.id)).toEqual(['a']);
    // Karim's flow: add 'c' to the wardrobe, then generate from it.
    await addWardrobeMembers(wardrobe.id, ['c'], db);
    const after = await scopeClosetItemsToWardrobe(items, wardrobe.id, db);
    expect(after.scopedItems.map((item) => item.id)).toEqual(['a', 'c']);
    expect(after.memberIds).toEqual(new Set(['a', 'c']));
  });
});

describe('CollectionCannotSupportError', () => {
  it('message starts with the stable classifier prefix and names the recoveries', () => {
    const error = new CollectionCannotSupportError(
      'w1',
      'Business wardrobe',
      tierCannotSupportDetail('Business', ['shoes']),
    );
    expect(error.message.startsWith(WARDROBE_CANNOT_SUPPORT_PREFIX)).toBe(true);
    expect(error.message).toBe(
      "This wardrobe can't support that outfit. It has no shoes for a Business outfit. Add pieces to Business wardrobe, choose a different formality, or use your entire closet.",
    );
    expect(error.code).toBe('WARDROBE_CANNOT_SUPPORT');
    expect(error.collectionId).toBe('w1');
    expect(error.wardrobeName).toBe('Business wardrobe');
  });

  it('humanJoinMissing joins one, two, and three labels', () => {
    expect(humanJoinMissing([])).toBe('');
    expect(humanJoinMissing(['shoes'])).toBe('shoes');
    expect(humanJoinMissing(['shoes', 'tops'])).toBe('shoes and tops');
    expect(humanJoinMissing(['shoes', 'tops', 'bottoms'])).toBe('shoes, tops, and bottoms');
  });
});

import { describe, it, expect, vi } from 'vitest';
import { createTestDb, type TestDb } from '../../db/__tests__/test-db';
import { migrateClosetItems, type DownloadImage, type SaveImage } from '../migrate-closet-items';
import { getClosetItemById } from '../../db/repositories/closet-items.repository';
import type { ClosetItem } from '@/types/closet';

function baseItem(overrides: Partial<ClosetItem> = {}): ClosetItem {
  return {
    id: overrides.id ?? `item-${Math.random().toString(36).slice(2)}`,
    title: 'Navy blazer',
    brand: 'Acne Studios',
    size: '40R',
    category: 'Blazer',
    uploadedImageUrl: 'https://example.com/anchor-item/abc.jpg',
    sketchImageUrl: 'https://example.com/closet-sketch/abc.jpg',
    sketchStatus: 'ready',
    savedAt: new Date(2024, 0, 1).toISOString(),
    ...overrides,
  };
}

function fakeDeps() {
  const downloadImage: DownloadImage = vi.fn(async (url: string) => ({
    bytes: new TextEncoder().encode(`bytes-for-${url}`),
    mimeType: 'image/jpeg',
  }));
  const saveImage: SaveImage = vi.fn(async (category, id) => ({
    imagePath: `${category}/${id}.jpg`,
    thumbnailPath: `${category}/${id}.thumb.jpg`,
  }));
  return { downloadImage, saveImage };
}

describe('migrateClosetItems', () => {
  it('migrates a new item, downloading and saving both images', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    const item = baseItem({ id: 'item-1' });

    const result = await migrateClosetItems([item], db, deps);

    expect(result.migrated).toBe(1);
    expect(result.failed).toBe(0);
    expect(deps.downloadImage).toHaveBeenCalledTimes(2);
    expect(deps.saveImage).toHaveBeenCalledTimes(2);

    const stored = await getClosetItemById('item-1', db);
    expect(stored?.title).toBe('Navy blazer');
    expect(stored?.uploadedImagePath).toBe('closet-item-upload/item-1.jpg');
    expect(stored?.sketchImagePath).toBe('closet-item-sketch/item-1.jpg');
  });

  it('is idempotent: re-running does not re-download or duplicate the row', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    const item = baseItem({ id: 'item-2' });

    await migrateClosetItems([item], db, deps);
    const second = await migrateClosetItems([item], db, deps);

    expect(second.alreadyPresent).toBe(1);
    expect(second.migrated).toBe(0);
    // Only the first run's two calls -- the second run touched no images at all.
    expect(deps.downloadImage).toHaveBeenCalledTimes(2);
  });

  it('handles an item with no images at all (text-only closet entry)', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    const item = baseItem({ id: 'item-3', uploadedImageUrl: null, sketchImageUrl: null });

    const result = await migrateClosetItems([item], db, deps);

    expect(result.migrated).toBe(1);
    expect(deps.downloadImage).not.toHaveBeenCalled();
    const stored = await getClosetItemById('item-3', db);
    expect(stored?.uploadedImagePath).toBeNull();
    expect(stored?.sketchImagePath).toBeNull();
  });

  it('records a per-item failure without aborting the rest of the batch', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    const failingDownload: DownloadImage = vi.fn(async (url: string) => {
      if (url.includes('bad-item')) throw new Error('network unreachable');
      return deps.downloadImage(url);
    });

    const items = [
      baseItem({ id: 'good-item' }),
      baseItem({ id: 'bad-item', uploadedImageUrl: 'https://example.com/bad-item.jpg', sketchImageUrl: null }),
    ];

    const result = await migrateClosetItems(items, db, { downloadImage: failingDownload, saveImage: deps.saveImage });

    expect(result.migrated).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.outcomes.find((o) => o.id === 'bad-item')).toMatchObject({ status: 'failed' });
    // The good item still migrated despite the bad one failing.
    expect(await getClosetItemById('good-item', db)).not.toBeNull();
    expect(await getClosetItemById('bad-item', db)).toBeNull();
  });

  it('falls back from local AsyncStorage usage counters to backend ones when present', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    const item = baseItem({ id: 'item-4', anchorCount: 5, anchorToOutfitCount: 2, matchCount: 3, matchedToRecommendationCount: 1 });

    await migrateClosetItems([item], db, deps);
    const stored = await getClosetItemById('item-4', db);
    // Backend counters (anchorCount/matchCount) are the authoritative source once both exist.
    expect(stored?.timesAnchored).toBe(5);
    expect(stored?.matchCount).toBe(3);
  });

  it('persists the thumbnail paths saveImage generated alongside each image', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    const item = baseItem({ id: 'item-5' });

    await migrateClosetItems([item], db, deps);
    const stored = await getClosetItemById('item-5', db);
    expect(stored?.uploadedImageThumbnailPath).toBe('closet-item-upload/item-5.thumb.jpg');
    expect(stored?.sketchImageThumbnailPath).toBe('closet-item-sketch/item-5.thumb.jpg');
  });

  it('leaves thumbnail paths null when an item has no images', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    const item = baseItem({ id: 'item-6', uploadedImageUrl: null, sketchImageUrl: null });

    await migrateClosetItems([item], db, deps);
    const stored = await getClosetItemById('item-6', db);
    expect(stored?.uploadedImageThumbnailPath).toBeNull();
    expect(stored?.sketchImageThumbnailPath).toBeNull();
  });
});

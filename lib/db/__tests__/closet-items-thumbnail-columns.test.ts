import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from './test-db';
import {
  getClosetItemById,
  createClosetItem,
  updateClosetItem,
} from '../repositories/closet-items.repository';

// ── Why this file exists ─────────────────────────────────────────────────────
// Corrective Pass Phase 2, memory item: migration 0003 adds
// uploaded_image_thumbnail_path / sketch_image_thumbnail_path to
// closet_items so the 400px thumbnails generated at save time are actually
// persisted. These tests pin the round-trip through the real migrated
// SQLite engine (createTestDb runs the generated migration SQL) —
// including that a row written without the new columns reads back null,
// i.e. pre-0003 rows stay valid.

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

describe('closet_items thumbnail columns (migration 0003)', () => {
  it('persists and reads back both thumbnail paths', async () => {
    const db: TestDb = createTestDb();
    const created = await createClosetItem(
      freshItem({
        uploadedImagePath: 'closet-item-upload/item-1.jpg',
        uploadedImageThumbnailPath: 'closet-item-upload/item-1.thumb.jpg',
        sketchImagePath: 'closet-item-sketch/item-1.jpg',
        sketchImageThumbnailPath: 'closet-item-sketch/item-1.thumb.jpg',
      }),
      db,
    );
    expect(created.uploadedImageThumbnailPath).toBe('closet-item-upload/item-1.thumb.jpg');
    expect(created.sketchImageThumbnailPath).toBe('closet-item-sketch/item-1.thumb.jpg');

    const fetched = await getClosetItemById(created.id, db);
    expect(fetched?.uploadedImageThumbnailPath).toBe('closet-item-upload/item-1.thumb.jpg');
    expect(fetched?.sketchImageThumbnailPath).toBe('closet-item-sketch/item-1.thumb.jpg');
    // The full-resolution originals are untouched by storing thumbnails.
    expect(fetched?.uploadedImagePath).toBe('closet-item-upload/item-1.jpg');
    expect(fetched?.sketchImagePath).toBe('closet-item-sketch/item-1.jpg');
  });

  it('defaults both thumbnail paths to null for rows written without them (pre-0003 rows)', async () => {
    const db: TestDb = createTestDb();
    const created = await createClosetItem(
      freshItem({
        uploadedImagePath: 'closet-item-upload/item-2.jpg',
        sketchImagePath: 'closet-item-sketch/item-2.jpg',
      }),
      db,
    );
    expect(created.uploadedImageThumbnailPath).toBeNull();
    expect(created.sketchImageThumbnailPath).toBeNull();
  });

  it('updates a thumbnail path when the image is replaced', async () => {
    const db: TestDb = createTestDb();
    const created = await createClosetItem(
      freshItem({
        sketchImagePath: 'closet-item-sketch/item-3.jpg',
        sketchImageThumbnailPath: 'closet-item-sketch/item-3.thumb.jpg',
      }),
      db,
    );
    const updated = await updateClosetItem(
      created.id,
      {
        sketchImagePath: 'closet-item-sketch/item-3-v2.jpg',
        sketchImageThumbnailPath: 'closet-item-sketch/item-3-v2.thumb.jpg',
      },
      db,
    );
    expect(updated?.sketchImagePath).toBe('closet-item-sketch/item-3-v2.jpg');
    expect(updated?.sketchImageThumbnailPath).toBe('closet-item-sketch/item-3-v2.thumb.jpg');
  });
});

import { describe, expect, it } from 'vitest';

import { thumbnailPathForImagePath } from '../images/image-paths';
import {
  primaryImageUrlForTile, sketchImageUrlForTile, uploadedImageUrlForTile,
} from '../closet-item-images';
import type { ClosetItem } from '@/types/closet';

// ── Why this file exists ─────────────────────────────────────────────────────
// Corrective Pass Phase 2, memory item: the 400px thumbnails generated at
// save time were never stored or used, so the grid decoded full-resolution
// files (~150–280 MB transient on first paint). These tests pin the two
// halves of the fix: deriving a thumbnail's storage key from its image's
// key (legacy rows), and preferring the thumbnail URL at render time with
// a fall back to the full-resolution image.

describe('thumbnailPathForImagePath', () => {
  it('derives the companion .thumb key for a sketch image', () => {
    expect(thumbnailPathForImagePath('closet-item-sketch/abc123.jpg')).toBe('closet-item-sketch/abc123.thumb.jpg');
  });

  it('derives the companion .thumb key for an uploaded image', () => {
    expect(thumbnailPathForImagePath('closet-item-upload/abc123.png')).toBe('closet-item-upload/abc123.thumb.png');
  });

  it('derives from a stale absolute file:// URI via its relative key', () => {
    expect(
      thumbnailPathForImagePath('file:///var/mobile/Containers/Data/Application/UUID/Documents/images/closet-item-sketch/abc123.jpg'),
    ).toBe('closet-item-sketch/abc123.thumb.jpg');
  });

  it('returns null for remote URLs, picker temp URIs, and unknown categories', () => {
    expect(thumbnailPathForImagePath('https://example.com/blazer.jpg')).toBeNull();
    expect(thumbnailPathForImagePath('file:///var/mobile/Containers/Data/tmp/image-picker/abc.jpg')).toBeNull();
    expect(thumbnailPathForImagePath('some-other-folder/abc.jpg')).toBeNull();
    expect(thumbnailPathForImagePath('data:image/jpeg;base64,abcd')).toBeNull();
  });

  it('returns null for null/undefined and for an already-thumbnail key', () => {
    expect(thumbnailPathForImagePath(null)).toBeNull();
    expect(thumbnailPathForImagePath(undefined)).toBeNull();
    expect(thumbnailPathForImagePath('closet-item-sketch/abc123.thumb.jpg')).toBeNull();
  });
});

function closetItem(overrides: Partial<ClosetItem> = {}): ClosetItem {
  return {
    id: 'item-1',
    title: 'Navy blazer',
    brand: '',
    size: '',
    category: 'Blazer',
    uploadedImageUrl: 'file:///images/closet-item-upload/item-1.jpg',
    sketchImageUrl: 'file:///images/closet-item-sketch/item-1.jpg',
    sketchStatus: 'ready',
    savedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('thumbnail-first URL resolution', () => {
  it('prefers the sketch thumbnail, then the full sketch', () => {
    const withThumb = closetItem({ sketchImageThumbnailUrl: 'file:///images/closet-item-sketch/item-1.thumb.jpg' });
    expect(sketchImageUrlForTile(withThumb)).toBe('file:///images/closet-item-sketch/item-1.thumb.jpg');
    const withoutThumb = closetItem({ sketchImageThumbnailUrl: null });
    expect(sketchImageUrlForTile(withoutThumb)).toBe('file:///images/closet-item-sketch/item-1.jpg');
  });

  it('prefers the uploaded thumbnail, then the full uploaded photo', () => {
    const withThumb = closetItem({ uploadedImageThumbnailUrl: 'file:///images/closet-item-upload/item-1.thumb.jpg' });
    expect(uploadedImageUrlForTile(withThumb)).toBe('file:///images/closet-item-upload/item-1.thumb.jpg');
    const withoutThumb = closetItem({ uploadedImageThumbnailUrl: null });
    expect(uploadedImageUrlForTile(withoutThumb)).toBe('file:///images/closet-item-upload/item-1.jpg');
  });

  it('primary image prefers sketch thumbnail, then sketch, then uploaded thumbnail, then uploaded', () => {
    const full = closetItem({ sketchImageThumbnailUrl: null, uploadedImageThumbnailUrl: null });
    expect(primaryImageUrlForTile(full)).toBe('file:///images/closet-item-sketch/item-1.jpg');
    const noSketch = closetItem({
      sketchImageUrl: null,
      sketchImageThumbnailUrl: null,
      uploadedImageThumbnailUrl: 'file:///images/closet-item-upload/item-1.thumb.jpg',
    });
    expect(primaryImageUrlForTile(noSketch)).toBe('file:///images/closet-item-upload/item-1.thumb.jpg');
  });

  it('returns null when the item has no image at all', () => {
    const bare = closetItem({ sketchImageUrl: null, uploadedImageUrl: null });
    expect(sketchImageUrlForTile(bare)).toBeNull();
    expect(uploadedImageUrlForTile(bare)).toBeNull();
    expect(primaryImageUrlForTile(bare)).toBeNull();
  });
});

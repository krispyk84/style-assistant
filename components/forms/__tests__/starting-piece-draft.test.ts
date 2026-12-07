import { describe, expect, it } from 'vitest';

import { shouldDiscardDraftItem } from '../starting-piece-draft';

describe('shouldDiscardDraftItem', () => {
  it('discards a draft with no description, image, or uploaded image', () => {
    expect(shouldDiscardDraftItem({ description: '', image: null, uploadedImage: null })).toBe(true);
    expect(shouldDiscardDraftItem({ description: '   ', image: null, uploadedImage: null })).toBe(true);
  });

  it('keeps a draft with a real description', () => {
    expect(shouldDiscardDraftItem({ description: 'Navy wool blazer', image: null, uploadedImage: null })).toBe(false);
  });

  it('keeps a draft with a photo even if the description is still blank', () => {
    expect(shouldDiscardDraftItem({
      description: '',
      image: { uri: 'file://photo.jpg', width: 100, height: 100, fileName: null, mimeType: 'image/jpeg' },
      uploadedImage: null,
    })).toBe(false);
  });

  it('is a no-op (never discards) for null/undefined — nothing is currently open', () => {
    expect(shouldDiscardDraftItem(null)).toBe(false);
    expect(shouldDiscardDraftItem(undefined)).toBe(false);
  });
});

import { describe, expect, it, vi } from 'vitest';

import { resolveHeadshotDataUrl } from '../headshot-data-url';

// ── What this file is ───────────────────────────────────────────────────────
//
// R5 dedup: pins the shared headshot resolution that the three outfit-sketch
// workflows (closet-outfit, tier, trip-day) now all call instead of each
// writing it out separately. The two dependencies are mocked at the module
// boundary, so expo-file-system is never loaded under vitest (per this
// codebase's convention for native-module-touching code).

vi.mock('@/lib/closet-ai/closet-ai-service', () => ({
  localImageToDataUrl: vi.fn((uri: string) => `data:image/jpeg;base64,FILE:${uri}`),
}));

vi.mock('../local-image-store', () => ({
  imageUriFor: vi.fn((key: string) => `file:///images/${key}`),
}));

describe('resolveHeadshotDataUrl', () => {
  it('returns null when no headshot is saved', () => {
    expect(resolveHeadshotDataUrl(null)).toBeNull();
    expect(resolveHeadshotDataUrl(undefined)).toBeNull();
    expect(resolveHeadshotDataUrl('')).toBeNull();
  });

  it('passes a data: URI through untouched (no file read)', () => {
    const dataUrl = 'data:image/jpeg;base64,abc123';
    expect(resolveHeadshotDataUrl(dataUrl)).toBe(dataUrl);
  });

  it('resolves a stored relative key via imageUriFor + localImageToDataUrl', () => {
    expect(resolveHeadshotDataUrl('profile/headshot.jpg')).toBe(
      'data:image/jpeg;base64,FILE:file:///images/profile/headshot.jpg',
    );
  });

  it('returns null when the local file is gone (localImageToDataUrl returns null)', async () => {
    const { localImageToDataUrl } = await import('@/lib/closet-ai/closet-ai-service');
    vi.mocked(localImageToDataUrl).mockReturnValueOnce(null);
    expect(resolveHeadshotDataUrl('profile/headshot.jpg')).toBeNull();
  });
});

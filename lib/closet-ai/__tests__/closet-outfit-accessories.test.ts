import { describe, expect, it, vi, beforeEach } from 'vitest';

import { getSketchJob, getSketchJobState } from '../closet-sketch-job-registry';
import type { ClosetItemRow } from '@/lib/db/repositories/closet-items.repository';

// ── What this file is ───────────────────────────────────────────────────────
//
// Corrective Pass Phase 2 (P1 decoupling): proves the single-outfit
// accessory toggle (updateOutfitAccessoriesLocally) returns pending
// immediately and resolves its sketch into the shared registry — it no
// longer blocks the caller on the whole image call.

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void; reject: (error: unknown) => void };

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const {
  getClosetItemsMock,
  createOutfitFeedbackRowsMock,
  generateClosetOutfitSketchMock,
} = vi.hoisted(() => ({
  getClosetItemsMock: vi.fn(),
  createOutfitFeedbackRowsMock: vi.fn(),
  generateClosetOutfitSketchMock: vi.fn(),
}));

vi.mock('@/lib/ai/openai-client', () => ({ openAiClient: { createStructuredResponse: vi.fn() } }));
vi.mock('@/lib/ai/model-config', () => ({ resolveModelConfig: vi.fn() }));
vi.mock('@/lib/images/local-image-store', () => ({ imageUriFor: (path: string) => `file:///${path}` }));

vi.mock('@/lib/db/repositories/closet-items.repository', () => ({
  getClosetItems: getClosetItemsMock,
}));

vi.mock('@/lib/db/repositories/closet-outfit-feedback.repository', () => ({
  createOutfitFeedbackRows: createOutfitFeedbackRowsMock,
  getRecentlyUsedItemIds: vi.fn().mockResolvedValue([]),
  getPreferenceItemIds: vi.fn().mockResolvedValue({ loved: [], hated: [] }),
}));

vi.mock('../closet-outfit-sketch-service', () => ({
  generateClosetOutfitSketchLocally: generateClosetOutfitSketchMock,
}));

const { updateOutfitAccessoriesLocally } = await import('../closet-outfit-generation-service');

function row(id: string, category: string, title: string): ClosetItemRow {
  return {
    id,
    title,
    brand: '',
    size: '',
    category,
    uploadedImagePath: null,
    sketchImagePath: null,
    uploadedImageThumbnailPath: null,
    sketchImageThumbnailPath: null,
    sketchStatus: 'ready',
    savedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    subcategory: null,
    primaryColor: null,
    colorFamily: null,
    material: null,
    formality: 'Smart Casual',
    silhouette: null,
    season: null,
    weight: null,
    pattern: null,
    notes: null,
    fitStatus: null,
    lensShape: null,
    frameColor: null,
    timesAnchored: 0,
    matchCount: 0,
  } as unknown as ClosetItemRow;
}

const db = {} as never;

beforeEach(() => {
  getClosetItemsMock.mockReset();
  createOutfitFeedbackRowsMock.mockReset();
  generateClosetOutfitSketchMock.mockReset();
  getClosetItemsMock.mockResolvedValue([
    row('blazer', 'Blazer', 'Olive blazer'),
    row('trousers', 'Trousers', 'Navy trousers'),
    row('shoes', 'Shoes', 'Brown loafers'),
  ]);
  createOutfitFeedbackRowsMock.mockResolvedValue([{ id: 'feedback-1' }]);
});

describe('updateOutfitAccessoriesLocally — progressive delivery (P1 decoupling)', () => {
  it('returns pending immediately and resolves the sketch into the registry', async () => {
    const dSketch = deferred<{ imagePath: string; thumbnailPath: string; mimeType: string }>();
    generateClosetOutfitSketchMock.mockReturnValue(dSketch.promise);

    const { outfit } = await updateOutfitAccessoriesLocally(
      {
        itemIds: ['blazer', 'trousers', 'shoes'],
        title: 'Smart casual look',
        whyItWorks: 'Clean and simple.',
        formality: 'smart-casual',
        includeHat: false,
        includeBag: false,
      },
      db,
    );

    expect(outfit.sketchStatus).toBe('pending');
    expect(outfit.sketchJobId).toBeTruthy();
    expect(outfit.sketchImageUrl).toBeNull();
    // Still generating — the caller was not blocked on the image call.
    expect(getSketchJob(outfit.sketchJobId)).toEqual({ sketchStatus: 'pending', sketchImageUrl: null });
    expect(generateClosetOutfitSketchMock).toHaveBeenCalledTimes(1);

    dSketch.resolve({ imagePath: 'closet-sketch/outfit.jpg', thumbnailPath: 'closet-sketch/outfit-thumb.jpg', mimeType: 'image/jpeg' });
    await vi.waitFor(() => expect(getSketchJobState(outfit.sketchJobId)).toBe('ready'));
    expect(getSketchJob(outfit.sketchJobId)).toEqual({
      sketchStatus: 'ready',
      sketchImageUrl: 'file:///closet-sketch/outfit.jpg',
    });
    await flush();
  });

  it('a failed sketch degrades only that outfit (registry failed, no throw)', async () => {
    const dSketch = deferred<{ imagePath: string; thumbnailPath: string; mimeType: string }>();
    generateClosetOutfitSketchMock.mockReturnValue(dSketch.promise);

    const { outfit } = await updateOutfitAccessoriesLocally(
      {
        itemIds: ['blazer', 'trousers', 'shoes'],
        title: 'Smart casual look',
        whyItWorks: 'Clean and simple.',
        formality: 'smart-casual',
        includeHat: false,
        includeBag: false,
      },
      db,
    );

    dSketch.reject(new Error('image model unavailable'));
    await vi.waitFor(() => expect(getSketchJobState(outfit.sketchJobId)).toBe('failed'));
    expect(getSketchJob(outfit.sketchJobId)).toMatchObject({ sketchStatus: 'failed', sketchImageUrl: null });
  });

  it('still rejects when the outfit no longer matches the closet', async () => {
    await expect(
      updateOutfitAccessoriesLocally(
        {
          itemIds: ['gone'],
          title: 'Smart casual look',
          whyItWorks: 'Clean and simple.',
          formality: 'smart-casual',
          includeHat: false,
          includeBag: false,
        },
        db,
      ),
    ).rejects.toThrow('no longer matches your closet');
    expect(generateClosetOutfitSketchMock).not.toHaveBeenCalled();
  });
});

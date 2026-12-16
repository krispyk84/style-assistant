import { describe, expect, it, vi, beforeEach } from 'vitest';

import type { ClosetItemRow } from '@/lib/db/repositories/closet-items.repository';
import type { GenerateClosetOutfitsRequest, GenerateClosetOutfitVariationsRequest } from '@/types/api';

// ── What this file is ───────────────────────────────────────────────────────
//
// C04 (Wardrobes): proves Build-from-closet generation is constrained to
// the chosen wardrobe at the pool level — outfits contain only
// in-wardrobe garments, an undersized or slot-missing wardrobe fails
// before any paid AI call (never silently widening to All my closet),
// and variations swap from the same wardrobe.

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
  createStructuredResponseMock,
  resolveModelConfigMock,
  createOutfitFeedbackRowsMock,
  generateClosetOutfitSketchMock,
  getWardrobeCollectionByIdMock,
  getWardrobeCollectionItemIdsMock,
} = vi.hoisted(() => ({
  getClosetItemsMock: vi.fn(),
  createStructuredResponseMock: vi.fn(),
  resolveModelConfigMock: vi.fn(),
  createOutfitFeedbackRowsMock: vi.fn(),
  generateClosetOutfitSketchMock: vi.fn(),
  getWardrobeCollectionByIdMock: vi.fn(),
  getWardrobeCollectionItemIdsMock: vi.fn(),
}));

vi.mock('@/lib/ai/openai-client', () => ({ openAiClient: { createStructuredResponse: createStructuredResponseMock, generateImage: vi.fn() } }));
vi.mock('@/lib/ai/model-config', () => ({ resolveModelConfig: resolveModelConfigMock }));
vi.mock('@/lib/images/local-image-store', () => ({ imageUriFor: (path: string) => `file:///${path}` }));

vi.mock('@/lib/db/repositories/closet-items.repository', () => ({
  getClosetItems: getClosetItemsMock,
}));

vi.mock('@/lib/db/repositories/closet-outfit-feedback.repository', () => ({
  createOutfitFeedbackRows: createOutfitFeedbackRowsMock,
  getRecentlyUsedItemIds: vi.fn().mockResolvedValue([]),
  getPreferenceItemIds: vi.fn().mockResolvedValue({ loved: [], hated: [] }),
}));

// C04: the REAL scope function runs — only its two repository reads are
// mocked, so pool filtering + the missing-wardrobe throw are exercised
// for real.
vi.mock('@/lib/db/repositories/collections.repository', () => ({
  getWardrobeCollectionById: getWardrobeCollectionByIdMock,
  getWardrobeCollectionItemIds: getWardrobeCollectionItemIdsMock,
}));

vi.mock('../closet-outfit-sketch-service', () => ({
  generateClosetOutfitSketchLocally: generateClosetOutfitSketchMock,
}));

const { generateOutfitsLocally, generateOutfitVariationsLocally } = await import('../closet-outfit-generation-service');

function row(id: string, category: string, title: string, availability: Partial<ClosetItemRow> = {}): ClosetItemRow {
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
    // Project Rotation Package 6 — availability projection columns, all
    // "available/unknown" by default so every pre-existing fixture in
    // this file stays eligible without needing to know about Rotation.
    availabilityStatus: null,
    expectedAvailableAt: null,
    manualAvailabilityOverride: null,
    wearsSinceClean: 0,
    lastWornAt: null,
    lastCleanedAt: null,
    wearsBeforeCleanOverride: null,
    ...availability,
  } as unknown as ClosetItemRow;
}

// 15 closet items; 12 in the Business wardrobe, 3 outside it (sneakers,
// a blazer, and a pair of boots). The wardrobe holds footwear + bottoms
// + tops, so it can support a smart-casual generation. Two formal shoes
// are members so a shoe swap always has an in-wardrobe candidate.
const MEMBER_IDS = ['shirt-1', 'shirt-2', 'shirt-3', 'trousers-1', 'trousers-2', 'shoes-1', 'shoes-3', 'sweater-1', 'sweater-2', 'belt-1', 'watch-1', 'blazer-1'];
const FULL_CLOSET = [
  row('shirt-1', 'Shirt', 'White Oxford shirt'),
  row('shirt-2', 'T-Shirt', 'Grey crewneck tee'),
  row('shirt-3', 'Shirt', 'Blue Oxford shirt'),
  row('trousers-1', 'Trousers', 'Charcoal trousers'),
  row('trousers-2', 'Trousers', 'Navy chinos'),
  row('shoes-1', 'Shoes', 'Black Oxford shoes'),
  row('shoes-3', 'Shoes', 'Brown Oxford shoes'),
  row('shoes-2', 'Sneakers', 'White sneakers'),
  row('sweater-1', 'Sweater', 'Navy crewneck sweater'),
  row('sweater-2', 'Sweater', 'Grey crewneck sweater'),
  row('belt-1', 'Belt', 'Brown leather belt'),
  row('watch-1', 'Watch', 'Steel watch'),
  row('blazer-1', 'Blazer', 'Navy blazer'),
  row('blazer-out', 'Blazer', 'Olive blazer'),
  row('boots-out', 'Boots', 'Brown Chelsea boots'),
];

const db = {} as never;

beforeEach(() => {
  for (const mock of [
    getClosetItemsMock,
    createStructuredResponseMock,
    resolveModelConfigMock,
    createOutfitFeedbackRowsMock,
    generateClosetOutfitSketchMock,
    getWardrobeCollectionByIdMock,
    getWardrobeCollectionItemIdsMock,
  ]) {
    mock.mockReset();
  }
  getClosetItemsMock.mockResolvedValue(FULL_CLOSET);
  resolveModelConfigMock.mockResolvedValue({
    textModel: 'gpt-4o-mini',
    outfitSketchModel: 'gpt-image-2.6-sunburst',
    outfitSketchQuality: 'high',
    imageModelFallbacks: [],
  });
  createOutfitFeedbackRowsMock.mockResolvedValue([{ id: 'feedback-1' }]);
  generateClosetOutfitSketchMock.mockImplementation(() => {
    const d = deferred<{ imagePath: string; thumbnailPath: string; mimeType: string }>();
    d.resolve({ imagePath: 'closet-sketch/x.jpg', thumbnailPath: 'closet-sketch/x-thumb.jpg', mimeType: 'image/jpeg' });
    return d.promise;
  });
  getWardrobeCollectionByIdMock.mockResolvedValue({
    id: 'wardrobe-1',
    name: 'Business wardrobe',
    description: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    deletedAt: null,
  });
  getWardrobeCollectionItemIdsMock.mockResolvedValue(new Set(MEMBER_IDS));
});

function generateRequest(overrides: Partial<GenerateClosetOutfitsRequest> = {}): GenerateClosetOutfitsRequest {
  return { formality: 'smart-casual', count: 1, collectionId: 'wardrobe-1', ...overrides };
}

function aiOutfit(chosenIds: Record<string, string | null>) {
  return {
    outfits: [{ chosenIds, title: 'Test outfit', whyItWorks: 'Works.', primaryVibe: 'refined' }],
  };
}

describe('generateOutfitsLocally (Build from closet) — wardrobe-constrained generation (C04)', () => {
  it('resolves only in-wardrobe garments — the model cannot pick outside the wardrobe', async () => {
    // The model "picks" the out-of-wardrobe blazer + boots; resolution
    // must reject that outfit outright (resolveChoiceOutfits drops
    // outfits with any invalid id). A second, valid outfit proves the
    // generation still succeeds from the scoped pool.
    createStructuredResponseMock.mockResolvedValue({
      outfits: [
        { chosenIds: { primaryTop: 'shirt-1', bottoms: 'trousers-1', footwear: 'shoes-1', secondaryTop: 'blazer-out' }, title: 'Bad outfit', whyItWorks: 'Nope.', primaryVibe: 'refined' },
        { chosenIds: { primaryTop: 'shirt-1', bottoms: 'trousers-1', footwear: 'shoes-1' }, title: 'Good outfit', whyItWorks: 'Works.', primaryVibe: 'refined' },
      ],
    });

    const { outfits } = await generateOutfitsLocally(generateRequest(), db);
    expect(outfits).toHaveLength(1);
    expect(outfits[0]!.title).toBe('Good outfit');
    const ids = outfits[0]!.items.map((item) => item.id);
    expect(ids).not.toContain('blazer-out');
    expect(ids).not.toContain('boots-out');
    for (const id of ids) expect(MEMBER_IDS).toContain(id);
    await flush();
  });

  it('a wardrobe with fewer than 10 pieces fails before any paid AI call', async () => {
    getWardrobeCollectionItemIdsMock.mockResolvedValue(new Set(['shirt-1', 'trousers-1', 'shoes-1']));
    await expect(generateOutfitsLocally(generateRequest(), db)).rejects.toThrow(
      "This wardrobe can't support that outfit.",
    );
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });

  it('a wardrobe with no shoes fails before any paid AI call', async () => {
    getWardrobeCollectionItemIdsMock.mockResolvedValue(
      new Set(['shirt-1', 'shirt-2', 'shirt-3', 'trousers-1', 'trousers-2', 'sweater-1', 'sweater-2', 'belt-1', 'watch-1', 'blazer-1']),
    );
    await expect(generateOutfitsLocally(generateRequest(), db)).rejects.toThrow(
      "This wardrobe can't support that outfit.",
    );
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });

  it('a deleted wardrobe fails honestly instead of generating from the wrong pool', async () => {
    getWardrobeCollectionByIdMock.mockResolvedValue(null);
    await expect(generateOutfitsLocally(generateRequest(), db)).rejects.toThrow('That wardrobe no longer exists.');
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });

  it('no collectionId generates from the full closet (All my closet unchanged)', async () => {
    createStructuredResponseMock.mockResolvedValue(aiOutfit({ primaryTop: 'shirt-1', bottoms: 'trousers-1', footwear: 'shoes-1', secondaryTop: 'blazer-out' }));
    const { outfits } = await generateOutfitsLocally(generateRequest({ collectionId: null }), db);
    expect(outfits).toHaveLength(1);
    expect(outfits[0]!.items.map((item) => item.id)).toContain('blazer-out');
    await flush();
  });
});

describe('generateOutfitVariationsLocally — wardrobe-constrained swaps (C04)', () => {
  function variationsRequest(overrides: Partial<GenerateClosetOutfitVariationsRequest> = {}): GenerateClosetOutfitVariationsRequest {
    return {
      formality: 'smart-casual',
      baseItemIds: ['shirt-1', 'trousers-1', 'shoes-1'],
      swapItemIds: ['shoes-1'],
      collectionId: 'wardrobe-1',
      ...overrides,
    };
  }

  it('swap candidates come from the wardrobe only — the out-of-wardrobe boots are never offered', async () => {
    createStructuredResponseMock.mockResolvedValue(
      aiOutfit({ footwear: 'shoes-3' }),
    );
    const { outfits } = await generateOutfitVariationsLocally(variationsRequest(), db);
    expect(outfits).toHaveLength(1);
    const ids = outfits[0]!.items.map((item) => item.id);
    expect(ids).toContain('shoes-3');
    expect(ids).not.toContain('boots-out');
    expect(ids).not.toContain('shoes-2');
    // Kept items survive the variation.
    expect(ids).toContain('shirt-1');
    expect(ids).toContain('trousers-1');
    await flush();
  });

  it('a base item that left the wardrobe fails honestly instead of being kept from outside it', async () => {
    // shoes-1 and trousers-1 are no longer members: only one base item
    // still matches the scoped pool, so the variation refuses rather
    // than silently keeping out-of-wardrobe pieces.
    getWardrobeCollectionItemIdsMock.mockResolvedValue(
      new Set(MEMBER_IDS.filter((id) => id !== 'shoes-1' && id !== 'trousers-1')),
    );
    await expect(generateOutfitVariationsLocally(variationsRequest(), db)).rejects.toThrow(
      'The selected outfit no longer matches your closet.',
    );
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });
});

describe('generateOutfitsLocally / generateOutfitVariationsLocally — Project Rotation Package 6, availability pool filter (enforcement point 1)', () => {
  it('a sent-out garment is never offered to the model — resolves only from the available subset', async () => {
    getClosetItemsMock.mockResolvedValue([
      ...FULL_CLOSET.filter((item) => item.id !== 'shoes-1'),
      row('shoes-1', 'Shoes', 'Black Oxford shoes', { availabilityStatus: 'at-cleaner', expectedAvailableAt: '2099-01-01' }),
    ]);
    createStructuredResponseMock.mockResolvedValue(
      aiOutfit({ primaryTop: 'shirt-1', bottoms: 'trousers-1', footwear: 'shoes-3' }),
    );
    const { outfits } = await generateOutfitsLocally(generateRequest(), db);
    expect(outfits).toHaveLength(1);
    expect(outfits[0]!.items.map((item) => item.id)).not.toContain('shoes-1');
    await flush();
  });

  it('Workstream F: a mocked provider response that explicitly picks an unavailable item anyway is rejected, not silently honoured — the post-filter invalid-id backstop (point 3) catches what point 1 already excluded from the shortlist', async () => {
    getClosetItemsMock.mockResolvedValue([
      ...FULL_CLOSET.filter((item) => item.id !== 'shoes-1'),
      row('shoes-1', 'Shoes', 'Black Oxford shoes', { availabilityStatus: 'at-cleaner', expectedAvailableAt: '2099-01-01' }),
    ]);
    createStructuredResponseMock.mockResolvedValue({
      outfits: [
        // "Hallucinated" pick: the model names the unavailable shoe, which was never in its offered shortlist (idsBySlot) because point 1 already excluded it.
        { chosenIds: { primaryTop: 'shirt-1', bottoms: 'trousers-1', footwear: 'shoes-1' }, title: 'Bad outfit (unavailable shoe)', whyItWorks: 'Nope.', primaryVibe: 'refined' },
        { chosenIds: { primaryTop: 'shirt-1', bottoms: 'trousers-1', footwear: 'shoes-3' }, title: 'Good outfit', whyItWorks: 'Works.', primaryVibe: 'refined' },
      ],
    });
    const { outfits } = await generateOutfitsLocally(generateRequest(), db);
    expect(outfits).toHaveLength(1);
    expect(outfits[0]!.title).toBe('Good outfit');
    expect(outfits[0]!.items.map((item) => item.id)).not.toContain('shoes-1');
    await flush();
  });

  it('a wardrobe that is big enough but mostly unavailable fails with a distinct, availability-specific error — never reported as a wardrobe-capacity problem', async () => {
    getClosetItemsMock.mockResolvedValue(
      FULL_CLOSET.map((item) =>
        MEMBER_IDS.includes(item.id) && item.id !== 'shirt-1' && item.id !== 'trousers-1' && item.id !== 'shoes-1'
          ? row(item.id, item.category, item.title, { manualAvailabilityOverride: 'unavailable' })
          : item,
      ),
    );
    await expect(generateOutfitsLocally(generateRequest(), db)).rejects.toThrow(/currently available/);
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });

  it('a wardrobe missing a required slot ONLY because of availability (not wardrobe capacity) reports the availability error, not "This wardrobe can\'t support that outfit"', async () => {
    // Every in-wardrobe shoe is unavailable — footwear is structurally
    // present in the wardrobe, just not available right now.
    getClosetItemsMock.mockResolvedValue(
      FULL_CLOSET.map((item) =>
        item.id === 'shoes-1' || item.id === 'shoes-3'
          ? row(item.id, item.category, item.title, { manualAvailabilityOverride: 'unavailable' })
          : item,
      ),
    );
    await expect(generateOutfitsLocally(generateRequest(), db)).rejects.toThrow(/currently unavailable to build/);
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });

  it('variations: a kept (base) item is preserved even if it has since become unavailable — availability is a planned-outfit-conflict concern, not a variation-blocking one', async () => {
    getClosetItemsMock.mockResolvedValue(
      FULL_CLOSET.map((item) => (item.id === 'shirt-1' ? row(item.id, item.category, item.title, { manualAvailabilityOverride: 'unavailable' }) : item)),
    );
    createStructuredResponseMock.mockResolvedValue(aiOutfit({ footwear: 'shoes-3' }));
    const { outfits } = await generateOutfitVariationsLocally(
      { formality: 'smart-casual', baseItemIds: ['shirt-1', 'trousers-1', 'shoes-1'], swapItemIds: ['shoes-1'], collectionId: 'wardrobe-1' },
      db,
    );
    expect(outfits).toHaveLength(1);
    expect(outfits[0]!.items.map((item) => item.id)).toContain('shirt-1'); // kept, unavailable or not
    await flush();
  });

  it('variations: an unavailable item is never offered as a NEW swap candidate', async () => {
    getClosetItemsMock.mockResolvedValue(
      FULL_CLOSET.map((item) => (item.id === 'shoes-3' ? row(item.id, item.category, item.title, { manualAvailabilityOverride: 'unavailable' }) : item)),
    );
    // shoes-3 is the only other in-wardrobe formal shoe; with it
    // unavailable, there is no eligible swap candidate left for footwear.
    await expect(
      generateOutfitVariationsLocally(
        { formality: 'smart-casual', baseItemIds: ['shirt-1', 'trousers-1', 'shoes-1'], swapItemIds: ['shoes-1'], collectionId: 'wardrobe-1' },
        db,
      ),
    ).rejects.toThrow('Your closet does not have another item in the same category to swap in.');
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });
});

describe('generateOutfitsLocally — real cancel (GEN_CONSOLIDATION)', () => {
  it('a pre-aborted signal starts no sketch job: outfits return pending, no paid image call', async () => {
    createStructuredResponseMock.mockResolvedValue(
      aiOutfit({ primaryTop: 'shirt-1', bottoms: 'trousers-1', footwear: 'shoes-1' }),
    );
    const controller = new AbortController();
    controller.abort();

    const { outfits } = await generateOutfitsLocally(generateRequest(), db, undefined, { signal: controller.signal });
    expect(outfits).toHaveLength(1);
    expect(outfits[0]!.sketchStatus).toBe('pending');
    // No sketch was started — the abort was honoured before any image call.
    expect(generateClosetOutfitSketchMock).not.toHaveBeenCalled();
    await flush();
    expect(generateClosetOutfitSketchMock).not.toHaveBeenCalled();
  });

  it('a sketch that finishes after the abort is cancelled in the registry, never resolved ready', async () => {
    const { getSketchJobState } = await import('../closet-sketch-job-registry');
    createStructuredResponseMock.mockResolvedValue(
      aiOutfit({ primaryTop: 'shirt-1', bottoms: 'trousers-1', footwear: 'shoes-1' }),
    );
    // The sketch hangs until the test releases it — the abort lands first.
    let resolveSketch!: (value: { imagePath: string; thumbnailPath: string; mimeType: string }) => void;
    const sketchPending = new Promise<{ imagePath: string; thumbnailPath: string; mimeType: string }>((resolve) => {
      resolveSketch = resolve;
    });
    generateClosetOutfitSketchMock.mockReturnValue(sketchPending);

    const controller = new AbortController();
    const { outfits } = await generateOutfitsLocally(generateRequest(), db, undefined, { signal: controller.signal });
    expect(outfits).toHaveLength(1);
    const jobId = outfits[0]!.sketchJobId;
    await flush();
    expect(generateClosetOutfitSketchMock).toHaveBeenCalledTimes(1);

    controller.abort();
    resolveSketch({ imagePath: 'closet-sketch/x.jpg', thumbnailPath: 'closet-sketch/x-thumb.jpg', mimeType: 'image/jpeg' });
    await flush();
    await flush();

    // The late result was not applied: the job is cancelled, not ready.
    expect(getSketchJobState(jobId)).toBe('cancelled');
  });

  it('without a signal, sketches start normally and resolve ready', async () => {
    const { getSketchJobState } = await import('../closet-sketch-job-registry');
    createStructuredResponseMock.mockResolvedValue(
      aiOutfit({ primaryTop: 'shirt-1', bottoms: 'trousers-1', footwear: 'shoes-1' }),
    );

    const { outfits } = await generateOutfitsLocally(generateRequest(), db);
    expect(outfits).toHaveLength(1);
    const jobId = outfits[0]!.sketchJobId;
    await flush();
    expect(generateClosetOutfitSketchMock).toHaveBeenCalledTimes(1);
    expect(getSketchJobState(jobId)).toBe('ready');
  });
});

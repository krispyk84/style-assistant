import { describe, expect, it, vi, beforeEach } from 'vitest';

import type { ClosetItemRow } from '@/lib/db/repositories/closet-items.repository';
import type {
  GenerateTripOutfitsRequest,
  RegenerateTripDayRequest,
  GenerateTripDayVariantsRequest,
} from '@/domain/contracts/trips.contracts';

// ── What this file is ───────────────────────────────────────────────────────
//
// C04 (Wardrobes): proves trip fullCloset generation is constrained to
// the chosen wardrobe — days contain only in-wardrobe garments, a
// wardrobe that cannot support a day's tier fails before any per-day
// choice call (never silently widening to All my closet), pinned closet
// anchors outside the wardrobe are honoured as explicit exceptions, and
// regenerate/variants keep the stored plan's scope.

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

const {
  createStructuredResponseMock,
  resolveModelConfigMock,
  getProfileMock,
  getClosetItemsMock,
  loadOwnedFragrancesMock,
  scoreLoadedFragrancesMock,
  getWardrobeCollectionByIdMock,
  getWardrobeCollectionItemIdsMock,
} = vi.hoisted(() => ({
  createStructuredResponseMock: vi.fn(),
  resolveModelConfigMock: vi.fn(),
  getProfileMock: vi.fn(),
  getClosetItemsMock: vi.fn(),
  loadOwnedFragrancesMock: vi.fn(),
  scoreLoadedFragrancesMock: vi.fn(),
  getWardrobeCollectionByIdMock: vi.fn(),
  getWardrobeCollectionItemIdsMock: vi.fn(),
}));

vi.mock('@/lib/ai/openai-client', () => ({ openAiClient: { createStructuredResponse: createStructuredResponseMock, generateImage: vi.fn() } }));
vi.mock('@/lib/ai/model-config', () => ({ resolveModelConfig: resolveModelConfigMock }));
vi.mock('@/lib/closet-ai/closet-ai-service', () => ({ localImageToDataUrl: () => 'data:image/jpeg;base64,AAAA' }));
vi.mock('@/lib/images/local-image-store', () => ({ imageUriFor: (path: string) => `file:///${path}` }));

vi.mock('@/lib/db/repositories/profiles.repository', () => ({
  getProfile: getProfileMock,
}));

vi.mock('@/lib/db/repositories/closet-items.repository', () => ({
  getClosetItems: getClosetItemsMock,
}));

vi.mock('@/lib/fragrances-ai/load-owned-fragrances', () => ({
  loadOwnedFragrancesLocally: loadOwnedFragrancesMock,
  scoreLoadedFragrancesLocally: scoreLoadedFragrancesMock,
}));

// C04: the REAL scope function runs — only its two repository reads are
// mocked, so pool filtering + the missing-wardrobe throw are exercised
// for real.
vi.mock('@/lib/db/repositories/collections.repository', () => ({
  getWardrobeCollectionById: getWardrobeCollectionByIdMock,
  getWardrobeCollectionItemIds: getWardrobeCollectionItemIdsMock,
}));

const {
  generateTripOutfitsLocally,
  regenerateTripDayLocally,
  generateTripDayVariantsLocally,
} = await import('../trip-day-generation-service');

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
    // Project Rotation Package 6 — default "available/unknown" so every
    // pre-existing fixture stays eligible without knowing about Rotation.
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

const MEMBER_IDS = ['shirt-1', 'shirt-2', 'trousers-1', 'trousers-2', 'shoes-1', 'shoes-3', 'sweater-1', 'belt-1', 'watch-1', 'sunglasses-1', 'blazer-1'];
const FULL_CLOSET = [
  row('shirt-1', 'Shirt', 'White Oxford shirt'),
  row('shirt-2', 'T-Shirt', 'Grey crewneck tee'),
  row('trousers-1', 'Trousers', 'Charcoal trousers'),
  row('trousers-2', 'Trousers', 'Navy chinos'),
  row('shoes-1', 'Shoes', 'Black Oxford shoes'),
  row('shoes-3', 'Shoes', 'Brown Oxford shoes'),
  row('shoes-2', 'Sneakers', 'White sneakers'),
  row('sweater-1', 'Sweater', 'Navy crewneck sweater'),
  row('belt-1', 'Belt', 'Brown leather belt'),
  row('watch-1', 'Watch', 'Steel watch'),
  row('sunglasses-1', 'Sunglasses', 'Black sunglasses'),
  row('blazer-1', 'Blazer', 'Navy blazer'),
  row('blazer-out', 'Blazer', 'Olive blazer'),
  row('boots-out', 'Boots', 'Brown Chelsea boots'),
];

const db = {} as never;

// One-day shape: a single smart-casual sightseeing day.
function shapeResponse() {
  return {
    days: [{ dayIndex: 0, date: '2027-03-01', dayType: 'sightseeing', formalityTier: 'smart-casual', contextTags: [] }],
  };
}

function choiceResponse(chosenIds: Record<string, string | null>) {
  return {
    days: [{ index: 0, title: 'Day look', rationale: 'Works.', chosenIds, accessoryIds: [] }],
  };
}

function tripRequest(overrides: Partial<GenerateTripOutfitsRequest> = {}): GenerateTripOutfitsRequest {
  return {
    tripId: 'trip-1',
    anchorMode: 'fullCloset',
    destination: 'Paris',
    country: 'France',
    departureDate: '2027-03-01',
    returnDate: '2027-03-01',
    travelParty: 'Solo',
    purposes: ['Leisure'],
    climateLabel: 'Mild',
    styleVibe: 'Relaxed',
    willSwim: false,
    fancyNights: false,
    workoutClothes: false,
    laundryAccess: 'No',
    shoesCount: '2',
    carryOnOnly: false,
    collectionId: 'wardrobe-1',
    ...overrides,
  };
}

const mockProfile = {
  id: 'profile-1',
  gender: 'man',
  bodyType: null,
  fitTendency: null,
  heightCm: 180,
  weightKg: 80,
  weightDistribution: null,
  skinTone: null,
  hairColor: null,
  headshotImagePath: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

beforeEach(() => {
  for (const mock of [
    createStructuredResponseMock,
    resolveModelConfigMock,
    getProfileMock,
    getClosetItemsMock,
    loadOwnedFragrancesMock,
    scoreLoadedFragrancesMock,
    getWardrobeCollectionByIdMock,
    getWardrobeCollectionItemIdsMock,
  ]) {
    mock.mockReset();
  }
  resolveModelConfigMock.mockResolvedValue({
    textModel: 'gpt-4o-mini',
    outfitSketchModel: 'gpt-image-2.6-sunburst',
    outfitSketchQuality: 'high',
    imageModelFallbacks: [],
  });
  getProfileMock.mockResolvedValue(mockProfile);
  getClosetItemsMock.mockResolvedValue(FULL_CLOSET);
  loadOwnedFragrancesMock.mockResolvedValue([]);
  scoreLoadedFragrancesMock.mockReturnValue([]);
  getWardrobeCollectionByIdMock.mockResolvedValue({
    id: 'wardrobe-1',
    name: 'Business wardrobe',
    description: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    deletedAt: null,
  });
  getWardrobeCollectionItemIdsMock.mockResolvedValue(new Set(MEMBER_IDS));
  // First structured call is the shape call; later calls are per-day
  // choice calls. Tests queue exactly the responses they expect.
  createStructuredResponseMock.mockImplementation(() => {
    const next = structuredQueue.shift();
    if (!next) throw new Error('no structured response deferred queued');
    return next.promise;
  });
});

const structuredQueue: Array<Deferred<unknown>> = [];
function queueShape() {
  const d = deferred<unknown>();
  structuredQueue.push(d);
  return d;
}
function queueChoice(chosenIds: Record<string, string | null>) {
  const d = deferred<unknown>();
  structuredQueue.push(d);
  return { deferred: d, resolve: () => d.resolve(choiceResponse(chosenIds)) };
}

describe('generateTripOutfitsLocally (fullCloset) — wardrobe-constrained generation (C04)', () => {
  it('a day contains only in-wardrobe garments', async () => {
    const dShape = queueShape();
    const choice = queueChoice({ primaryTop: 'shirt-1', bottoms: 'trousers-1', footwear: 'shoes-1' });
    const promise = generateTripOutfitsLocally(tripRequest(), db);
    dShape.resolve(shapeResponse());
    choice.resolve();
    const result = await promise;
    expect(result.days).toHaveLength(1);
    const ids = result.days[0]!.closetItemIds ?? [];
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(MEMBER_IDS).toContain(id);
    expect(createStructuredResponseMock).toHaveBeenCalledTimes(2);
  });

  it('a model pick outside the wardrobe is rejected — the day still assembles from the scoped pool', async () => {
    const dShape = queueShape();
    const choice = queueChoice({ primaryTop: 'shirt-1', bottoms: 'trousers-1', footwear: 'shoes-1', secondaryTop: 'blazer-out' });
    const promise = generateTripOutfitsLocally(tripRequest(), db);
    dShape.resolve(shapeResponse());
    choice.resolve();
    const result = await promise;
    const ids = result.days[0]!.closetItemIds ?? [];
    expect(ids).not.toContain('blazer-out');
    for (const id of ids) expect(MEMBER_IDS).toContain(id);
  });

  it('a pinned closet anchor outside the wardrobe is honoured as an explicit exception', async () => {
    const dShape = queueShape();
    const choice = queueChoice({ primaryTop: 'shirt-1', bottoms: 'trousers-1', footwear: 'shoes-1', secondaryTop: 'blazer-out' });
    const promise = generateTripOutfitsLocally(
      tripRequest({
        anchors: [{ source: 'closet', closetItemId: 'blazer-out', label: 'Olive blazer', category: 'Blazer' }],
      }),
      db,
    );
    dShape.resolve(shapeResponse());
    choice.resolve();
    const result = await promise;
    const ids = result.days[0]!.closetItemIds ?? [];
    // The pinned anchor is the one out-of-wardrobe item in the day.
    expect(ids).toContain('blazer-out');
    for (const id of ids.filter((i) => i !== 'blazer-out')) expect(MEMBER_IDS).toContain(id);
  });

  it('an empty wardrobe fails after the shape call but before any per-day choice call', async () => {
    getWardrobeCollectionItemIdsMock.mockResolvedValue(new Set<string>([]));
    const dShape = queueShape();
    const promise = generateTripOutfitsLocally(tripRequest(), db);
    dShape.resolve(shapeResponse());
    await expect(promise).rejects.toThrow("This wardrobe can't support that outfit.");
    expect(createStructuredResponseMock).toHaveBeenCalledTimes(1);
  });

  it('a wardrobe with no shoes fails the same way', async () => {
    getWardrobeCollectionItemIdsMock.mockResolvedValue(
      new Set(['shirt-1', 'shirt-2', 'trousers-1', 'trousers-2', 'sweater-1', 'belt-1', 'watch-1', 'blazer-1']),
    );
    const dShape = queueShape();
    const promise = generateTripOutfitsLocally(tripRequest(), db);
    dShape.resolve(shapeResponse());
    await expect(promise).rejects.toThrow("This wardrobe can't support that outfit.");
    expect(createStructuredResponseMock).toHaveBeenCalledTimes(1);
  });

  it('a deleted wardrobe fails honestly instead of generating from the wrong pool', async () => {
    getWardrobeCollectionByIdMock.mockResolvedValue(null);
    const promise = generateTripOutfitsLocally(tripRequest(), db);
    await expect(promise).rejects.toThrow('That wardrobe no longer exists.');
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });
});

describe('regenerateTripDayLocally (fullCloset) — wardrobe scope kept (C04)', () => {
  function regenRequest(overrides: Partial<RegenerateTripDayRequest> = {}): RegenerateTripDayRequest {
    return {
      tripId: 'trip-1',
      dayIndex: 0,
      date: '2027-03-01',
      dayType: 'sightseeing',
      formalityTier: 'smart-casual',
      destination: 'Paris',
      country: 'France',
      climateLabel: 'Mild',
      styleVibe: 'Relaxed',
      purposes: ['Leisure'],
      previousPieces: ['White Oxford shirt', 'Charcoal trousers'],
      previousShoes: 'Black Oxford shoes',
      isFullCloset: true,
      collectionId: 'wardrobe-1',
      ...overrides,
    };
  }

  it('regenerates from the scoped pool only', async () => {
    const choice = queueChoice({ primaryTop: 'shirt-2', bottoms: 'trousers-2', footwear: 'shoes-3' });
    const promise = regenerateTripDayLocally(regenRequest(), db);
    choice.resolve();
    const day = await promise;
    const ids = day.closetItemIds ?? [];
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(MEMBER_IDS).toContain(id);
    expect(createStructuredResponseMock).toHaveBeenCalledTimes(1);
  });

  it('an empty wardrobe fails before any choice call', async () => {
    getWardrobeCollectionItemIdsMock.mockResolvedValue(new Set<string>([]));
    await expect(regenerateTripDayLocally(regenRequest(), db)).rejects.toThrow(
      "This wardrobe can't support that outfit.",
    );
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });
});

describe('generateTripDayVariantsLocally — wardrobe-constrained swaps (C04)', () => {
  function variantsRequest(overrides: Partial<GenerateTripDayVariantsRequest> = {}): GenerateTripDayVariantsRequest {
    return {
      tripId: 'trip-1',
      dayIndex: 0,
      date: '2027-03-01',
      dayType: 'sightseeing',
      formalityTier: 'smart-casual',
      destination: 'Paris',
      country: 'France',
      climateLabel: 'Mild',
      styleVibe: 'Relaxed',
      purposes: ['Leisure'],
      keepItemIds: ['shirt-1', 'trousers-1'],
      swapItemIds: ['shoes-1'],
      collectionId: 'wardrobe-1',
      ...overrides,
    };
  }

  it('swap candidates come from the wardrobe only', async () => {
    const choice = queueChoice({ footwear: 'shoes-3' });
    const promise = generateTripDayVariantsLocally(variantsRequest(), db);
    choice.resolve();
    const { variants } = await promise;
    expect(variants).toHaveLength(1);
    const ids = variants[0]!.closetItemIds ?? [];
    expect(ids).toContain('shoes-3');
    expect(ids).not.toContain('boots-out');
    expect(ids).toContain('shirt-1');
    expect(ids).toContain('trousers-1');
  });

  it('a kept item that left the wardrobe fails honestly instead of being silently dropped', async () => {
    getWardrobeCollectionItemIdsMock.mockResolvedValue(new Set(MEMBER_IDS.filter((id) => id !== 'shirt-1')));
    await expect(generateTripDayVariantsLocally(variantsRequest(), db)).rejects.toThrow(
      'This day no longer matches your closet.',
    );
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });
});

describe('Project Rotation Package 6 — per-day availability enforcement (trip generation)', () => {
  it('generateTripOutfitsLocally: a sent-out shoe with no expected return is never offered for this trip day', async () => {
    getClosetItemsMock.mockResolvedValue(
      FULL_CLOSET.map((item) => (item.id === 'shoes-1' ? row(item.id, item.category, item.title, { availabilityStatus: 'at-cleaner' }) : item)),
    );
    const dShape = queueShape();
    const choice = queueChoice({ primaryTop: 'shirt-1', bottoms: 'trousers-1', footwear: 'shoes-3' });
    const promise = generateTripOutfitsLocally(tripRequest(), db);
    dShape.resolve(shapeResponse());
    choice.resolve();
    const result = await promise;
    expect(result.days[0]!.closetItemIds ?? []).not.toContain('shoes-1');
  });

  it('Package 7A.3: generateTripOutfitsLocally — a mocked provider response that names the sent-out shoe anyway (never in its offered pool) is rejected, not silently honoured', async () => {
    getClosetItemsMock.mockResolvedValue(
      FULL_CLOSET.map((item) => (item.id === 'shoes-1' ? row(item.id, item.category, item.title, { availabilityStatus: 'at-cleaner' }) : item)),
    );
    const dShape = queueShape();
    // "Hallucinated" pick: shoes-1 was excluded from this day's availability-
    // filtered pool (point 1), so the model naming it anyway must be caught
    // by the same invalid-id resolution the wardrobe-scope test above relies
    // on — never trusted straight through into the day's result.
    const choice = queueChoice({ primaryTop: 'shirt-1', bottoms: 'trousers-1', footwear: 'shoes-1' });
    const promise = generateTripOutfitsLocally(tripRequest(), db);
    dShape.resolve(shapeResponse());
    choice.resolve();
    const result = await promise;
    expect(result.days[0]!.closetItemIds ?? []).not.toContain('shoes-1');
  });

  it('generateTripOutfitsLocally: a sent-out shoe expected back BEFORE this trip day IS eligible for it — "available-future", not "right now"', async () => {
    getClosetItemsMock.mockResolvedValue(
      FULL_CLOSET.map((item) =>
        item.id === 'shoes-1' ? row(item.id, item.category, item.title, { availabilityStatus: 'at-cleaner', expectedAvailableAt: '2027-02-15' }) : item,
      ),
    );
    const dShape = queueShape();
    const choice = queueChoice({ primaryTop: 'shirt-1', bottoms: 'trousers-1', footwear: 'shoes-1' });
    const promise = generateTripOutfitsLocally(tripRequest(), db); // day date is 2027-03-01, after the expected return
    dShape.resolve(shapeResponse());
    choice.resolve();
    const result = await promise;
    expect(result.days[0]!.closetItemIds ?? []).toContain('shoes-1');
  });

  it('generateTripOutfitsLocally: a pinned "definitely bring" anchor that is currently unavailable for this day is excluded from pinning AND surfaced as an actionable conflict, never silently dropped', async () => {
    getClosetItemsMock.mockResolvedValue([
      ...FULL_CLOSET,
      row('anchor-unavailable', 'Blazer', 'Pinned unavailable blazer', { manualAvailabilityOverride: 'unavailable' }),
    ]);
    const dShape = queueShape();
    const choice = queueChoice({ primaryTop: 'shirt-1', bottoms: 'trousers-1', footwear: 'shoes-1' });
    const promise = generateTripOutfitsLocally(
      tripRequest({ anchors: [{ source: 'closet', closetItemId: 'anchor-unavailable', label: 'Pinned unavailable blazer', category: 'Blazer' }] }),
      db,
    );
    dShape.resolve(shapeResponse());
    choice.resolve();
    const result = await promise;
    expect(result.days[0]!.closetItemIds ?? []).not.toContain('anchor-unavailable');
    expect(result.days[0]!.pinnedAnchorConflict).toEqual({ closetItemId: 'anchor-unavailable', label: 'Pinned unavailable blazer' });
  });

  it('generateTripOutfitsLocally: an explicit anchorAvailabilityOverride lets the unavailable pinned anchor through with no conflict reported', async () => {
    getClosetItemsMock.mockResolvedValue([
      ...FULL_CLOSET,
      row('anchor-unavailable', 'Blazer', 'Pinned unavailable blazer', { manualAvailabilityOverride: 'unavailable' }),
    ]);
    const dShape = queueShape();
    const choice = queueChoice({ primaryTop: 'shirt-1', bottoms: 'trousers-1', footwear: 'shoes-1', secondaryTop: 'anchor-unavailable' });
    const promise = generateTripOutfitsLocally(
      tripRequest({
        anchors: [{ source: 'closet', closetItemId: 'anchor-unavailable', label: 'Pinned unavailable blazer', category: 'Blazer' }],
        anchorAvailabilityOverrides: ['anchor-unavailable'],
      }),
      db,
    );
    dShape.resolve(shapeResponse());
    choice.resolve();
    const result = await promise;
    expect(result.days[0]!.closetItemIds ?? []).toContain('anchor-unavailable');
    expect(result.days[0]!.pinnedAnchorConflict ?? null).toBeNull();
  });

  it('regenerateTripDayLocally: respects this day\'s own date for availability, same as first generation', async () => {
    getClosetItemsMock.mockResolvedValue(
      FULL_CLOSET.map((item) => (item.id === 'shoes-1' ? row(item.id, item.category, item.title, { manualAvailabilityOverride: 'unavailable' }) : item)),
    );
    const choice = queueChoice({ primaryTop: 'shirt-2', bottoms: 'trousers-2', footwear: 'shoes-3' });
    const promise = regenerateTripDayLocally(
      { tripId: 'trip-1', dayIndex: 0, date: '2027-03-01', dayType: 'sightseeing', formalityTier: 'smart-casual', destination: 'Paris', country: 'France', climateLabel: 'Mild', styleVibe: 'Relaxed', purposes: ['Leisure'], previousPieces: ['White Oxford shirt', 'Charcoal trousers'], previousShoes: 'Black Oxford shoes', isFullCloset: true, collectionId: 'wardrobe-1' },
      db,
    );
    choice.resolve();
    const day = await promise;
    expect(day.closetItemIds ?? []).not.toContain('shoes-1');
  });

  it('regenerateTripDayLocally: resolving a pinnedAnchorConflict via anchorItemId + anchorAvailabilityOverride forces the anchor back in and clears the conflict', async () => {
    getClosetItemsMock.mockResolvedValue([
      ...FULL_CLOSET,
      row('anchor-unavailable', 'Blazer', 'Pinned unavailable blazer', { manualAvailabilityOverride: 'unavailable' }),
    ]);
    const choice = queueChoice({ primaryTop: 'anchor-unavailable', bottoms: 'trousers-2', footwear: 'shoes-3' });
    const promise = regenerateTripDayLocally(
      {
        tripId: 'trip-1', dayIndex: 0, date: '2027-03-01', dayType: 'sightseeing', formalityTier: 'smart-casual',
        destination: 'Paris', country: 'France', climateLabel: 'Mild', styleVibe: 'Relaxed', purposes: ['Leisure'],
        previousPieces: ['White Oxford shirt', 'Charcoal trousers'], previousShoes: 'Black Oxford shoes',
        isFullCloset: true, collectionId: 'wardrobe-1',
        anchorItemId: 'anchor-unavailable', anchorAvailabilityOverride: true,
      },
      db,
    );
    choice.resolve();
    const day = await promise;
    expect(day.closetItemIds ?? []).toContain('anchor-unavailable');
    expect(day.pinnedAnchorConflict ?? null).toBeNull();
  });

  it('regenerateTripDayLocally: an anchorItemId WITHOUT an override still surfaces the conflict rather than silently dropping it', async () => {
    getClosetItemsMock.mockResolvedValue([
      ...FULL_CLOSET,
      row('anchor-unavailable', 'Blazer', 'Pinned unavailable blazer', { manualAvailabilityOverride: 'unavailable' }),
    ]);
    const choice = queueChoice({ primaryTop: 'shirt-2', bottoms: 'trousers-2', footwear: 'shoes-3' });
    const promise = regenerateTripDayLocally(
      {
        tripId: 'trip-1', dayIndex: 0, date: '2027-03-01', dayType: 'sightseeing', formalityTier: 'smart-casual',
        destination: 'Paris', country: 'France', climateLabel: 'Mild', styleVibe: 'Relaxed', purposes: ['Leisure'],
        previousPieces: ['White Oxford shirt', 'Charcoal trousers'], previousShoes: 'Black Oxford shoes',
        isFullCloset: true, collectionId: 'wardrobe-1',
        anchorItemId: 'anchor-unavailable',
      },
      db,
    );
    choice.resolve();
    const day = await promise;
    expect(day.closetItemIds ?? []).not.toContain('anchor-unavailable');
    expect(day.pinnedAnchorConflict).toEqual({ closetItemId: 'anchor-unavailable', label: 'Pinned unavailable blazer' });
  });

  it('generateTripDayVariantsLocally: an unavailable item is never offered as a new swap candidate for this day', async () => {
    getClosetItemsMock.mockResolvedValue(
      FULL_CLOSET.map((item) => (item.id === 'shoes-3' ? row(item.id, item.category, item.title, { manualAvailabilityOverride: 'unavailable' }) : item)),
    );
    // shoes-3 is the only other in-wardrobe formal shoe; with it
    // unavailable, there is no eligible swap candidate left for footwear.
    await expect(
      generateTripDayVariantsLocally(
        { tripId: 'trip-1', dayIndex: 0, date: '2027-03-01', dayType: 'sightseeing', formalityTier: 'smart-casual', destination: 'Paris', country: 'France', climateLabel: 'Mild', styleVibe: 'Relaxed', purposes: ['Leisure'], keepItemIds: ['shirt-1', 'trousers-1'], swapItemIds: ['shoes-1'], collectionId: 'wardrobe-1' },
        db,
      ),
    ).rejects.toThrow('Your closet does not have another item in the same category to swap in.');
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });

  it('generateTripDayVariantsLocally: a kept item stays in the variant even if it has since become unavailable', async () => {
    getClosetItemsMock.mockResolvedValue(
      FULL_CLOSET.map((item) => (item.id === 'shirt-1' ? row(item.id, item.category, item.title, { manualAvailabilityOverride: 'unavailable' }) : item)),
    );
    const choice = queueChoice({ footwear: 'shoes-3' });
    const promise = generateTripDayVariantsLocally(
      { tripId: 'trip-1', dayIndex: 0, date: '2027-03-01', dayType: 'sightseeing', formalityTier: 'smart-casual', destination: 'Paris', country: 'France', climateLabel: 'Mild', styleVibe: 'Relaxed', purposes: ['Leisure'], keepItemIds: ['shirt-1', 'trousers-1'], swapItemIds: ['shoes-1'], collectionId: 'wardrobe-1' },
      db,
    );
    choice.resolve();
    const { variants } = await promise;
    expect(variants[0]!.closetItemIds ?? []).toContain('shirt-1');
  });
});

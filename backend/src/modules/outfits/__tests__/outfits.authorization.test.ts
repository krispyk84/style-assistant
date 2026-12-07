import { describe, it, expect, vi, beforeEach } from 'vitest';

// Phase 01B — authorization regression tests for the ACTIVE sketch path
// (re-audit defect D1).
//
// GET /outfits/:id/sketch/:tier is the one outfits endpoint the local-first
// app still calls at runtime: saved/week-plan outfits render their sketch
// as a plain image URL (lib/saved-outfits-storage.ts,
// lib/week-plan-storage.ts). Service-layer tests: the route adds requireAuth
// (401 for unauthenticated callers, covered by
// middleware/__tests__/auth.test.ts); these tests cover the ownership checks
// an authenticated caller must still pass. Every test uses controlled
// fixture accounts/resources only — no real user data.
//
// Deliberately scoped to the sketch path: POST /outfits/generate,
// POST /outfits/:id/regenerate-tier, GET /outfits/:id and the rest of the
// outfits surface are fallback-only (the local-first service never calls
// them) and are flagged for retirement with the Render backend, not
// repaired here — see the Phase 01B coordinator report.

const findOutfitRequestOwner = vi.fn();
const findGeneratedOutfit = vi.fn();
const findTierSketch = vi.fn();
const upsertGeneratedOutfit = vi.fn();
const findHistoryRequestIdsBeyondLimit = vi.fn();

vi.mock('../outfits.repository.js', () => ({
  outfitsRepository: {
    findOutfitRequestOwner,
    findGeneratedOutfit,
    findTierSketch,
    upsertGeneratedOutfit,
    findHistoryRequestIdsBeyondLimit,
    findOutfitHistory: vi.fn(),
    deleteOutfit: vi.fn(),
    findProtectedRequestIds: vi.fn(),
    deleteOutfitsByRequestIds: vi.fn(),
    updateTierSketch: vi.fn(),
  },
}));

const uploadsFindById = vi.fn();

vi.mock('../../uploads/uploads.repository.js', () => ({
  uploadsRepository: { findById: uploadsFindById },
}));

const profileFindById = vi.fn();
const profileFindByUserId = vi.fn();

vi.mock('../../profile/profile.repository.js', () => ({
  profileRepository: { findById: profileFindById, findByUserId: profileFindByUserId },
}));

const createStructuredResponse = vi.fn();

vi.mock('../../../ai/openai-client.js', () => ({
  openAiClient: { createStructuredResponse },
}));

const retrieveGuidance = vi.fn();

vi.mock('../../style-guides/style-guide.service.js', () => ({
  styleGuideService: { retrieveGuidance },
}));

vi.mock('../../seasonal-trends/seasonal-trends.service.js', () => ({
  seasonalTrendsService: { getCurrentTrendProfile: vi.fn() },
}));

vi.mock('../../seasonal-trends/trend-feedback.service.js', () => ({
  trendFeedbackService: { getFeedbackMap: vi.fn() },
}));

const queueSketchesForOutfit = vi.fn();
const queueSketchForTier = vi.fn();

vi.mock('../tier-sketch.service.js', () => ({
  tierSketchService: { queueSketchesForOutfit, queueSketchForTier },
}));

const loadOwnedFragrances = vi.fn();

vi.mock('../../fragrances/fragrance-recommendation-integration.js', () => ({
  loadOwnedFragrances,
  scoreLoadedFragrances: vi.fn().mockReturnValue([]),
}));

vi.mock('../../closet/closet-index.js', () => ({
  buildClosetIndex: vi.fn().mockResolvedValue({ itemsById: new Map() }),
}));

vi.mock('../../closet/closet.repository.js', () => ({
  closetRepository: { getItems: vi.fn().mockResolvedValue([]) },
}));

const { outfitsService } = await import('../outfits.service.js');
import { HttpError } from '../../../lib/http-error.js';

const OWNER = 'user-owner';
const OTHER = 'user-other';

async function expectHttpError(promise: Promise<unknown>, statusCode: number, code: string) {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).statusCode).toBe(statusCode);
    expect((error as HttpError).code).toBe(code);
    return;
  }
  throw new Error(`Expected HttpError ${statusCode} ${code}, but the call succeeded`);
}

beforeEach(() => {
  for (const fn of [findOutfitRequestOwner, findGeneratedOutfit, findTierSketch]) {
    fn.mockReset();
  }
});

describe('outfitsService.getTierSketch — D1 ownership (active sketch path)', () => {
  it('serves the sketch to its owner', async () => {
    findOutfitRequestOwner.mockResolvedValue({ supabaseUserId: OWNER });
    findTierSketch.mockResolvedValue({
      sketchStatus: 'ready',
      sketchMimeType: 'image/jpeg',
      sketchImageData: Buffer.from('fake-image-bytes'),
    });

    const sketch = await outfitsService.getTierSketch('req-1', 'casual', OWNER);

    expect(sketch).toMatchObject({ mimeType: 'image/jpeg' });
    expect(findOutfitRequestOwner).toHaveBeenCalledWith('req-1');
    expect(findTierSketch).toHaveBeenCalledWith('req-1', 'casual');
  });

  it('serves a legacy ownerless sketch to an authenticated caller', async () => {
    findOutfitRequestOwner.mockResolvedValue({ supabaseUserId: null });
    findTierSketch.mockResolvedValue({
      sketchStatus: 'ready',
      sketchMimeType: 'image/jpeg',
      sketchImageData: Buffer.from('fake-image-bytes'),
    });

    const sketch = await outfitsService.getTierSketch('req-1', 'casual', OWNER);

    expect(sketch).toMatchObject({ mimeType: 'image/jpeg' });
  });

  it('rejects an authenticated caller who does not own the outfit (403), before any sketch work', async () => {
    findOutfitRequestOwner.mockResolvedValue({ supabaseUserId: OWNER });

    await expectHttpError(outfitsService.getTierSketch('req-1', 'casual', OTHER), 403, 'FORBIDDEN');
    expect(findTierSketch).not.toHaveBeenCalled();
  });

  it('returns 404 for a missing outfit request', async () => {
    findOutfitRequestOwner.mockResolvedValue(null);

    await expectHttpError(outfitsService.getTierSketch('req-missing', 'casual', OWNER), 404, 'OUTFIT_SKETCH_NOT_FOUND');
    expect(findTierSketch).not.toHaveBeenCalled();
  });

  it('returns 404 when the owner’s sketch is not ready yet', async () => {
    findOutfitRequestOwner.mockResolvedValue({ supabaseUserId: OWNER });
    findTierSketch.mockResolvedValue({ sketchStatus: 'pending', sketchImageData: null, sketchStorageKey: null });

    await expectHttpError(outfitsService.getTierSketch('req-1', 'casual', OWNER), 404, 'OUTFIT_SKETCH_NOT_FOUND');
  });

  it('returns the storage redirect for a legacy filesystem sketch owned by the caller', async () => {
    findOutfitRequestOwner.mockResolvedValue({ supabaseUserId: OWNER });
    findTierSketch.mockResolvedValue({
      sketchStatus: 'ready',
      sketchImageData: null,
      sketchStorageKey: 'closet-sketch/abc.jpg',
    });

    const sketch = await outfitsService.getTierSketch('req-1', 'casual', OWNER);

    expect(sketch).toMatchObject({ redirectUrl: expect.stringContaining('/media/closet-sketch/abc.jpg') });
  });
});

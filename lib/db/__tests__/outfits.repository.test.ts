import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from './test-db';
import {
  upsertGeneratedOutfit,
  findGeneratedOutfit,
  findHistoryRequestIdsBeyondLimit,
  findProtectedRequestIds,
  deleteOutfitsByRequestIds,
  deleteOutfit,
  updateTierSketch,
  type LocalOutfitResponse,
} from '../repositories/outfits.repository';
import { upsertSavedOutfit } from '../repositories/saved-outfits.repository';
import { upsertWeekPlanItemForDay } from '../repositories/week-plan-items.repository';

function freshResponse(overrides: Partial<LocalOutfitResponse> = {}): LocalOutfitResponse {
  return {
    requestId: overrides.requestId ?? `req-${Math.random().toString(36).slice(2)}`,
    status: 'completed',
    generatedAt: overrides.generatedAt ?? new Date().toISOString(),
    input: {
      anchorItemDescription: 'navy blazer',
      anchorImagePath: null,
      photoPending: false,
      selectedTiers: ['business', 'smart-casual', 'casual'],
      ...overrides.input,
    },
    recommendations: overrides.recommendations ?? [
      {
        tier: 'business',
        title: 'Business look',
        anchorItem: 'navy blazer',
        keyPieces: [],
        shoes: [],
        accessories: [],
        fitNotes: [],
        whyItWorks: 'Works',
        stylingDirection: 'Direction',
        detailNotes: [],
        sketchStatus: 'pending',
        sketchImagePath: null,
        variantIndex: 0,
      },
    ],
  };
}

describe('outfits.repository', () => {
  it('creates and reads back a generated outfit', async () => {
    const db: TestDb = createTestDb();
    const response = freshResponse();
    await upsertGeneratedOutfit(response, db);

    const fetched = await findGeneratedOutfit(response.requestId, db);
    expect(fetched?.recommendations).toHaveLength(1);
    expect(fetched?.recommendations[0]!.title).toBe('Business look');
    expect(fetched?.input.anchorItemDescription).toBe('navy blazer');
  });

  describe('additive per-tier upsert', () => {
    it('accumulates tiers across sequential single-tier calls instead of overwriting', async () => {
      const db: TestDb = createTestDb();
      const requestId = 'req-additive';

      await upsertGeneratedOutfit(
        freshResponse({
          requestId,
          recommendations: [
            { tier: 'business', title: 'Business', anchorItem: 'a', keyPieces: [], shoes: [], accessories: [], fitNotes: [], whyItWorks: 'w', stylingDirection: 'd', detailNotes: [], sketchStatus: 'pending', sketchImagePath: null, variantIndex: 0 },
          ],
        }),
        db,
      );
      await upsertGeneratedOutfit(
        freshResponse({
          requestId,
          recommendations: [
            { tier: 'casual', title: 'Casual', anchorItem: 'a', keyPieces: [], shoes: [], accessories: [], fitNotes: [], whyItWorks: 'w', stylingDirection: 'd', detailNotes: [], sketchStatus: 'pending', sketchImagePath: null, variantIndex: 0 },
          ],
        }),
        db,
      );

      const fetched = await findGeneratedOutfit(requestId, db);
      const tiers = fetched?.recommendations.map((r) => r.tier).sort();
      expect(tiers).toEqual(['business', 'casual']);
    });

    it('re-upserting the same tier replaces only that tier, leaving siblings untouched', async () => {
      const db: TestDb = createTestDb();
      const requestId = 'req-replace-one';

      await upsertGeneratedOutfit(
        freshResponse({
          requestId,
          recommendations: [
            { tier: 'business', title: 'Business v1', anchorItem: 'a', keyPieces: [], shoes: [], accessories: [], fitNotes: [], whyItWorks: 'w', stylingDirection: 'd', detailNotes: [], sketchStatus: 'pending', sketchImagePath: null, variantIndex: 0 },
            { tier: 'casual', title: 'Casual v1', anchorItem: 'a', keyPieces: [], shoes: [], accessories: [], fitNotes: [], whyItWorks: 'w', stylingDirection: 'd', detailNotes: [], sketchStatus: 'pending', sketchImagePath: null, variantIndex: 0 },
          ],
        }),
        db,
      );
      await upsertGeneratedOutfit(
        freshResponse({
          requestId,
          recommendations: [
            { tier: 'business', title: 'Business v2', anchorItem: 'a', keyPieces: [], shoes: [], accessories: [], fitNotes: [], whyItWorks: 'w', stylingDirection: 'd', detailNotes: [], sketchStatus: 'ready', sketchImagePath: 'p.jpg', variantIndex: 1 },
          ],
        }),
        db,
      );

      const fetched = await findGeneratedOutfit(requestId, db);
      const business = fetched?.recommendations.find((r) => r.tier === 'business');
      const casual = fetched?.recommendations.find((r) => r.tier === 'casual');
      expect(business?.title).toBe('Business v2');
      expect(business?.variantIndex).toBe(1);
      expect(casual?.title).toBe('Casual v1');
    });
  });

  it('persists closetItemIds and framework per tier across a reload (D8)', async () => {
    const db: TestDb = createTestDb();
    const requestId = 'req-d8';
    const framework = {
      frameworkLabel: 'Smart Casual',
      slots: [{ label: 'Top', items: [{ title: 'White shirt', closetItemId: 'shirt-1' }] }],
    };
    await upsertGeneratedOutfit(
      freshResponse({
        requestId,
        recommendations: [
          { tier: 'business', title: 'Business', anchorItem: 'a', keyPieces: [], shoes: [], accessories: [], fitNotes: [], whyItWorks: 'w', stylingDirection: 'd', detailNotes: [], sketchStatus: 'pending', sketchImagePath: null, variantIndex: 0, closetItemIds: ['shirt-1', 'trousers-1'], framework },
        ],
      }),
      db,
    );

    const fetched = await findGeneratedOutfit(requestId, db);
    expect(fetched?.recommendations[0]?.closetItemIds).toEqual(['shirt-1', 'trousers-1']);
    expect(fetched?.recommendations[0]?.framework).toEqual(framework);
  });

  it('a single-tier re-upsert preserves a sibling tier’s closetItemIds and framework (D8 merge)', async () => {
    const db: TestDb = createTestDb();
    const requestId = 'req-d8-merge';
    const framework = {
      frameworkLabel: 'Smart Casual',
      slots: [{ label: 'Top', items: [{ title: 'White shirt', closetItemId: 'shirt-1' }] }],
    };
    await upsertGeneratedOutfit(
      freshResponse({
        requestId,
        recommendations: [
          { tier: 'business', title: 'Business v1', anchorItem: 'a', keyPieces: [], shoes: [], accessories: [], fitNotes: [], whyItWorks: 'w', stylingDirection: 'd', detailNotes: [], sketchStatus: 'pending', sketchImagePath: null, variantIndex: 0, closetItemIds: ['shirt-1'], framework },
        ],
      }),
      db,
    );
    await upsertGeneratedOutfit(
      freshResponse({
        requestId,
        recommendations: [
          { tier: 'casual', title: 'Casual', anchorItem: 'a', keyPieces: [], shoes: [], accessories: [], fitNotes: [], whyItWorks: 'w', stylingDirection: 'd', detailNotes: [], sketchStatus: 'pending', sketchImagePath: null, variantIndex: 0 },
        ],
      }),
      db,
    );

    const fetched = await findGeneratedOutfit(requestId, db);
    expect(fetched?.recommendations.find((r) => r.tier === 'business')?.closetItemIds).toEqual(['shirt-1']);
    expect(fetched?.recommendations.find((r) => r.tier === 'business')?.framework).toEqual(framework);
    expect(fetched?.recommendations.find((r) => r.tier === 'casual')?.closetItemIds).toBeUndefined();
  });

  it('updateTierSketch updates only the targeted tier row', async () => {
    const db: TestDb = createTestDb();
    const requestId = 'req-sketch';
    await upsertGeneratedOutfit(
      freshResponse({
        requestId,
        recommendations: [
          { tier: 'business', title: 'Business', anchorItem: 'a', keyPieces: [], shoes: [], accessories: [], fitNotes: [], whyItWorks: 'w', stylingDirection: 'd', detailNotes: [], sketchStatus: 'pending', sketchImagePath: null, variantIndex: 0 },
          { tier: 'casual', title: 'Casual', anchorItem: 'a', keyPieces: [], shoes: [], accessories: [], fitNotes: [], whyItWorks: 'w', stylingDirection: 'd', detailNotes: [], sketchStatus: 'pending', sketchImagePath: null, variantIndex: 0 },
        ],
      }),
      db,
    );

    await updateTierSketch(requestId, 'business', { sketchStatus: 'ready', sketchImagePath: 'sketches/business.jpg' }, db);

    const fetched = await findGeneratedOutfit(requestId, db);
    expect(fetched?.recommendations.find((r) => r.tier === 'business')?.sketchImagePath).toBe('sketches/business.jpg');
    expect(fetched?.recommendations.find((r) => r.tier === 'casual')?.sketchStatus).toBe('pending');
  });

  it('deleteOutfit removes the request and its tiers', async () => {
    const db: TestDb = createTestDb();
    const response = freshResponse();
    await upsertGeneratedOutfit(response, db);
    expect(await deleteOutfit(response.requestId, db)).toBe(true);
    expect(await findGeneratedOutfit(response.requestId, db)).toBeNull();
    expect(await deleteOutfit(response.requestId, db)).toBe(false);
  });

  describe('history pruning', () => {
    it('findHistoryRequestIdsBeyondLimit returns ids beyond the keep count, oldest first', async () => {
      const db: TestDb = createTestDb();
      for (let i = 0; i < 5; i++) {
        await upsertGeneratedOutfit(freshResponse({ requestId: `req-${i}`, generatedAt: new Date(2026, 0, i + 1).toISOString() }), db);
      }
      const beyond = await findHistoryRequestIdsBeyondLimit(3, db);
      expect(beyond).toEqual(['req-1', 'req-0']);
    });

    it('findProtectedRequestIds excludes favourited/week-planned requestIds from pruning', async () => {
      const db: TestDb = createTestDb();
      await upsertGeneratedOutfit(freshResponse({ requestId: 'req-favourited' }), db);
      await upsertGeneratedOutfit(freshResponse({ requestId: 'req-weekplanned' }), db);
      await upsertGeneratedOutfit(freshResponse({ requestId: 'req-unprotected' }), db);

      await upsertSavedOutfit({ id: 'fav-1', requestId: 'req-favourited', source: 'create-a-look', input: {}, recommendation: {}, savedAt: new Date() }, db);
      await upsertWeekPlanItemForDay({ id: 'wp-1', dayKey: '2026-01-01', dayLabel: 'Thursday', source: 'create-a-look', requestId: 'req-weekplanned', input: {}, recommendation: {}, assignedAt: new Date() }, db);

      const protectedIds = await findProtectedRequestIds(['req-favourited', 'req-weekplanned', 'req-unprotected'], db);
      expect(protectedIds.has('req-favourited')).toBe(true);
      expect(protectedIds.has('req-weekplanned')).toBe(true);
      expect(protectedIds.has('req-unprotected')).toBe(false);
    });

    it('deleteOutfitsByRequestIds deletes only the given ids and reports the count', async () => {
      const db: TestDb = createTestDb();
      await upsertGeneratedOutfit(freshResponse({ requestId: 'req-a' }), db);
      await upsertGeneratedOutfit(freshResponse({ requestId: 'req-b' }), db);
      await upsertGeneratedOutfit(freshResponse({ requestId: 'req-c' }), db);

      const deletedCount = await deleteOutfitsByRequestIds(['req-a', 'req-b'], db);
      expect(deletedCount).toBe(2);
      expect(await findGeneratedOutfit('req-a', db)).toBeNull();
      expect(await findGeneratedOutfit('req-c', db)).not.toBeNull();
    });
  });
});

import { describe, it, expect } from 'vitest';
import { buildLookRouteParams, parseLookInput } from '@/lib/look-route';
import { buildGenerateOutfitsHref } from '@/lib/closet-outfits-route';
import { buildTripDayGenerationParams, buildStoredTripPlanFromDraft } from '@/app/trip-results-mappers';
import type { CreateLookInput } from '@/types/look-request';
import type { TripDraft } from '@/lib/trip-draft-storage';

// C04: collectionId must survive every hop the request travels — the
// Create-a-look route params, the Build-from-closet href, and the trip
// draft → generation-params / stored-plan mappers. A dropped id anywhere
// here would silently generate from All my closet.

function lookInput(overrides: Partial<CreateLookInput> = {}): CreateLookInput {
  const base: CreateLookInput = {
    anchorItems: [],
    anchorItemDescription: 'Navy blazer',
    anchorImage: null,
    uploadedAnchorImage: null,
    photoPending: false,
    selectedTiers: ['business'],
    closetOnly: true,
    collectionId: 'wardrobe-1',
  };
  // The Partial spread would widen required nullable fields to include
  // undefined; re-pin anchorImage explicitly.
  return { ...base, ...overrides, anchorImage: overrides.anchorImage ?? base.anchorImage };
}

describe('collectionId route plumbing', () => {
  it('Create-a-look: buildLookRouteParams → parseLookInput round-trips the wardrobe id', () => {
    const params = buildLookRouteParams('req-1', lookInput());
    expect(params.collectionId).toBe('wardrobe-1');
    const parsed = parseLookInput(params);
    expect(parsed?.collectionId).toBe('wardrobe-1');
    expect(parsed?.closetOnly).toBe(true);
  });

  it('Create-a-look: absent collectionId parses as null (All my closet)', () => {
    const params = buildLookRouteParams('req-1', lookInput({ collectionId: null }));
    expect(params.collectionId).toBeUndefined();
    expect(parseLookInput(params)?.collectionId).toBeNull();
  });

  it('Build-from-closet: href carries the wardrobe id', () => {
    const href = buildGenerateOutfitsHref('smart-casual', undefined, 5, 'wardrobe-2');
    expect(href.params.collectionId).toBe('wardrobe-2');
    const noWardrobe = buildGenerateOutfitsHref('smart-casual');
    expect(noWardrobe.params.collectionId).toBeUndefined();
  });

  it('Trip: draft collectionId reaches the generation params and the stored plan', () => {
    const draft: TripDraft = {
      draftId: 'd1',
      destinationLabel: 'Paris',
      country: 'France',
      departureDate: '2027-03-01',
      returnDate: '2027-03-05',
      numDays: 5,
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
      pendingAnchorMode: 'fullCloset',
      collectionId: 'wardrobe-3',
      createdAt: new Date().toISOString(),
    };
    const params = buildTripDayGenerationParams({
      tripId: 't1',
      draft,
      dayIndex: 0,
      previousDaysSummary: [],
      usedOuterwear: [],
      usedFootwear: [],
      usedAnchorItemIds: [],
    });
    expect(params.collectionId).toBe('wardrobe-3');
    expect(params.anchorMode).toBe('fullCloset');
    expect(buildStoredTripPlanFromDraft('t1', draft).collectionId).toBe('wardrobe-3');
  });

  it('Trip: a draft without a wardrobe yields null collectionId', () => {
    const draft: TripDraft = {
      draftId: 'd1',
      destinationLabel: 'Paris',
      country: 'France',
      departureDate: '2027-03-01',
      returnDate: '2027-03-05',
      numDays: 5,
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
      createdAt: new Date().toISOString(),
    };
    const params = buildTripDayGenerationParams({
      tripId: 't1',
      draft,
      dayIndex: 0,
      previousDaysSummary: [],
      usedOuterwear: [],
      usedFootwear: [],
      usedAnchorItemIds: [],
    });
    expect(params.collectionId).toBeNull();
    expect(buildStoredTripPlanFromDraft('t1', draft).collectionId).toBeNull();
  });
});

describe('collectionId submit threading (C04 Commit 9)', () => {
  it('Create-a-look: buildSubmitRouteParams carries the wardrobe id into the route params', async () => {
    const { buildSubmitRouteParams } = await import('@/components/forms/createLookRequest-mappers');
    const params = buildSubmitRouteParams({
      populatedAnchorItems: [],
      vibeKeywords: '',
      selectedTiers: ['business'],
      shouldAddAnchorToCloset: false,
      weatherContext: null,
      manualSeason: null,
      includeBag: false,
      includeHat: false,
      closetOnly: true,
      collectionId: 'wardrobe-9',
      additionalDetails: '',
      lookCount: 1,
    });
    expect(params.collectionId).toBe('wardrobe-9');
    const parsed = parseLookInput(params);
    expect(parsed?.collectionId).toBe('wardrobe-9');
  });

  it('Create-a-look: buildSubmitRouteParams without a wardrobe parses as null', async () => {
    const { buildSubmitRouteParams } = await import('@/components/forms/createLookRequest-mappers');
    const params = buildSubmitRouteParams({
      populatedAnchorItems: [],
      vibeKeywords: '',
      selectedTiers: ['business'],
      shouldAddAnchorToCloset: false,
      weatherContext: null,
      manualSeason: null,
      includeBag: false,
      includeHat: false,
      closetOnly: false,
      additionalDetails: '',
      lookCount: 1,
    });
    expect(params.collectionId).toBeUndefined();
    expect(parseLookInput(params)?.collectionId).toBeNull();
  });
});

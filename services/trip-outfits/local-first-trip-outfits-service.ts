// On-device implementation of the trip-outfits service, as part of the
// local-first migration's Trips phase. Mirrors api-trip-outfits-service.ts's
// calling convention (methods return the value directly or throw).
//
// Request/response mapping is close to a direct pass-through here: the
// frontend's GenerateTripOutfitsParams/TripAnchorInput shapes (trip-outfit-
// types.ts) are already structurally identical to the shared domain
// contract's GenerateTripOutfitsRequest/TripAnchorInputDto (domain/contracts/
// trips.contracts.ts) -- unlike Create a Look, there's no anchor-image-shape
// translation needed here.

import { db } from '@/lib/db/client';
import { recordAiUsage } from '@/lib/ai/usage-tracker';
import { getProfile } from '@/lib/db/repositories/profiles.repository';
import { imageUriFor } from '@/lib/images/local-image-store';
import { localImageToDataUrl } from '@/lib/closet-ai/closet-ai-service';
import {
  generateTripOutfitsLocally,
  regenerateTripDayLocally,
  generateTripDayVariantsLocally,
  updateTripDayAccessoriesLocally,
} from '@/lib/trips-ai/trip-day-generation-service';
import { startDaySketchLocally, getDaySketchStatusLocally } from '@/lib/trips-ai/trip-day-sketch-service';
import { buildSubjectRenderingBrief } from '@/domain/closet/body-type-severity';
import type {
  GenerateTripDayVariantsParams,
  GenerateTripOutfitsParams,
  GenerateTripOutfitsResponse,
  RegenerateTripDayParams,
  TripDaySketchResponse,
  TripDaySketchStatusResponse,
  TripOutfitDay,
  UpdateTripDayAccessoriesParams,
  UpdateTripDayAccessoriesResponse,
} from './trip-outfit-types';
import type { TripOutfitDayDto } from '@/domain/contracts/trips.contracts';

// dayType is the fixed day-type enum at runtime (zod-validated by the
// shared trips schemas upstream) -- the domain contract types it loosely as
// `string` since domain/contracts/ has no dependency on the frontend's own
// TripDayType union.
function toClientDay(day: TripOutfitDayDto): TripOutfitDay {
  return { ...day, dayType: day.dayType as TripOutfitDay['dayType'], sketchStatus: 'not_started', feedback: null };
}

export const localFirstTripOutfitsService = {
  async generateTripOutfits(params: GenerateTripOutfitsParams): Promise<GenerateTripOutfitsResponse> {
    const result = await generateTripOutfitsLocally(params, db, recordAiUsage);
    return { tripId: result.tripId, days: result.days.map(toClientDay) };
  },

  async regenerateDay(params: RegenerateTripDayParams): Promise<TripOutfitDay> {
    const day = await regenerateTripDayLocally(params, db, recordAiUsage);
    return toClientDay(day);
  },

  async generateDayVariants(params: GenerateTripDayVariantsParams): Promise<TripOutfitDay[]> {
    const result = await generateTripDayVariantsLocally(params, db, recordAiUsage);
    return result.variants.map(toClientDay);
  },

  async updateDayAccessories(params: UpdateTripDayAccessoriesParams): Promise<UpdateTripDayAccessoriesResponse> {
    return updateTripDayAccessoriesLocally(params, db);
  },

  async startDaySketch(params: {
    destination: string;
    dayTitle: string;
    climateLabel: string;
    pieces: string[];
    shoes: string;
    accessories: string[];
    bag?: string | null;
  }): Promise<TripDaySketchResponse> {
    const profile = await getProfile(db);
    // Same identity-reference resolution as closet-outfit-sketch-service.ts's
    // resolveHeadshotDataUrl — a real, previously-confirmed gap: trip-day
    // sketches never resolved or attached the user's headshot at all, unlike
    // every other personalized generation workflow.
    const headshotDataUrl = profile?.headshotImagePath
      ? (profile.headshotImagePath.startsWith('data:') ? profile.headshotImagePath : localImageToDataUrl(imageUriFor(profile.headshotImagePath)))
      : null;
    const subjectBrief = buildSubjectRenderingBrief({
      gender: profile?.gender ?? null,
      bodyType: profile?.bodyType ?? null,
      fitTendency: profile?.fitTendency ?? null,
      heightCm: profile?.heightCm ?? null,
      weightKg: profile?.weightKg ?? null,
      weightDistribution: profile?.weightDistribution ?? null,
      skinTone: profile?.skinTone ?? null,
      hairColor: profile?.hairColor ?? null,
      hasIdentityReference: Boolean(headshotDataUrl),
    }).block;

    const jobId = await startDaySketchLocally({ ...params, subjectBrief, headshotDataUrl }, recordAiUsage);
    return { jobId };
  },

  async getDaySketchStatus(jobId: string): Promise<TripDaySketchStatusResponse> {
    return getDaySketchStatusLocally(jobId);
  },
};

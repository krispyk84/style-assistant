export type {
  GenerateTripDayVariantsParams,
  GenerateTripDayVariantsResponse,
  GenerateTripOutfitsParams,
  GenerateTripOutfitsResponse,
  RegenerateTripDayParams,
  RegenerateTripDayResponse,
  TripAnchorInput,
  TripDaySketchResponse,
  TripDaySketchStatusResponse,
  TripDayType,
  TripOutfitDay,
  UpdateTripDayAccessoriesParams,
  UpdateTripDayAccessoriesResponse,
} from './trip-outfit-types';

import { tripOutfitsService as apiTripOutfitsService } from './api-trip-outfits-service';

type TripOutfitsService = typeof apiTripOutfitsService;

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import.
function resolveTripOutfitsService(): TripOutfitsService {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/trip-outfits/local-first-trip-outfits-service').localFirstTripOutfitsService;
  } catch {
    return apiTripOutfitsService;
  }
}

export const tripOutfitsService: TripOutfitsService = resolveTripOutfitsService();

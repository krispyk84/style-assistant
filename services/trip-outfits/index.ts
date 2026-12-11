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

type TripOutfitsService = typeof import('./local-first-trip-outfits-service').localFirstTripOutfitsService;

// Backend removed (no server-side code) -- local-first is the only real
// implementation now; there was never a mock variant for this domain. The
// require() stays runtime-only (never a top-level import): the
// local-first module transitively imports expo-sqlite, which vitest's
// transform cannot parse, so any test that imports this module unmocked
// needs the catch below to resolve to something vitest CAN load -- a
// stub that throws clearly if actually called, never reached in the real
// app (the require() always succeeds there). `any` args/`never` returns
// are deliberately permissive — this stub only needs to satisfy
// TripOutfitsService's shape, never actually run.
function unavailable(): Promise<never> {
  return Promise.reject(new Error('Trip outfit generation is unavailable in this environment.'));
}
const unavailableTripOutfitsService: TripOutfitsService = {
  generateTripOutfits: unavailable as TripOutfitsService['generateTripOutfits'],
  regenerateDay: unavailable as TripOutfitsService['regenerateDay'],
  generateDayVariants: unavailable as TripOutfitsService['generateDayVariants'],
  updateDayAccessories: unavailable as TripOutfitsService['updateDayAccessories'],
  startDaySketch: unavailable as TripOutfitsService['startDaySketch'],
  getDaySketchStatus: unavailable as TripOutfitsService['getDaySketchStatus'],
};

function resolveTripOutfitsService(): TripOutfitsService {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/trip-outfits/local-first-trip-outfits-service').localFirstTripOutfitsService;
  } catch {
    return unavailableTripOutfitsService;
  }
}

export const tripOutfitsService: TripOutfitsService = resolveTripOutfitsService();

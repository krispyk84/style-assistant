import { canUseRealApi } from '@/lib/api/api-client';
import { mockTripItineraryService } from '@/services/trip-itinerary/mock-trip-itinerary-service';
import type { TripItineraryService } from '@/services/trip-itinerary/trip-itinerary-service';

// Backend removed (no server-side code) -- local-first is the only real
// implementation now. The require() stays runtime-only (never a top-level
// import): the local-first module transitively imports native modules
// vitest's transform cannot parse, so any test that imports this module
// unmocked needs the catch below to resolve to something vitest CAN load
// -- the mock service. In the real app this require() always succeeds and
// the catch is never reached.
function resolveTripItineraryService(): TripItineraryService {
  if (!canUseRealApi()) return mockTripItineraryService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/trip-itinerary/local-first-trip-itinerary-service').localFirstTripItineraryService;
  } catch {
    return mockTripItineraryService;
  }
}

export const tripItineraryService: TripItineraryService = resolveTripItineraryService();
export type { ExtractedItineraryDay, ExtractItineraryInput, ExtractItineraryResponse, ItineraryPdfAsset } from './trip-itinerary-service';

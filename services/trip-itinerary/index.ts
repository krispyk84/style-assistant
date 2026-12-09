import { canUseRealApi } from '@/lib/api/api-client';
import { apiTripItineraryService } from '@/services/trip-itinerary/api-trip-itinerary-service';
import { mockTripItineraryService } from '@/services/trip-itinerary/mock-trip-itinerary-service';
import type { TripItineraryService } from '@/services/trip-itinerary/trip-itinerary-service';

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import.
function resolveTripItineraryService(): TripItineraryService {
  if (!canUseRealApi()) return mockTripItineraryService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/trip-itinerary/local-first-trip-itinerary-service').localFirstTripItineraryService;
  } catch {
    return apiTripItineraryService;
  }
}

export const tripItineraryService: TripItineraryService = resolveTripItineraryService();
export type { ExtractedItineraryDay, ExtractItineraryInput, ExtractItineraryResponse, ItineraryPdfAsset } from './trip-itinerary-service';

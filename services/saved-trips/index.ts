import { savedTripsService as apiSavedTripsService } from './api-saved-trips-service';
import type { SavedTripDetail, SavedTripSummary, SaveTripParams } from './saved-trip-types';

export type { SavedTripDetail, SavedTripSummary, SaveTripParams };

type SavedTripsService = {
  save(params: SaveTripParams): Promise<SavedTripDetail>;
  list(): Promise<SavedTripSummary[]>;
  getById(id: string): Promise<SavedTripDetail>;
  delete(id: string): Promise<void>;
};

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import.
function resolveSavedTripsService(): SavedTripsService {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/saved-trips/local-first-saved-trips-service').localFirstSavedTripsService;
  } catch {
    return apiSavedTripsService;
  }
}

export const savedTripsService: SavedTripsService = resolveSavedTripsService();

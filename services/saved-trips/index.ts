import type { SavedTripDetail, SavedTripSummary, SaveTripParams } from './saved-trip-types';

export type { SavedTripDetail, SavedTripSummary, SaveTripParams };

type SavedTripsService = {
  save(params: SaveTripParams): Promise<SavedTripDetail>;
  list(): Promise<SavedTripSummary[]>;
  getById(id: string): Promise<SavedTripDetail>;
  delete(id: string): Promise<void>;
};

// Backend removed (no server-side code) -- local-first is the only real
// implementation now; there was never a mock variant for this domain. The
// require() stays runtime-only (never a top-level import): the
// local-first module transitively imports expo-sqlite, which vitest's
// transform cannot parse, so any test that imports this module unmocked
// needs the catch below to resolve to something vitest CAN load -- a
// stub that throws clearly if actually called, never reached in the real
// app (the require() always succeeds there).
const unavailableSavedTripsService: SavedTripsService = {
  save: () => Promise.reject(new Error('Saved trips are unavailable in this environment.')),
  list: () => Promise.reject(new Error('Saved trips are unavailable in this environment.')),
  getById: () => Promise.reject(new Error('Saved trips are unavailable in this environment.')),
  delete: () => Promise.reject(new Error('Saved trips are unavailable in this environment.')),
};

function resolveSavedTripsService(): SavedTripsService {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/saved-trips/local-first-saved-trips-service').localFirstSavedTripsService;
  } catch {
    return unavailableSavedTripsService;
  }
}

export const savedTripsService: SavedTripsService = resolveSavedTripsService();

// On-device implementation of the saved-trips service, as part of the
// local-first migration's Trips phase. Mirrors api-saved-trips-service.ts's
// own calling convention exactly (methods return the value directly or
// throw — no ApiResponse wrapper, unlike OutfitsService), since that's what
// useSavedTripsData.ts/TravelPlannerSavedTab.tsx already expect.

import { db } from '@/lib/db/client';
import { randomUuid } from '@/lib/uuid';
import {
  getSavedTrips,
  getSavedTripById,
  getSavedTripByTripId,
  upsertSavedTrip,
  deleteSavedTrip,
  type SavedTripRow,
} from '@/lib/db/repositories/saved-trips.repository';
import type { SavedTripDetail, SavedTripSummary, SaveTripParams } from './saved-trip-types';
import type { TripOutfitDay } from '@/services/trip-outfits';

function normalizeDays(raw: unknown): TripOutfitDay[] {
  const days = Array.isArray(raw) ? raw : [];
  return days.map((d) => {
    const day = d as Record<string, unknown>;
    return {
      ...(day as TripOutfitDay),
      sketchStatus: (day.sketchStatus as TripOutfitDay['sketchStatus']) ?? 'not_started',
      feedback: (day.feedback as TripOutfitDay['feedback']) ?? null,
    };
  });
}

function toSummary(row: SavedTripRow): SavedTripSummary {
  return {
    id: row.id,
    tripId: row.tripId,
    destination: row.destination,
    country: row.country,
    departureDate: row.departureDate,
    returnDate: row.returnDate,
    travelParty: row.travelParty,
    climateLabel: row.climateLabel,
    styleVibe: row.styleVibe,
    purposes: row.purposes,
    activities: row.activities ?? undefined,
    dressCode: row.dressCode ?? undefined,
    dayCount: Array.isArray(row.days) ? row.days.length : 0,
    savedAt: row.savedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toDetail(row: SavedTripRow): SavedTripDetail {
  return { ...toSummary(row), days: normalizeDays(row.days) };
}

export const localFirstSavedTripsService = {
  async save(params: SaveTripParams): Promise<SavedTripDetail> {
    const now = new Date();
    const existing = await getSavedTripByTripId(params.tripId, db);
    const row = await upsertSavedTrip(
      {
        id: existing?.id ?? randomUuid(),
        tripId: params.tripId,
        destination: params.destination,
        country: params.country,
        departureDate: params.departureDate,
        returnDate: params.returnDate,
        travelParty: params.travelParty,
        climateLabel: params.climateLabel,
        styleVibe: params.styleVibe,
        purposes: params.purposes,
        activities: params.activities ?? null,
        dressCode: params.dressCode ?? null,
        days: params.days,
        savedAt: existing?.savedAt ?? now,
        updatedAt: now,
      },
      db,
    );
    return toDetail(row);
  },

  async list(): Promise<SavedTripSummary[]> {
    const rows = await getSavedTrips(db);
    return rows.map(toSummary);
  },

  async getById(id: string): Promise<SavedTripDetail> {
    const row = await getSavedTripById(id, db);
    if (!row) throw new Error('Saved trip not found.');
    return toDetail(row);
  },

  async delete(id: string): Promise<void> {
    await deleteSavedTrip(id, db);
  },
};

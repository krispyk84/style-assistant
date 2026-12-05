// See closet-items.repository.ts's header comment for the pattern this
// (and every other domain repository) follows.

import { eq, desc } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { savedTrips } from '../schema';

export type SavedTripRow = typeof savedTrips.$inferSelect;
export type NewSavedTripRow = typeof savedTrips.$inferInsert;

export async function getSavedTrips(database: AnyVestureDb): Promise<SavedTripRow[]> {
  return database.select().from(savedTrips).orderBy(desc(savedTrips.savedAt));
}

export async function getSavedTripById(id: string, database: AnyVestureDb): Promise<SavedTripRow | null> {
  const rows = await database.select().from(savedTrips).where(eq(savedTrips.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function getSavedTripByTripId(tripId: string, database: AnyVestureDb): Promise<SavedTripRow | null> {
  const rows = await database.select().from(savedTrips).where(eq(savedTrips.tripId, tripId)).limit(1);
  return rows[0] ?? null;
}

/**
 * Upserts by `tripId` (unique), not `id` — "Save Trip" is idempotent per
 * trip: re-saving the same trip (e.g. after regenerating a day) updates the
 * existing row in place rather than creating a duplicate. `id` is only ever
 * assigned on first insert.
 */
export async function upsertSavedTrip(row: NewSavedTripRow, database: AnyVestureDb): Promise<SavedTripRow> {
  const rows = await database
    .insert(savedTrips)
    .values(row)
    .onConflictDoUpdate({
      target: savedTrips.tripId,
      set: {
        destination: row.destination,
        country: row.country,
        departureDate: row.departureDate,
        returnDate: row.returnDate,
        travelParty: row.travelParty,
        climateLabel: row.climateLabel,
        styleVibe: row.styleVibe,
        purposes: row.purposes,
        activities: row.activities,
        dressCode: row.dressCode,
        days: row.days,
        updatedAt: row.updatedAt,
      },
    })
    .returning();
  const upserted = rows[0];
  if (!upserted) throw new Error('upsertSavedTrip: insert returned no row');
  return upserted;
}

export async function deleteSavedTrip(id: string, database: AnyVestureDb): Promise<boolean> {
  const rows = await database.delete(savedTrips).where(eq(savedTrips.id, id)).returning({ id: savedTrips.id });
  return rows.length > 0;
}

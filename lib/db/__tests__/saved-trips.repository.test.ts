import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from './test-db';
import {
  getSavedTrips,
  getSavedTripById,
  getSavedTripByTripId,
  upsertSavedTrip,
  deleteSavedTrip,
} from '../repositories/saved-trips.repository';

function freshTrip(overrides: Partial<Parameters<typeof upsertSavedTrip>[0]> = {}) {
  const now = new Date();
  return {
    id: overrides.id ?? `trip-row-${Math.random().toString(36).slice(2)}`,
    tripId: 'trip-123',
    destination: 'Tokyo',
    country: 'Japan',
    departureDate: '2026-04-01',
    returnDate: '2026-04-07',
    travelParty: 'Solo',
    climateLabel: 'Mild and dry',
    styleVibe: 'Relaxed',
    purposes: ['Leisure'],
    days: [{ id: 'trip-123-day-0', title: 'Arrival' }],
    savedAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('saved-trips.repository', () => {
  it('creates and reads back a saved trip, round-tripping the days JSON column', async () => {
    const db: TestDb = createTestDb();
    const created = await upsertSavedTrip(freshTrip(), db);
    const fetched = await getSavedTripById(created.id, db);
    expect(fetched?.days).toEqual([{ id: 'trip-123-day-0', title: 'Arrival' }]);
  });

  it('getSavedTripByTripId looks up by tripId, not the row id', async () => {
    const db: TestDb = createTestDb();
    await upsertSavedTrip(freshTrip({ tripId: 'trip-abc' }), db);
    const fetched = await getSavedTripByTripId('trip-abc', db);
    expect(fetched?.destination).toBe('Tokyo');
  });

  describe('upsertSavedTrip', () => {
    it('upserts by tripId — a second save of the same trip updates the existing row instead of creating a duplicate', async () => {
      const db: TestDb = createTestDb();
      await upsertSavedTrip(freshTrip({ id: 'row-1', tripId: 'trip-abc', destination: 'Tokyo' }), db);
      await upsertSavedTrip(freshTrip({ id: 'row-2', tripId: 'trip-abc', destination: 'Kyoto', days: [{ id: 'd1' }, { id: 'd2' }] }), db);

      const all = await getSavedTrips(db);
      expect(all).toHaveLength(1);
      expect(all[0]!.destination).toBe('Kyoto');
      expect(all[0]!.days).toEqual([{ id: 'd1' }, { id: 'd2' }]);
    });

    it('two different trips create two separate rows', async () => {
      const db: TestDb = createTestDb();
      await upsertSavedTrip(freshTrip({ id: 'row-1', tripId: 'trip-a' }), db);
      await upsertSavedTrip(freshTrip({ id: 'row-2', tripId: 'trip-b' }), db);
      expect(await getSavedTrips(db)).toHaveLength(2);
    });
  });

  it('deleteSavedTrip removes the row and reports whether it existed', async () => {
    const db: TestDb = createTestDb();
    const created = await upsertSavedTrip(freshTrip(), db);
    expect(await deleteSavedTrip(created.id, db)).toBe(true);
    expect(await getSavedTripById(created.id, db)).toBeNull();
    expect(await deleteSavedTrip(created.id, db)).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';

import { filterItineraryDaysToTripWindow } from '../itinerary-filter';

// ── What this file is ───────────────────────────────────────────────────────
//
// Moved verbatim (cases unchanged) from
// backend/src/modules/trip-itinerary/__tests__/trip-itinerary.service.test.ts
// when filterItineraryDaysToTripWindow moved into domain/ (R4-B) — the
// backend test still passes via the re-export shim there, but the
// behaviour is now pinned on the domain side, where the on-device
// extraction service actually uses it.
//
// A user reported (via the Trip Planner) that they want to upload a real
// itinerary and have it ground the trip's day-by-day plan instead of the
// app guessing from generic trip-wide purposes. The itinerary document may
// cover more days or more cities than this specific trip (a multi-city PDF,
// this trip is just one leg) — filterItineraryDaysToTripWindow is the part
// most worth getting exactly right, since it's what keeps the trip's own
// Step 1 destination/dates authoritative rather than letting the PDF
// override them.

describe('filterItineraryDaysToTripWindow', () => {
  const tripWindow = { destination: 'Paris, France', departureDate: '2026-09-23', returnDate: '2026-09-27' };

  it('keeps entries within the date range and matching the destination', () => {
    const result = filterItineraryDaysToTripWindow(
      [{ date: '2026-09-24', location: 'Paris', summary: 'Conference all day' }],
      tripWindow,
    );

    expect(result.days).toEqual([{ date: '2026-09-24', summary: 'Conference all day' }]);
    expect(result.excludedCount).toBe(0);
  });

  it('excludes entries outside the trip\'s date range — itinerary longer than the trip', () => {
    const result = filterItineraryDaysToTripWindow(
      [
        { date: '2026-09-20', location: 'Paris', summary: 'Arrival, pre-trip days' },
        { date: '2026-09-24', location: 'Paris', summary: 'Conference all day' },
        { date: '2026-09-30', location: 'Paris', summary: 'Extra days after this trip' },
      ],
      tripWindow,
    );

    expect(result.days).toEqual([{ date: '2026-09-24', summary: 'Conference all day' }]);
    expect(result.excludedCount).toBe(2);
  });

  it('excludes entries for a different city — multi-destination itinerary', () => {
    const result = filterItineraryDaysToTripWindow(
      [
        { date: '2026-09-24', location: 'Paris', summary: 'Conference all day' },
        { date: '2026-09-25', location: 'Rome', summary: 'Fly to Rome, sightseeing' },
      ],
      tripWindow,
    );

    expect(result.days).toEqual([{ date: '2026-09-24', summary: 'Conference all day' }]);
    expect(result.excludedCount).toBe(1);
  });

  it('matches destination case-insensitively and against a more specific location string', () => {
    const result = filterItineraryDaysToTripWindow(
      [{ date: '2026-09-24', location: 'CDG Airport, paris', summary: 'Morning arrival' }],
      tripWindow,
    );

    expect(result.days).toHaveLength(1);
  });

  it('merges multiple entries for the same date into one', () => {
    const result = filterItineraryDaysToTripWindow(
      [
        { date: '2026-09-24', location: 'Paris', summary: 'Morning flight lands' },
        { date: '2026-09-24', location: 'Paris', summary: 'Hotel check-in, conference starts at 2pm' },
      ],
      tripWindow,
    );

    expect(result.days).toHaveLength(1);
    expect(result.days[0]!.summary).toContain('Morning flight lands');
    expect(result.days[0]!.summary).toContain('conference starts at 2pm');
  });

  it('excludes an entry with a malformed date rather than throwing', () => {
    const result = filterItineraryDaysToTripWindow(
      [{ date: 'not-a-date', location: 'Paris', summary: 'Unparseable' }],
      tripWindow,
    );

    expect(result.days).toEqual([]);
    expect(result.excludedCount).toBe(1);
  });

  it('returns everything excluded, nothing kept, when there is no overlap at all', () => {
    const result = filterItineraryDaysToTripWindow(
      [{ date: '2026-01-01', location: 'Tokyo', summary: 'Unrelated trip' }],
      tripWindow,
    );

    expect(result.days).toEqual([]);
    expect(result.excludedCount).toBe(1);
  });

  it('sorts the kept days chronologically', () => {
    const result = filterItineraryDaysToTripWindow(
      [
        { date: '2026-09-26', location: 'Paris', summary: 'Dinner' },
        { date: '2026-09-24', location: 'Paris', summary: 'Conference' },
      ],
      tripWindow,
    );

    expect(result.days.map((d) => d.date)).toEqual(['2026-09-24', '2026-09-26']);
  });
});

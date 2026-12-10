// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { TripDraft } from '@/lib/trip-draft-storage';
import type { StoredTripPlan } from '@/lib/trip-outfits-storage';
import type { TripOutfitDay } from '@/services/trip-outfits';

const { generateTripOutfitsMock, tripOutfitsStorageMock, tripDraftStorageMock, recordErrorMock } = vi.hoisted(() => ({
  generateTripOutfitsMock: vi.fn(),
  tripOutfitsStorageMock: { load: vi.fn(), save: vi.fn(), appendDay: vi.fn() },
  tripDraftStorageMock: { load: vi.fn(), save: vi.fn(), clear: vi.fn() },
  recordErrorMock: vi.fn(),
}));

vi.mock('@/services/trip-outfits', () => ({
  tripOutfitsService: { generateTripOutfits: generateTripOutfitsMock, getDaySketchStatus: vi.fn() },
}));
vi.mock('@/services/closet', () => ({
  closetService: { getItems: vi.fn().mockResolvedValue({ success: true, data: { items: [] } }) },
}));
vi.mock('@/services/saved-trips', () => ({
  savedTripsService: { getById: vi.fn() },
}));
vi.mock('@/lib/trip-outfits-storage', () => ({ tripOutfitsStorage: tripOutfitsStorageMock }));
vi.mock('@/lib/trip-draft-storage', () => ({ tripDraftStorage: tripDraftStorageMock }));
vi.mock('@/lib/crashlytics', () => ({ recordError: recordErrorMock, log: vi.fn() }));

const { useTripResultsData } = await import('@/app/useTripResultsData');

const TEST_DRAFT = {
  draftId: 'draft-1',
  destinationLabel: 'Lisbon, Portugal',
  country: 'Portugal',
  departureDate: '2026-06-01',
  returnDate: '2026-06-04',
  numDays: 3,
  travelParty: 'Solo',
  purposes: ['sightseeing'],
  climateLabel: 'Warm',
  styleVibe: 'Mix',
  willSwim: false,
  fancyNights: false,
  workoutClothes: false,
  laundryAccess: 'Unsure',
  shoesCount: '2',
  carryOnOnly: false,
  createdAt: '2026-01-01T00:00:00.000Z',
} as unknown as TripDraft;

function fakeDay(id: string, dayIndex: number): TripOutfitDay {
  // pieces/shoes/closetItemIds are read by buildPreviousTripDaysSummary /
  // collectUsedOuterwear / collectUsedFootwear / collectUsedAnchorItemIds
  // when this day is used as context for generating a LATER day.
  return {
    id,
    dayIndex,
    date: `2026-06-0${dayIndex + 1}`,
    dayType: 'sightseeing',
    pieces: [],
    shoes: null,
    closetItemIds: [],
  } as unknown as TripOutfitDay;
}

function fakePlan(tripId: string, days: TripOutfitDay[]): StoredTripPlan {
  return {
    tripId,
    destination: 'Lisbon, Portugal',
    country: 'Portugal',
    climateLabel: 'Warm',
    styleVibe: 'Mix',
    purposes: ['sightseeing'],
    days,
    generatedAt: '2026-01-01T00:00:00.000Z',
  } as unknown as StoredTripPlan;
}

beforeEach(() => {
  vi.clearAllMocks();
  tripDraftStorageMock.load.mockResolvedValue(TEST_DRAFT);
  tripOutfitsStorageMock.load.mockResolvedValue(null);
  tripOutfitsStorageMock.save.mockResolvedValue(undefined);
  tripOutfitsStorageMock.appendDay.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useTripResultsData — progressive generation resume behavior', () => {
  it('no previously generated days: generates every day starting at index 0', async () => {
    generateTripOutfitsMock.mockImplementation(async (params: { generateOnlyDayIndex: number }) => ({
      days: [fakeDay(`day-${params.generateOnlyDayIndex}`, params.generateOnlyDayIndex)],
    }));

    const { result } = renderHook(() => useTripResultsData({ tripId: 'trip-1', isProgressive: true }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await waitFor(() => expect(result.current.days).toHaveLength(3));

    expect(generateTripOutfitsMock).toHaveBeenCalledTimes(3);
    expect(generateTripOutfitsMock.mock.calls.map((c) => c[0].generateOnlyDayIndex)).toEqual([0, 1, 2]);
    expect(result.current.errorMessage).toBeNull();
  });

  it('some days already completed: resumes from the correct next day instead of restarting at 0', async () => {
    tripOutfitsStorageMock.load.mockResolvedValue(fakePlan('trip-1', [fakeDay('day-0', 0), fakeDay('day-1', 1)]));
    generateTripOutfitsMock.mockImplementation(async (params: { generateOnlyDayIndex: number }) => ({
      days: [fakeDay(`day-${params.generateOnlyDayIndex}`, params.generateOnlyDayIndex)],
    }));

    const { result } = renderHook(() => useTripResultsData({ tripId: 'trip-1', isProgressive: true }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await waitFor(() => expect(result.current.days).toHaveLength(3));

    // Only day 2 needed generating — days 0 and 1 came from the persisted plan.
    expect(generateTripOutfitsMock).toHaveBeenCalledTimes(1);
    expect(generateTripOutfitsMock.mock.calls[0]![0].generateOnlyDayIndex).toBe(2);
    // The already-persisted plan was never re-saved from scratch.
    expect(tripOutfitsStorageMock.save).not.toHaveBeenCalled();
  });

  it('all days already completed (remount after a finished run): does not regenerate anything', async () => {
    tripOutfitsStorageMock.load.mockResolvedValue(
      fakePlan('trip-1', [fakeDay('day-0', 0), fakeDay('day-1', 1), fakeDay('day-2', 2)]),
    );

    const { result } = renderHook(() => useTripResultsData({ tripId: 'trip-1', isProgressive: true }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(generateTripOutfitsMock).not.toHaveBeenCalled();
    expect(result.current.days).toHaveLength(3);
    expect(tripDraftStorageMock.clear).toHaveBeenCalled();
  });

  it('failure on a middle day stops the loop, surfaces an error, and does not incorrectly advance progress', async () => {
    generateTripOutfitsMock.mockImplementation(async (params: { generateOnlyDayIndex: number }) => {
      if (params.generateOnlyDayIndex === 1) throw new Error('Generation failed for day 1');
      return { days: [fakeDay(`day-${params.generateOnlyDayIndex}`, params.generateOnlyDayIndex)] };
    });

    const { result } = renderHook(() => useTripResultsData({ tripId: 'trip-1', isProgressive: true }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.errorMessage).toBe('Generation failed for day 1');
    // Day 0 succeeded and should be visible; day 2 must never have been attempted.
    expect(result.current.days.map((d) => d.id)).toEqual(['day-0']);
    expect(generateTripOutfitsMock).toHaveBeenCalledTimes(2); // day 0 (success), day 1 (failure) — never day 2
    expect(recordErrorMock).toHaveBeenCalledWith(expect.any(Error), 'trip_progressive_generation_day_failed');
    // The failed day was never persisted.
    expect(tripOutfitsStorageMock.appendDay).toHaveBeenCalledTimes(1);
    expect(tripOutfitsStorageMock.appendDay).toHaveBeenCalledWith('trip-1', expect.objectContaining({ id: 'day-0' }));
  });

  it('a still-in-flight generation ignores a second trigger rather than racing it (progressiveRunning guard)', async () => {
    let resolveFirstDay!: (value: { days: TripOutfitDay[] }) => void;
    generateTripOutfitsMock.mockImplementation(
      () => new Promise((resolve) => { resolveFirstDay = resolve; }),
    );

    const { result, rerender } = renderHook(
      ({ tripId }) => useTripResultsData({ tripId, isProgressive: true }),
      { initialProps: { tripId: 'trip-1' } },
    );

    await waitFor(() => expect(generateTripOutfitsMock).toHaveBeenCalledTimes(1));

    // Re-render as if the screen were reused for a different trip while the
    // first trip's generation is still awaiting its first day — the guard
    // (progressiveRunning.current) must refuse the new trigger rather than
    // letting two generations interleave and corrupt each other's state.
    rerender({ tripId: 'trip-2' });
    await new Promise((resolve) => setImmediate(resolve));
    expect(generateTripOutfitsMock).toHaveBeenCalledTimes(1); // still just the trip-1 call — trip-2 was refused, not started

    act(() => resolveFirstDay({ days: [fakeDay('day-0', 0)] }));
    await waitFor(() => expect(result.current.days.length).toBeGreaterThan(0));
  });
});

describe('useTripResultsData — progressive loop guards against wrong-day responses (Item 1b)', () => {
  it('a service that keeps returning day 0 never duplicates it: mismatch is retried once, then skipped', async () => {
    // The old loop trusted result.days[0] blindly, so a model that returned
    // day 0 on a later iteration pushed a second copy of day 0 — same id,
    // same content — and TripResultsScreen rendered duplicate cards.
    generateTripOutfitsMock.mockImplementation(async () => ({ days: [fakeDay('day-0', 0)] }));

    const { result } = renderHook(() => useTripResultsData({ tripId: 'trip-1', isProgressive: true }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await waitFor(() => expect(generateTripOutfitsMock).toHaveBeenCalledTimes(5));

    // Index 0 matched and was kept; indexes 1 and 2 each retried once and
    // skipped, leaving a gap the resume point re-attempts on the next run.
    expect(result.current.days.map((d) => d.id)).toEqual(['day-0']);
    expect(result.current.days.map((d) => d.dayIndex)).toEqual([0]);
    expect(tripOutfitsStorageMock.appendDay).toHaveBeenCalledTimes(1);
    expect(tripOutfitsStorageMock.appendDay).toHaveBeenCalledWith('trip-1', expect.objectContaining({ id: 'day-0' }));
    expect(recordErrorMock).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('dayIndex 1') }),
      'trip_progressive_generation_day_mismatch',
    );
    // A skipped day is a gap, not a trip-ending error: no user-facing error.
    expect(result.current.errorMessage).toBeNull();
  });

  it('a multi-day response keeps only the requested index, not days[0]', async () => {
    generateTripOutfitsMock.mockImplementation(async (params: { generateOnlyDayIndex: number }) => {
      const index = params.generateOnlyDayIndex;
      if (index === 0) {
        // Model returned the whole week, newest-first — the old code would
        // have taken days[0] (day 2) for the day-0 slot.
        return { days: [fakeDay('day-2', 2), fakeDay('day-1', 1), fakeDay('day-0', 0)] };
      }
      return { days: [fakeDay(`day-${index}`, index)] };
    });

    const { result } = renderHook(() => useTripResultsData({ tripId: 'trip-1', isProgressive: true }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await waitFor(() => expect(result.current.days).toHaveLength(3));

    expect(result.current.days.map((d) => d.dayIndex)).toEqual([0, 1, 2]);
    expect(result.current.days.map((d) => d.id)).toEqual(['day-0', 'day-1', 'day-2']);
    expect(tripOutfitsStorageMock.appendDay).toHaveBeenCalledTimes(3);
    expect(tripOutfitsStorageMock.appendDay).toHaveBeenNthCalledWith(
      1, 'trip-1', expect.objectContaining({ id: 'day-0', dayIndex: 0 }),
    );
  });

  it('a resumed run with a gap re-attempts the gap instead of resuming past it', async () => {
    // Previous run left days 0 and 2 (day 1 was skipped after a mismatch).
    tripOutfitsStorageMock.load.mockResolvedValue(fakePlan('trip-1', [fakeDay('day-0', 0), fakeDay('day-2', 2)]));
    generateTripOutfitsMock.mockImplementation(async (params: { generateOnlyDayIndex: number }) => ({
      days: [fakeDay(`day-${params.generateOnlyDayIndex}`, params.generateOnlyDayIndex)],
    }));

    const { result } = renderHook(() => useTripResultsData({ tripId: 'trip-1', isProgressive: true }));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await waitFor(() => expect(result.current.days).toHaveLength(3));

    // Only the gap (day 1) was generated; day 2 was not regenerated.
    expect(generateTripOutfitsMock).toHaveBeenCalledTimes(1);
    expect(generateTripOutfitsMock.mock.calls[0]![0].generateOnlyDayIndex).toBe(1);
    expect(result.current.days.map((d) => d.dayIndex)).toEqual([0, 1, 2]);
  });
});

describe('useTripResultsData — stop affordance (GEN_CONSOLIDATION)', () => {
  it('stopGeneration stops the loop after the in-flight day: no further day is started, completed days are kept, and the draft is preserved for resume', async () => {
    let resolveDay1: (value: { days: TripOutfitDay[] }) => void;
    const day1Pending = new Promise<{ days: TripOutfitDay[] }>((resolve) => {
      resolveDay1 = resolve;
    });
    generateTripOutfitsMock.mockImplementation(async (params: { generateOnlyDayIndex: number }) => {
      if (params.generateOnlyDayIndex === 1) return day1Pending;
      return { days: [fakeDay(`day-${params.generateOnlyDayIndex}`, params.generateOnlyDayIndex)] };
    });

    const { result } = renderHook(() => useTripResultsData({ tripId: 'trip-1', isProgressive: true }));

    // Day 0 completes; day 1 is in flight.
    await waitFor(() => expect(result.current.days).toHaveLength(1));
    expect(generateTripOutfitsMock).toHaveBeenCalledTimes(2); // day 0 done, day 1 started

    act(() => {
      result.current.stopGeneration();
    });

    // The in-flight day finishes and is kept (it was already paid for);
    // day 2 is never started.
    await act(async () => {
      resolveDay1!({ days: [fakeDay('day-1', 1)] });
      await day1Pending;
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(generateTripOutfitsMock).toHaveBeenCalledTimes(2);
    expect(result.current.days.map((d) => d.dayIndex)).toEqual([0, 1]);
    expect(result.current.errorMessage).toBeNull();
    // The draft is preserved so the trip can be resumed from day 2.
    expect(tripDraftStorageMock.clear).not.toHaveBeenCalled();
    // Both completed days were persisted.
    expect(tripOutfitsStorageMock.appendDay).toHaveBeenCalledTimes(2);
  });

  it('stopGeneration is a no-op when no generation is running', async () => {
    generateTripOutfitsMock.mockImplementation(async (params: { generateOnlyDayIndex: number }) => ({
      days: [fakeDay(`day-${params.generateOnlyDayIndex}`, params.generateOnlyDayIndex)],
    }));

    const { result } = renderHook(() => useTripResultsData({ tripId: 'trip-1', isProgressive: true }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await waitFor(() => expect(result.current.days).toHaveLength(3));

    act(() => {
      result.current.stopGeneration();
    });
    expect(result.current.days).toHaveLength(3);
    expect(result.current.errorMessage).toBeNull();
  });
});

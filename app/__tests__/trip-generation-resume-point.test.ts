import { describe, expect, it } from 'vitest';

import { computeTripGenerationResumePoint, dedupeTripDaysByIndex } from '../trip-results-mappers';

describe('computeTripGenerationResumePoint', () => {
  it('no previously generated days: starts at day 0, not yet complete', () => {
    const result = computeTripGenerationResumePoint({ numDays: 5, existingDays: undefined });
    expect(result).toEqual({ totalDays: 5, startIndex: 0, isAlreadyComplete: false });
  });

  it('some days already completed: resumes from the correct next day', () => {
    const existingDays = [
      { id: 'day-0', dayIndex: 0 },
      { id: 'day-1', dayIndex: 1 },
    ] as never[];
    const result = computeTripGenerationResumePoint({ numDays: 5, existingDays });
    expect(result.startIndex).toBe(2);
    expect(result.isAlreadyComplete).toBe(false);
  });

  it('all days already completed: isAlreadyComplete is true', () => {
    const existingDays = [
      { id: 'day-0', dayIndex: 0 },
      { id: 'day-1', dayIndex: 1 },
      { id: 'day-2', dayIndex: 2 },
    ] as never[];
    const result = computeTripGenerationResumePoint({ numDays: 3, existingDays });
    expect(result.isAlreadyComplete).toBe(true);
    expect(result.startIndex).toBe(3);
  });

  it('more days persisted than requested (numDays shrank) still reads as complete, not an overrun', () => {
    const existingDays = [
      { id: 'day-0', dayIndex: 0 },
      { id: 'day-1', dayIndex: 1 },
      { id: 'day-2', dayIndex: 2 },
    ] as never[];
    const result = computeTripGenerationResumePoint({ numDays: 2, existingDays });
    expect(result.isAlreadyComplete).toBe(true);
  });

  it('caps totalDays at 8 regardless of a longer requested trip', () => {
    const result = computeTripGenerationResumePoint({ numDays: 14, existingDays: undefined });
    expect(result.totalDays).toBe(8);
  });

  it('an empty (but present) existingDays array is treated the same as no prior progress, not "already complete"', () => {
    const result = computeTripGenerationResumePoint({ numDays: 4, existingDays: [] });
    expect(result).toEqual({ totalDays: 4, startIndex: 0, isAlreadyComplete: false });
  });

  it('a gap resumes at the gap, not at the list length', () => {
    // Days 0 and 2 exist, day 1 was skipped after a mismatched response.
    // Length (2) would resume at day 2 and never fill day 1.
    const existingDays = [
      { id: 'day-0', dayIndex: 0 },
      { id: 'day-2', dayIndex: 2 },
    ] as never[];
    const result = computeTripGenerationResumePoint({ numDays: 4, existingDays });
    expect(result.startIndex).toBe(1);
    expect(result.isAlreadyComplete).toBe(false);
  });

  it('duplicate dayIndexes do not inflate the resume point', () => {
    // The old days[0] bug could persist day 0 twice; length would say 2.
    const existingDays = [
      { id: 'day-0', dayIndex: 0 },
      { id: 'day-0-dup', dayIndex: 0 },
      { id: 'day-1', dayIndex: 1 },
    ] as never[];
    const result = computeTripGenerationResumePoint({ numDays: 4, existingDays });
    expect(result.startIndex).toBe(2);
  });
});

describe('dedupeTripDaysByIndex', () => {
  it('drops duplicate dayIndexes and sorts chronologically', () => {
    const days = [
      { id: 'day-2', dayIndex: 2 },
      { id: 'day-0', dayIndex: 0 },
      { id: 'day-0-dup', dayIndex: 0 },
      { id: 'day-1', dayIndex: 1 },
    ] as never[];
    expect(dedupeTripDaysByIndex(days).map((d) => d.id)).toEqual(['day-0', 'day-1', 'day-2']);
  });

  it('keeps the first occurrence of a duplicated dayIndex', () => {
    const days = [
      { id: 'day-0-first', dayIndex: 0 },
      { id: 'day-0-second', dayIndex: 0 },
    ] as never[];
    expect(dedupeTripDaysByIndex(days).map((d) => d.id)).toEqual(['day-0-first']);
  });
});

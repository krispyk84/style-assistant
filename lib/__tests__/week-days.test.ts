import { describe, expect, it } from 'vitest';

import { formatWeekRange, getLocalDayKey, getNextSevenDays, parseDayKey } from '../week-days';

describe('getNextSevenDays', () => {
  it('returns exactly 7 days, not 8 — a real off-by-one in the original implementation', () => {
    expect(getNextSevenDays()).toHaveLength(7);
  });

  it('starts with today when no offset is given', () => {
    const [first] = getNextSevenDays();
    expect(first!.dayKey).toBe(getLocalDayKey(new Date()));
  });

  it('shifts the whole window forward by weekOffset weeks', () => {
    const thisWeek = getNextSevenDays(0);
    const nextWeek = getNextSevenDays(1);
    const expectedFirst = new Date();
    expectedFirst.setDate(expectedFirst.getDate() + 7);
    expect(nextWeek[0]!.dayKey).toBe(getLocalDayKey(expectedFirst));
    expect(nextWeek[0]!.dayKey).not.toBe(thisWeek[0]!.dayKey);
  });

  it('shifts the whole window backward for a negative weekOffset', () => {
    const previousWeek = getNextSevenDays(-1);
    const expectedFirst = new Date();
    expectedFirst.setDate(expectedFirst.getDate() - 7);
    expect(previousWeek[0]!.dayKey).toBe(getLocalDayKey(expectedFirst));
  });

  it('every returned day is consecutive with no gaps or duplicates', () => {
    const days = getNextSevenDays();
    const dates = days.map((d) => parseDayKey(d.dayKey).getTime());
    for (let i = 1; i < dates.length; i += 1) {
      expect(dates[i]! - dates[i - 1]!).toBe(24 * 60 * 60 * 1000);
    }
  });

  // Item 3 — the window is ROLLING (anchored to today), not a calendar
  // week (Mon–Sun). The planned carousel reads this window as-is; changing
  // it to a calendar week would be a data-retention change (isFutureWeekDay
  // prunes week-plan rows on load), so it stays decision-gated.
  it('is a rolling window anchored to today, never to Monday — the first day is today whatever the weekday', () => {
    const days = getNextSevenDays();
    const today = new Date();
    expect(parseDayKey(days[0]!.dayKey).getDay()).toBe(today.getDay());
    // The window's last day is 6 days out, not "the coming Sunday".
    const last = parseDayKey(days[6]!.dayKey);
    const expectedLast = new Date();
    expectedLast.setDate(expectedLast.getDate() + 6);
    expect(last.getDate()).toBe(expectedLast.getDate());
  });
});

describe('formatWeekRange', () => {
  it('formats a within-month range as "D–D Mon YYYY"', () => {
    const days = [{ dayKey: '2026-12-06' }, { dayKey: '2026-12-07' }, { dayKey: '2026-12-12' }];
    expect(formatWeekRange(days)).toBe('6–12 Dec 2026');
  });

  it('formats a month-spanning range with both months named', () => {
    const days = [{ dayKey: '2026-11-28' }, { dayKey: '2026-12-01' }, { dayKey: '2026-12-04' }];
    expect(formatWeekRange(days)).toBe('28 Nov – 4 Dec 2026');
  });

  it('returns an empty string for an empty day list rather than throwing', () => {
    expect(formatWeekRange([])).toBe('');
  });
});

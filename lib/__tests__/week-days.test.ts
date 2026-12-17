import { describe, expect, it } from 'vitest';

import { computeExpectedReturnDate, formatWeekRange, getLocalDayKey, getNextSevenDays, getYesterdayDayKey, isScheduledPickupDate, parseDayKey } from '../week-days';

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

describe('isScheduledPickupDate / computeExpectedReturnDate — DST correctness (Project Rotation Package 3)', () => {
  const FORTNIGHTLY = { cadence: 'fortnightly' as const, pickupWeekday: 1, anchorDate: '2026-03-02' }; // a real Monday

  it('a fortnight spanning the US spring-forward transition (2026-03-08) still lands "off" one week later, not thrown off by the lost hour', () => {
    expect(isScheduledPickupDate('2026-03-02', FORTNIGHTLY)).toBe(true); // the anchor itself
    expect(isScheduledPickupDate('2026-03-09', FORTNIGHTLY)).toBe(false); // one week later, straddling 2026-03-08's spring-forward
  });

  it('two Mondays later, having fully crossed the spring-forward transition, is back "on"', () => {
    expect(isScheduledPickupDate('2026-03-16', FORTNIGHTLY)).toBe(true);
  });

  it('computeExpectedReturnDate crosses the spring-forward boundary (2026-03-08) as a plain calendar-day addition', () => {
    expect(computeExpectedReturnDate('2026-03-06', 4)).toBe('2026-03-10'); // Friday pickup -> the following Tuesday, 4 calendar days later, spanning the lost hour
  });

  it('computeExpectedReturnDate crosses the US fall-back transition (2026-11-01) the same way', () => {
    expect(computeExpectedReturnDate('2026-10-30', 3)).toBe('2026-11-02');
  });

  it('a weekly cadence ignores the fortnight math entirely — every matching weekday qualifies, DST or not', () => {
    const WEEKLY = { cadence: 'weekly' as const, pickupWeekday: 1, anchorDate: '2026-03-02' };
    expect(isScheduledPickupDate('2026-03-09', WEEKLY)).toBe(true);
    expect(isScheduledPickupDate('2026-03-16', WEEKLY)).toBe(true);
  });
});

describe('getYesterdayDayKey', () => {
  it('returns the calendar day immediately before `now`', () => {
    expect(getYesterdayDayKey(new Date(2026, 11, 17, 8, 30))).toBe('2026-12-16');
  });

  it('rolls back across a month boundary', () => {
    expect(getYesterdayDayKey(new Date(2026, 11, 1, 8, 0))).toBe('2026-11-30');
  });

  it('rolls back across a year boundary', () => {
    expect(getYesterdayDayKey(new Date(2027, 0, 1, 8, 0))).toBe('2026-12-31');
  });

  it('rolls back correctly across the spring-forward DST boundary (2026-03-08) — a local calendar-field subtraction, never a fixed 24h epoch offset', () => {
    expect(getYesterdayDayKey(new Date(2026, 2, 9, 8, 0))).toBe('2026-03-08');
  });

  it('rolls back correctly across the fall-back DST boundary (2026-11-01)', () => {
    expect(getYesterdayDayKey(new Date(2026, 10, 2, 8, 0))).toBe('2026-11-01');
  });
});

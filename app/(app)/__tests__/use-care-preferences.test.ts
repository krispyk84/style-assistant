import { describe, expect, it } from 'vitest';
import { upcomingDatesForWeekday } from '../useCarePreferences';

// Project Rotation Package 5, Workstream E — the honest, no-invented-date
// way to let the user pick a real anchor without a full calendar widget.

describe('upcomingDatesForWeekday', () => {
  it('returns 8 real upcoming dates, all matching the requested weekday', () => {
    const now = new Date('2026-12-15T12:00:00'); // a Tuesday
    const mondays = upcomingDatesForWeekday(1, now); // Monday = 1
    expect(mondays).toHaveLength(8);
    for (const dateKey of mondays) {
      const [y, m, d] = dateKey.split('-').map(Number);
      const date = new Date(y!, m! - 1, d!);
      expect(date.getDay()).toBe(1);
    }
    // Dates are in ascending order and genuinely in the future (or today).
    expect(mondays[0]! >= '2026-12-15').toBe(true);
    for (let i = 1; i < mondays.length; i++) expect(mondays[i]! > mondays[i - 1]!).toBe(true);
  });

  it('includes today itself when today already matches the requested weekday', () => {
    const now = new Date('2026-12-15T12:00:00'); // a Tuesday
    const tuesdays = upcomingDatesForWeekday(2, now);
    expect(tuesdays[0]).toBe('2026-12-15');
  });
});

import { describe, expect, it } from 'vitest';
import { isEligibleMorningHour, shouldShowMorningReminder } from '../morning-reminder';

// Project Rotation — Daily Cycle package, §5 ("deterministic, local-first
// and nonintrusive"). Pure eligibility logic — every scenario here is a
// plain fact check against supplied inputs, never real wall-clock time.

describe('isEligibleMorningHour', () => {
  it('false before 7 AM local, true at and after', () => {
    expect(isEligibleMorningHour(new Date(2026, 11, 17, 6, 59))).toBe(false);
    expect(isEligibleMorningHour(new Date(2026, 11, 17, 7, 0))).toBe(true);
    expect(isEligibleMorningHour(new Date(2026, 11, 17, 23, 0))).toBe(true);
  });

  it('respects an explicit override hour', () => {
    expect(isEligibleMorningHour(new Date(2026, 11, 17, 6, 0), 6)).toBe(true);
    expect(isEligibleMorningHour(new Date(2026, 11, 17, 5, 59), 6)).toBe(false);
  });
});

describe('shouldShowMorningReminder', () => {
  const morning = new Date(2026, 11, 17, 8, 0); // 8 AM, well past the 7 AM threshold
  const base = { now: morning, yesterdayKey: '2026-12-16', hasPlan: true, isResolved: false, dismissal: null };

  it('true when yesterday had a plan, is unresolved, not dismissed, and it is past the eligible hour', () => {
    expect(shouldShowMorningReminder(base)).toBe(true);
  });

  it('false when yesterday had no planned outfit at all', () => {
    expect(shouldShowMorningReminder({ ...base, hasPlan: false })).toBe(false);
  });

  it('false once the day is already resolved (confirmed worn OR declined)', () => {
    expect(shouldShowMorningReminder({ ...base, isResolved: true })).toBe(false);
  });

  it('false when "Not now" was already recorded for this exact yesterday', () => {
    expect(shouldShowMorningReminder({ ...base, dismissal: { dayKey: '2026-12-16' } })).toBe(false);
  });

  it('an old dismissal for a DIFFERENT (now stale) day never suppresses the current yesterday — the reminder is limited to yesterday only, never a backlog', () => {
    expect(shouldShowMorningReminder({ ...base, dismissal: { dayKey: '2026-12-10' } })).toBe(true);
  });

  it('false before the eligible hour, even with everything else satisfied', () => {
    expect(shouldShowMorningReminder({ ...base, now: new Date(2026, 11, 17, 6, 0) })).toBe(false);
  });
});

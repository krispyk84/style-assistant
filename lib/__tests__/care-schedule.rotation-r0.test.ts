// ── Rotation R0 pre-implementation fixture — NOT currently passing coverage ──
// Targets two new exports ROTATION_DATA_MODEL.md §3 proposes adding
// directly to the REAL, EXISTING `lib/week-days.ts` (pure date math,
// alongside getNextSevenDays/getLocalDayKey) — `isScheduledPickupDate` and
// `computeExpectedReturnDate`. Since the module itself already exists,
// importing it never throws; this file instead checks whether the two
// specific functions are present yet and skips itself with a clear reason
// if not, per the same pattern as the other Rotation R0 fixture files.
import { describe, expect, it } from 'vitest';
import * as weekDays from '../week-days';

type CareScheduleExports = {
  isScheduledPickupDate?: (dateKey: string, schedule: { cadence: 'weekly' | 'fortnightly'; pickupWeekday: number; anchorDate: string }) => boolean;
  computeExpectedReturnDate?: (pickupDateKey: string, returnOffsetDays: number) => string;
};
const mod = weekDays as unknown as CareScheduleExports;
const ready = Boolean(mod.isScheduledPickupDate && mod.computeExpectedReturnDate);
if (!ready) {
  console.warn('[Rotation R0] lib/week-days.ts does not export isScheduledPickupDate/computeExpectedReturnDate yet — skipping care-schedule.rotation-r0.test.ts.');
}

const FORTNIGHTLY_MONDAY = { cadence: 'fortnightly' as const, pickupWeekday: 1, anchorDate: '2026-12-07' }; // a real Monday

describe.skipIf(!ready)('care-schedule date math (Rotation R0, Workstream D scenarios 9-10)', () => {
  it('scenario 9: the anchor Monday itself is a scheduled pickup day', () => {
    expect(mod.isScheduledPickupDate!('2026-12-07', FORTNIGHTLY_MONDAY)).toBe(true);
  });

  it('scenario 9: the following Monday (one week later) is OFF for a fortnightly cadence', () => {
    expect(mod.isScheduledPickupDate!('2026-12-14', FORTNIGHTLY_MONDAY)).toBe(false);
  });

  it('scenario 9: two Mondays later (one fortnight on) is ON again', () => {
    expect(mod.isScheduledPickupDate!('2026-12-21', FORTNIGHTLY_MONDAY)).toBe(true);
  });

  it('scenario 9: a non-Monday date is never a pickup day regardless of cadence math', () => {
    expect(mod.isScheduledPickupDate!('2026-12-08', FORTNIGHTLY_MONDAY)).toBe(false); // the Tuesday after an "on" Monday
  });

  it('scenario 10: a Monday pickup\'s expected return date is the following Friday (+4 days)', () => {
    expect(mod.computeExpectedReturnDate!('2026-12-07', 4)).toBe('2026-12-11');
  });

  it('scenario 10: the return-offset is configurable, not hardcoded to 4 (a different service\'s cadence)', () => {
    expect(mod.computeExpectedReturnDate!('2026-12-07', 7)).toBe('2026-12-14');
  });
});

import { describe, expect, it } from 'vitest';
import { InsufficientAvailableInventoryError, resolveAvailability, resolveDetailedAvailability, scopeClosetItemsToAvailability } from '../garment-availability';

describe('resolveAvailability — manual override takes precedence', () => {
  it('a manual "unavailable" override wins even when availabilityStatus is otherwise available', () => {
    expect(resolveAvailability({ availabilityStatus: null, manualAvailabilityOverride: 'unavailable' }, '2026-12-20')).toEqual({ status: 'unavailable' });
  });

  it('reversing the override (back to null) restores the normal availabilityStatus-driven result', () => {
    expect(resolveAvailability({ availabilityStatus: null, manualAvailabilityOverride: null }, '2026-12-20')).toEqual({ status: 'available' });
  });

  it('scopeClosetItemsToAvailability excludes a manually-overridden item from the generation pool', () => {
    const pool = [
      { id: 'a', availabilityStatus: null, manualAvailabilityOverride: null },
      { id: 'b', availabilityStatus: null, manualAvailabilityOverride: 'unavailable' },
    ];
    expect(scopeClosetItemsToAvailability(pool, '2026-12-20').map((i) => i.id)).toEqual(['a']);
  });
});

describe('InsufficientAvailableInventoryError', () => {
  it('carries a stable error code and a user-facing message', () => {
    const err = new InsufficientAvailableInventoryError('Too many pieces are at the cleaner.');
    expect(err.code).toBe('INSUFFICIENT_AVAILABLE_INVENTORY');
    expect(err.message).toContain('Too many pieces are at the cleaner.');
    expect(err.name).toBe('InsufficientAvailableInventoryError');
  });
});

describe('resolveDetailedAvailability — the full ten-state contract', () => {
  it('available: no status, no history at all is unknown-historical-care (non-blocking), not plain "available"', () => {
    expect(resolveDetailedAvailability({}, '2026-12-20')).toEqual({ state: 'unknown-historical-care', isAvailableNow: true });
  });

  it('available: no status, with real wear history, under threshold', () => {
    const result = resolveDetailedAvailability({ wearsSinceClean: 1, effectiveWearsBeforeClean: 3, lastWornAt: new Date() }, '2026-12-20');
    expect(result).toEqual({ state: 'available', isAvailableNow: true });
  });

  it('optional-care-due: threshold crossed, but the category\'s primary step is optional — still wearable', () => {
    const result = resolveDetailedAvailability(
      { wearsSinceClean: 3, effectiveWearsBeforeClean: 3, lastWornAt: new Date(), primaryCareStepMandatory: false },
      '2026-12-20',
    );
    expect(result).toEqual({ state: 'optional-care-due', isAvailableNow: true });
  });

  it('mandatory-care-outstanding: threshold crossed on a mandatory-primary-step category', () => {
    const result = resolveDetailedAvailability(
      { wearsSinceClean: 3, effectiveWearsBeforeClean: 3, lastWornAt: new Date(), primaryCareStepMandatory: true },
      '2026-12-20',
    );
    expect(result).toEqual({ state: 'mandatory-care-outstanding', isAvailableNow: false });
  });

  it('mandatory-care-outstanding: availabilityStatus explicitly "in-care" (a queued home task not yet actioned)', () => {
    expect(resolveDetailedAvailability({ availabilityStatus: 'in-care' }, '2026-12-20')).toEqual({ state: 'mandatory-care-outstanding', isAvailableNow: false });
  });

  it('awaiting-professional-care: queued for pickup, not yet physically sent out', () => {
    expect(resolveDetailedAvailability({ availabilityStatus: 'awaiting-pickup' }, '2026-12-20')).toEqual({ state: 'awaiting-professional-care', isAvailableNow: true });
  });

  it('sent-out: at the cleaner with no known expected-return date', () => {
    expect(resolveDetailedAvailability({ availabilityStatus: 'at-cleaner', expectedAvailableAt: null }, '2026-12-20')).toEqual({ state: 'sent-out', isAvailableNow: false });
  });

  it('expected-return: at the cleaner, a future known return date, asked about today', () => {
    expect(resolveDetailedAvailability({ availabilityStatus: 'at-cleaner', expectedAvailableAt: '2026-12-26' }, '2026-12-20')).toEqual({
      state: 'expected-return',
      isAvailableNow: false,
      expectedAvailableAt: '2026-12-26',
    });
  });

  it('delayed-return: at the cleaner, expected-return date already passed, not yet reconciled', () => {
    expect(resolveDetailedAvailability({ availabilityStatus: 'at-cleaner', expectedAvailableAt: '2026-12-10' }, '2026-12-20')).toEqual({
      state: 'delayed-return',
      isAvailableNow: false,
      expectedAvailableAt: '2026-12-10',
    });
  });

  it('delayed-return: availabilityStatus explicitly "overdue-return"', () => {
    expect(resolveDetailedAvailability({ availabilityStatus: 'overdue-return', expectedAvailableAt: '2026-12-10' }, '2026-12-20')).toEqual({
      state: 'delayed-return',
      isAvailableNow: false,
      expectedAvailableAt: '2026-12-10',
    });
  });

  it('manually-unavailable: wins over every other signal', () => {
    expect(
      resolveDetailedAvailability({ manualAvailabilityOverride: 'unavailable', availabilityStatus: 'at-cleaner', expectedAvailableAt: '2026-12-10' }, '2026-12-20'),
    ).toEqual({ state: 'manually-unavailable', isAvailableNow: false });
  });

  it('available-future: at the cleaner today, but the asked-about FUTURE wear date is on/after the expected return', () => {
    const result = resolveDetailedAvailability({ availabilityStatus: 'at-cleaner', expectedAvailableAt: '2026-12-23' }, '2026-12-20', '2026-12-26');
    expect(result).toEqual({ state: 'available-future', isAvailableNow: false, expectedAvailableAt: '2026-12-23' });
  });

  it('passing forWearDateKey equal to asOfDateKey is the same query as "available right now" — still delayed-return, never promoted to available-future', () => {
    const result = resolveDetailedAvailability({ availabilityStatus: 'at-cleaner', expectedAvailableAt: '2026-12-10' }, '2026-12-20', '2026-12-20');
    expect(result).toEqual({ state: 'delayed-return', isAvailableNow: false, expectedAvailableAt: '2026-12-10' });
  });
});

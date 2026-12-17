// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Project Rotation Package 6, Workstream E — completing Package 5's
// disclosed gap: careServiceReturnOffsetDays/careServiceReturnTime had
// sensible defaults in app-settings-storage.ts since Package 3, but no
// Settings UI ever actually configured them. Same AsyncStorage-mocking
// approach lib/__tests__/app-settings-storage.test.ts already uses.

const storageMock = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn((key: string) => Promise.resolve(storageMock.get(key) ?? null)),
    setItem: vi.fn((key: string, value: string) => { storageMock.set(key, value); return Promise.resolve(); }),
    removeItem: vi.fn((key: string) => { storageMock.delete(key); return Promise.resolve(); }),
  },
}));

import {
  useCarePreferences,
  formatReturnOffsetDays,
  formatReturnTime,
  buildCareScheduleSummary,
  formatNextPickupDate,
  RETURN_OFFSET_DAY_OPTIONS,
  RETURN_TIME_OPTIONS,
} from '../useCarePreferences';

beforeEach(() => {
  storageMock.clear();
});

describe('formatReturnOffsetDays', () => {
  it('singular for 1 day, plural otherwise', () => {
    expect(formatReturnOffsetDays(1)).toBe('1 day');
    expect(formatReturnOffsetDays(4)).toBe('4 days');
  });
});

describe('formatReturnTime', () => {
  it('formats 24-hour "HH:MM" into a 12-hour display label', () => {
    expect(formatReturnTime('09:00')).toBe('9:00 AM');
    expect(formatReturnTime('12:00')).toBe('12:00 PM');
    expect(formatReturnTime('18:00')).toBe('6:00 PM');
    expect(formatReturnTime('00:00')).toBe('12:00 AM');
  });
});

// Project Swiss ER07: one combined, human-readable sentence instead of five
// separate rows the user has to mentally combine themselves.
describe('buildCareScheduleSummary', () => {
  it('combines cadence, weekday, return window and return time into one sentence', () => {
    expect(
      buildCareScheduleSummary({
        schedule: { cadence: 'fortnightly', pickupWeekday: 1, anchorDate: '2026-03-02' },
        weekdayLabel: 'Monday',
        returnOffsetDays: 4,
        returnTime: '18:00',
      }),
    ).toBe('Every other Monday, picked up and returned within 4 days by 6:00 PM.');
  });

  it('"Every week" (not "Every other") for a weekly cadence', () => {
    expect(
      buildCareScheduleSummary({
        schedule: { cadence: 'weekly', pickupWeekday: 5, anchorDate: '2026-03-06' },
        weekdayLabel: 'Friday',
        returnOffsetDays: 2,
        returnTime: '09:00',
      }),
    ).toBe('Every Friday, picked up and returned within 2 days by 9:00 AM.');
  });

  it('null until a real schedule exists — never a fictional default', () => {
    expect(buildCareScheduleSummary({ schedule: undefined, weekdayLabel: undefined, returnOffsetDays: 4, returnTime: '18:00' })).toBeNull();
  });
});

describe('formatNextPickupDate', () => {
  it('locale-formats the raw dayKey instead of showing it verbatim', () => {
    expect(formatNextPickupDate('2026-03-02')).toBe(
      new Date(2026, 2, 2).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }),
    );
  });
});

describe('RETURN_OFFSET_DAY_OPTIONS / RETURN_TIME_OPTIONS', () => {
  it('default (4 days / 18:00) is one of the offered options, never an unreachable default', () => {
    expect(RETURN_OFFSET_DAY_OPTIONS).toContain(4);
    expect(RETURN_TIME_OPTIONS).toContain('18:00');
  });
});

describe('useCarePreferences — returnOffsetDays / returnTime', () => {
  it('defaults to 4 days / 18:00 before anything is saved', async () => {
    const { result } = renderHook(() => useCarePreferences());
    await waitFor(() => expect(result.current.isLoaded).toBe(true));
    expect(result.current.returnOffsetDays).toBe(4);
    expect(result.current.returnTime).toBe('18:00');
  });

  it('setReturnOffsetDays/setReturnTime persist and are read back on a fresh load', async () => {
    const first = renderHook(() => useCarePreferences());
    await waitFor(() => expect(first.result.current.isLoaded).toBe(true));
    await act(async () => {
      await first.result.current.setReturnOffsetDays(2);
      await first.result.current.setReturnTime('09:00');
    });
    expect(first.result.current.returnOffsetDays).toBe(2);
    expect(first.result.current.returnTime).toBe('09:00');

    const second = renderHook(() => useCarePreferences());
    await waitFor(() => expect(second.result.current.isLoaded).toBe(true));
    expect(second.result.current.returnOffsetDays).toBe(2);
    expect(second.result.current.returnTime).toBe('09:00');
  });
});

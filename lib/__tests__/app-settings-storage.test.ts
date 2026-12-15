import { beforeEach, describe, expect, it, vi } from 'vitest';

const storageMock = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn((key: string) => Promise.resolve(storageMock.get(key) ?? null)),
    setItem: vi.fn((key: string, value: string) => { storageMock.set(key, value); return Promise.resolve(); }),
    removeItem: vi.fn((key: string) => { storageMock.delete(key); return Promise.resolve(); }),
  },
}));

import { loadAppSettings, saveAppSettings } from '@/lib/app-settings-storage';

beforeEach(() => {
  storageMock.clear();
});

describe('app settings — remembered styling defaults', () => {
  it('defaults to Smart Casual only, closet-only off, before anything is saved', async () => {
    const settings = await loadAppSettings();
    expect(settings.lastStylingFormality).toEqual(['smart-casual']);
    expect(settings.lastStylingClosetOnly).toBe(false);
  });

  it('remembers a formality + closet-only choice across loads', async () => {
    await saveAppSettings({ lastStylingFormality: ['business', 'casual'], lastStylingClosetOnly: true });
    const settings = await loadAppSettings();
    expect(settings.lastStylingFormality).toEqual(['business', 'casual']);
    expect(settings.lastStylingClosetOnly).toBe(true);
  });

  it('a later unrelated save does not clobber the remembered styling choice', async () => {
    await saveAppSettings({ lastStylingFormality: ['casual'], lastStylingClosetOnly: true });
    await saveAppSettings({ trendiness: 80 });
    const settings = await loadAppSettings();
    expect(settings.lastStylingFormality).toEqual(['casual']);
    expect(settings.lastStylingClosetOnly).toBe(true);
    expect(settings.trendiness).toBe(80);
  });
});

describe('app settings — professional-care schedule (Project Rotation Package 3)', () => {
  it('has a configured return offset/time/auto-assume default, but no pickup schedule, before Karim configures one', async () => {
    const settings = await loadAppSettings();
    expect(settings.careServiceSchedule).toBeUndefined();
    expect(settings.careServiceReturnOffsetDays).toBe(4);
    expect(settings.careServiceReturnTime).toBe('18:00');
    expect(settings.careServiceAutoAssumeReturn).toBe(true);
  });

  it('remembers a configured fortnightly pickup schedule across loads, without altering the unrelated return-offset default', async () => {
    await saveAppSettings({ careServiceSchedule: { cadence: 'fortnightly', pickupWeekday: 1, anchorDate: '2026-12-07' } });
    const settings = await loadAppSettings();
    expect(settings.careServiceSchedule).toEqual({ cadence: 'fortnightly', pickupWeekday: 1, anchorDate: '2026-12-07' });
    expect(settings.careServiceReturnOffsetDays).toBe(4);
  });

  it('allows disabling auto-assumed returns', async () => {
    await saveAppSettings({ careServiceAutoAssumeReturn: false });
    expect((await loadAppSettings()).careServiceAutoAssumeReturn).toBe(false);
  });
});

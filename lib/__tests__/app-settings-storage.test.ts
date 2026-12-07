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

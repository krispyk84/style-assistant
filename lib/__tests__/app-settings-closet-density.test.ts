import { beforeEach, describe, expect, it, vi } from 'vitest';

// D06 verification (Project Swiss Package 05) — the settings-store half.
// Every OTHER writer of app settings must leave a stored closet density
// alone. Writers found by grep at the Package 05 commit: theme mode
// (contexts/theme-context.tsx — load-then-spread), last used size
// (SaveToClosetModalContainer / useSaveToClosetForm — load-then-spread),
// the styling brief's remembered formality, Settings' sliders and model
// overrides (patches). None names `closetDensity`; this pins that each
// write shape preserves it.

const storageMock = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn((key: string) => Promise.resolve(storageMock.get(key) ?? null)),
    setItem: vi.fn((key: string, value: string) => {
      storageMock.set(key, value);
      return Promise.resolve();
    }),
    removeItem: vi.fn((key: string) => {
      storageMock.delete(key);
      return Promise.resolve();
    }),
  },
}));

const { loadAppSettings, saveAppSettings } = await import('@/lib/app-settings-storage');
const { coerceClosetDensity, DEFAULT_CLOSET_DENSITY } = await import('@/app/(app)/closet-grid-utils');

beforeEach(() => storageMock.clear());

describe('closet density in the settings store (D06)', () => {
  it('a fresh install resolves to the 3-column default', async () => {
    expect(DEFAULT_CLOSET_DENSITY).toBe(3);
    expect(coerceClosetDensity((await loadAppSettings()).closetDensity)).toBe(3);
  });

  it('a stored 4 survives every other settings writer', async () => {
    await saveAppSettings({ closetDensity: 4 });

    // Patch writers (Settings sliders, model overrides, styling brief).
    await saveAppSettings({ trendiness: 80 });
    await saveAppSettings({ closetMatchSensitivity: 20 });
    await saveAppSettings({ lastStylingFormality: ['business'] });
    await saveAppSettings({ garmentSketchModelOverride: '' });

    // Load-then-spread writers (theme mode, last used size).
    const forTheme = await loadAppSettings();
    await saveAppSettings({ ...forTheme, appearanceMode: 'dark' });
    const forSize = await loadAppSettings();
    await saveAppSettings({ ...forSize, lastUsedSize: 'M' });

    const settings = await loadAppSettings();
    expect(settings.closetDensity).toBe(4);
    expect(coerceClosetDensity(settings.closetDensity)).toBe(4);
  });

  it('density changes persist and read back for each of 2 / 3 / 4', async () => {
    for (const density of [2, 3, 4] as const) {
      await saveAppSettings({ closetDensity: density });
      expect(coerceClosetDensity((await loadAppSettings()).closetDensity)).toBe(density);
    }
  });

  it('untrusted stored values coerce to 3', async () => {
    for (const bad of [0, 1, 5, '4', null, 'compact']) {
      storageMock.set('style-assistant/app-settings', JSON.stringify({ closetDensity: bad }));
      expect(coerceClosetDensity((await loadAppSettings()).closetDensity)).toBe(3);
    }
  });
});

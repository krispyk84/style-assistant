import { beforeEach, describe, expect, it, vi } from 'vitest';

const storageMock = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn((key: string) => Promise.resolve(storageMock.get(key) ?? null)),
    setItem: vi.fn((key: string, value: string) => { storageMock.set(key, value); return Promise.resolve(); }),
    removeItem: vi.fn((key: string) => { storageMock.delete(key); return Promise.resolve(); }),
  },
}));

import { saveAppSettings } from '@/lib/app-settings-storage';
import { resolveModelConfig, parseModelList, BUILTIN_MODEL_DEFAULTS } from '../model-config';

beforeEach(() => {
  storageMock.clear();
});

describe('parseModelList', () => {
  it('returns null for empty/undefined input', () => {
    expect(parseModelList(undefined)).toBeNull();
    expect(parseModelList('')).toBeNull();
    expect(parseModelList('   ')).toBeNull();
  });

  it('splits, trims, and drops empty entries', () => {
    expect(parseModelList('a, b ,, c')).toEqual(['a', 'b', 'c']);
  });
});

describe('resolveModelConfig', () => {
  it('falls back to built-in defaults when nothing is overridden', async () => {
    const config = await resolveModelConfig();
    expect(config).toEqual(BUILTIN_MODEL_DEFAULTS);
  });

  it('applies a saved override on top of the defaults, leaving other fields untouched', async () => {
    await saveAppSettings({ garmentSketchModelOverride: 'gpt-image-2.6-sunburst' });
    const config = await resolveModelConfig();
    expect(config.garmentSketchModel).toBe('gpt-image-2.6-sunburst');
    expect(config.outfitSketchModel).toBe(BUILTIN_MODEL_DEFAULTS.outfitSketchModel);
    expect(config.garmentSketchQuality).toBe(BUILTIN_MODEL_DEFAULTS.garmentSketchQuality);
  });

  it('treats a blank/whitespace-only override as unset', async () => {
    await saveAppSettings({ garmentSketchModelOverride: '   ' });
    const config = await resolveModelConfig();
    expect(config.garmentSketchModel).toBe(BUILTIN_MODEL_DEFAULTS.garmentSketchModel);
  });

  it('parses a comma-separated fallback override', async () => {
    await saveAppSettings({ imageModelFallbacksOverride: 'model-a, model-b' });
    const config = await resolveModelConfig();
    expect(config.imageModelFallbacks).toEqual(['model-a', 'model-b']);
  });
});

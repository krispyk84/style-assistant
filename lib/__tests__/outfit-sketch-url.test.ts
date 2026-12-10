import { describe, it, expect, vi, beforeEach } from 'vitest';

// R4-D — the resolver must NEVER overwrite a local file:// sketch URL with
// the backend tier-sketch URL, in any combination of stored fields.

const mockAppConfig = { apiBaseUrl: 'https://api.example.com', useMockServices: false };

vi.mock('@/constants/config', () => ({
  appConfig: mockAppConfig,
}));

const { resolveSavedSketchImageUrl } = await import('../outfit-sketch-url');

const resolveImageUri = (path: string) => `file:///documents/images/${path}`;

beforeEach(() => {
  mockAppConfig.apiBaseUrl = 'https://api.example.com';
  mockAppConfig.useMockServices = false;
});

describe('resolveSavedSketchImageUrl', () => {
  it('prefers a stored sketchImagePath over everything, resolving it to a file:// URL', () => {
    const resolved = resolveSavedSketchImageUrl(
      {
        sketchImagePath: 'tier-sketch/req-1-casual-0.jpg',
        sketchImageUrl: 'https://api.example.com/outfits/req-1/sketch/casual',
      },
      'req-1',
      'casual',
      resolveImageUri,
    );

    expect(resolved).toEqual({
      sketchImageUrl: 'file:///documents/images/tier-sketch/req-1-casual-0.jpg',
      sketchImagePath: 'tier-sketch/req-1-casual-0.jpg',
    });
  });

  it('heals a row whose file:// URL was overwritten with the backend URL when the path survived', () => {
    const resolved = resolveSavedSketchImageUrl(
      {
        sketchImagePath: 'tier-sketch/req-1-casual-0.jpg',
        sketchImageUrl: 'https://api.example.com/outfits/req-1/sketch/casual',
      },
      'req-1',
      'casual',
      resolveImageUri,
    );

    expect(resolved.sketchImageUrl).toBe('file:///documents/images/tier-sketch/req-1-casual-0.jpg');
  });

  it('keeps an existing file:// URL and derives the key from it', () => {
    const resolved = resolveSavedSketchImageUrl(
      {
        sketchImageUrl:
          'file:///var/mobile/Containers/Data/Application/ABC/Documents/images/tier-sketch/req-1-casual-0.jpg',
      },
      'req-1',
      'casual',
      resolveImageUri,
    );

    expect(resolved).toEqual({
      sketchImageUrl:
        'file:///var/mobile/Containers/Data/Application/ABC/Documents/images/tier-sketch/req-1-casual-0.jpg',
      sketchImagePath: 'tier-sketch/req-1-casual-0.jpg',
    });
  });

  it('keeps a file:// URL outside the images root, without inventing a key', () => {
    const resolved = resolveSavedSketchImageUrl(
      { sketchImageUrl: 'file:///var/mobile/sketch.jpg' },
      'req-1',
      'casual',
      resolveImageUri,
    );

    expect(resolved).toEqual({ sketchImageUrl: 'file:///var/mobile/sketch.jpg', sketchImagePath: undefined });
  });

  it('builds the backend URL only when there is no local sketch', () => {
    const resolved = resolveSavedSketchImageUrl(
      { sketchImageUrl: 'https://api.example.com/outfits/req-1/sketch/casual' },
      'req-1',
      'casual',
      resolveImageUri,
    );

    expect(resolved).toEqual({
      sketchImageUrl: 'https://api.example.com/outfits/req-1/sketch/casual',
      sketchImagePath: undefined,
    });
  });

  it('builds the backend URL for a legacy row with no URL at all', () => {
    const resolved = resolveSavedSketchImageUrl({}, 'req-1', 'smart-casual', resolveImageUri);

    expect(resolved).toEqual({
      sketchImageUrl: 'https://api.example.com/outfits/req-1/sketch/smart-casual',
      sketchImagePath: undefined,
    });
  });

  it('keeps the stored URL as-is when services are mocked', () => {
    mockAppConfig.useMockServices = true;

    const resolved = resolveSavedSketchImageUrl(
      { sketchImageUrl: 'https://api.example.com/outfits/req-1/sketch/casual' },
      'req-1',
      'casual',
      resolveImageUri,
    );

    expect(resolved.sketchImageUrl).toBe('https://api.example.com/outfits/req-1/sketch/casual');
  });

  it('keeps the stored URL as-is when no apiBaseUrl is configured', () => {
    mockAppConfig.apiBaseUrl = '';

    const resolved = resolveSavedSketchImageUrl(
      { sketchImageUrl: 'https://api.example.com/outfits/req-1/sketch/casual' },
      'req-1',
      'casual',
      resolveImageUri,
    );

    expect(resolved.sketchImageUrl).toBe('https://api.example.com/outfits/req-1/sketch/casual');
  });

  it('returns null when there is no URL and no backend to build one from', () => {
    mockAppConfig.apiBaseUrl = '';

    const resolved = resolveSavedSketchImageUrl({}, 'req-1', 'casual', resolveImageUri);

    expect(resolved).toEqual({ sketchImageUrl: null, sketchImagePath: undefined });
  });

  it('treats an explicit null sketchImagePath as absent and falls through to the backend URL', () => {
    const resolved = resolveSavedSketchImageUrl(
      { sketchImagePath: null, sketchImageUrl: null },
      'req-1',
      'casual',
      resolveImageUri,
    );

    expect(resolved.sketchImageUrl).toBe('https://api.example.com/outfits/req-1/sketch/casual');
  });
});

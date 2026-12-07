import { describe, it, expect, vi, beforeEach } from 'vitest';

// Phase 01B — the sketch endpoint now requires auth, so backend-hosted
// sketch image URLs must carry the session Bearer <redacted> on the expo-image
// source. The token must only ever be attached to our own API's URLs —
// never to local file:// URIs, third-party media, or other hosts.

const getApiAuthToken = vi.fn();

vi.mock('@/lib/api/api-client', () => ({
  getApiAuthToken,
}));

vi.mock('@/constants/config', () => ({
  appConfig: { apiBaseUrl: 'https://api.example.com' },
}));

const { buildAuthenticatedImageSource } = await import('../authenticated-image-source');

beforeEach(() => {
  getApiAuthToken.mockReset();
});

describe('buildAuthenticatedImageSource', () => {
  it('attaches the Bearer <redacted> for a backend-hosted sketch URL', () => {
    getApiAuthToken.mockReturnValue('session-token-123');

    const source = buildAuthenticatedImageSource('https://api.example.com/outfits/req-1/sketch/casual');

    expect(source).toEqual({
      uri: 'https://api.example.com/outfits/req-1/sketch/casual',
      headers: { Authorization: 'Bearer session-token-123' },
    });
  });

  it('returns a bare URI when there is no session token', () => {
    getApiAuthToken.mockReturnValue(null);

    const source = buildAuthenticatedImageSource('https://api.example.com/outfits/req-1/sketch/casual');

    expect(source).toEqual({ uri: 'https://api.example.com/outfits/req-1/sketch/casual' });
  });

  it('never attaches the token to a local file URI', () => {
    getApiAuthToken.mockReturnValue('session-token-123');

    const source = buildAuthenticatedImageSource('file:///var/mobile/sketch.jpg');

    expect(source).toEqual({ uri: 'file:///var/mobile/sketch.jpg' });
  });

  it('never attaches the token to a third-party URL, even one that merely contains the API host', () => {
    getApiAuthToken.mockReturnValue('session-token-123');

    const source = buildAuthenticatedImageSource('https://cdn.example.org/https://api.example.com/x.jpg');

    expect(source).toEqual({ uri: 'https://cdn.example.org/https://api.example.com/x.jpg' });
  });
});

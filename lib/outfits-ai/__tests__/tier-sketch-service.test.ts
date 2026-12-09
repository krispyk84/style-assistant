import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

import { generateTierSketchLocally } from '../tier-sketch-service';
import type { LocalTierRecommendation } from '@/lib/db/repositories/outfits.repository';

// ── What this file is ───────────────────────────────────────────────────────
//
// R4-W: proves the visualization-contract wiring in generateTierSketchLocally
// is warn-and-continue — a validator violation is logged as a console.warn
// and the image call still happens. The image client, model config, and
// image store are mocked (no BYOK key on this VM); the real prompt builder
// runs, so the prompt the validator sees is the production one.

const generateImageMock = vi.hoisted(() => vi.fn());
const resolveModelConfigMock = vi.hoisted(() => vi.fn());
const saveImageBase64Mock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/ai/openai-client', () => ({
  openAiClient: { generateImage: generateImageMock },
}));

vi.mock('@/lib/ai/model-config', () => ({
  resolveModelConfig: resolveModelConfigMock,
}));

vi.mock('@/lib/images/local-image-store', () => ({
  saveImageBase64: saveImageBase64Mock,
}));

function recommendation(overrides: Partial<LocalTierRecommendation> = {}): LocalTierRecommendation {
  return {
    tier: 'smart-casual',
    title: 'Smart casual look',
    anchorItem: 'Navy blazer',
    keyPieces: [
      { display_name: 'White Oxford shirt', metadata: { category: 'Shirt', color: 'White', formality: 'Smart Casual', closetItemId: null } },
    ],
    shoes: [
      { display_name: 'Brown loafers', metadata: { category: 'Loafers', color: 'Brown', formality: 'Smart Casual', closetItemId: null } },
    ],
    accessories: [],
    fitNotes: ['True to size'],
    whyItWorks: 'Clean and simple.',
    stylingDirection: 'Keep it casual.',
    detailNotes: ['Roll the sleeves'],
    sketchStatus: 'pending',
    sketchImagePath: null,
    variantIndex: 0,
    ...overrides,
  };
}

let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  generateImageMock.mockReset();
  generateImageMock.mockResolvedValue({ base64: 'aGVsbG8=', mimeType: 'image/jpeg' });
  resolveModelConfigMock.mockReset();
  resolveModelConfigMock.mockResolvedValue({
    garmentSketchModel: 'gpt-image-2.6-flare',
    garmentSketchQuality: 'medium',
    outfitSketchModel: 'gpt-image-2.6-sunburst',
    outfitSketchQuality: 'high',
    textModel: 'gpt-4o-mini',
    imageModelFallbacks: ['gpt-image-2.6-flare'],
  });
  saveImageBase64Mock.mockReset();
  saveImageBase64Mock.mockResolvedValue({
    imagePath: 'tier-sketch/req-1-smart-casual-0.jpg',
    thumbnailPath: 'tier-sketch/req-1-smart-casual-0-thumb.jpg',
    mimeType: 'image/jpeg',
  });
});

afterEach(() => {
  warnSpy.mockRestore();
});

describe('generateTierSketchLocally — visualization-contract wiring', () => {
  it('a valid request warns nothing and generates the sketch', async () => {
    const result = await generateTierSketchLocally(
      'req-1',
      'Navy blazer',
      null,
      null,
      'slim neutral fashion figure',
      recommendation(),
      undefined,
      'data:image/jpeg;base64,AAAA',
    );

    expect(warnSpy).not.toHaveBeenCalled();
    expect(generateImageMock).toHaveBeenCalledTimes(1);
    expect(generateImageMock.mock.calls[0]?.[0].styleRefImageUrls).toEqual(['data:image/jpeg;base64,AAAA']);
    expect(result.imagePath).toBe('tier-sketch/req-1-smart-casual-0.jpg');
  });

  it('a violating request (unattachable file:// headshot, D11) warns AND the generation still proceeds', async () => {
    const result = await generateTierSketchLocally(
      'req-1',
      'Navy blazer',
      null,
      null,
      'slim neutral fashion figure',
      recommendation(),
      undefined,
      'file:///tmp/headshot.jpg',
    );

    // The violation is loud in logs ...
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]?.[0]).toContain('visualization contract');
    expect(warnSpy.mock.calls[0]?.[1]).toMatchObject({ service: 'tier-sketch' });
    // ... but generation proceeds exactly as it would for a valid request.
    expect(generateImageMock).toHaveBeenCalledTimes(1);
    expect(generateImageMock.mock.calls[0]?.[0].styleRefImageUrls).toEqual(['file:///tmp/headshot.jpg']);
    expect(result.imagePath).toBe('tier-sketch/req-1-smart-casual-0.jpg');
  });

  it('no headshot at all warns nothing and generates without a reference image', async () => {
    await generateTierSketchLocally(
      'req-1',
      'Navy blazer',
      null,
      null,
      'slim neutral fashion figure',
      recommendation(),
    );

    expect(warnSpy).not.toHaveBeenCalled();
    expect(generateImageMock).toHaveBeenCalledTimes(1);
    expect(generateImageMock.mock.calls[0]?.[0].styleRefImageUrls).toBeUndefined();
  });
});

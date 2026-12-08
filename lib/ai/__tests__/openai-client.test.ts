import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../api-key-store', () => ({ getOpenAiApiKey: vi.fn(async () => 'sk-test') }));
vi.mock('../model-config', () => ({
  resolveModelConfig: vi.fn(async () => ({
    textModel: 'gpt-4o-mini',
    outfitSketchModel: 'gpt-image-2.6-sunburst',
    outfitSketchQuality: 'high',
    garmentSketchModel: 'gpt-image-2.6-flare',
    garmentSketchQuality: 'medium',
    imageModelFallbacks: [],
  })),
}));

import { openAiClient } from '../openai-client';

// D11: when a supplied style-reference URL failed the scheme check
// (https:// or data: only), generateImage silently dropped EVERY reference
// and fell back to plain text-to-image — while the prompt still claimed a
// photo was attached. The drop is now logged; the plain-path fallback
// itself is unchanged.
describe('openAiClient.generateImage — D11 dropped reference images are logged, not silent', () => {
  const fetchMock = vi.fn();
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

  beforeEach(() => {
    fetchMock.mockReset();
    warnSpy.mockClear();
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ data: [{ b64_json: 'AAA' }] }),
    } as unknown as Response);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('warns and falls back to plain text-to-image when a reference URL has an unsupported scheme', async () => {
    const result = await openAiClient.generateImage({
      prompt: 'Draw the outfit.',
      model: 'gpt-image-2.6-sunburst',
      feature: 'outfit-sketch',
      styleRefImageUrls: ['file:///var/mobile/headshot.jpg'],
    });
    expect(result.base64).toBe('AAA');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('style reference images dropped'),
      expect.objectContaining({ feature: 'outfit-sketch' }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]![0])).toContain('/v1/images/generations');
  });

  it('does not warn when the reference URL is a valid data: URI (the on-device case)', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        output: [{ type: 'image_generation_call', result: 'BBB' }],
        usage: { input_tokens: 1, output_tokens: 1 },
      }),
    } as unknown as Response);
    const result = await openAiClient.generateImage({
      prompt: 'Draw the outfit.',
      model: 'gpt-image-2.6-sunburst',
      feature: 'outfit-sketch',
      styleRefImageUrls: ['data:image/jpeg;base64,AAA'],
    });
    expect(result.base64).toBe('BBB');
    expect(warnSpy).not.toHaveBeenCalledWith(expect.stringContaining('style reference images dropped'), expect.anything());
    expect(String(fetchMock.mock.calls[0]![0])).toContain('/v1/responses');
  });
});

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

// R4-B: createStructuredResponse routes file content (input_file) to
// /v1/responses with the Responses-shaped body, and keeps text-only
// calls on /v1/chat/completions — the routing decision is the content,
// not the caller.
describe('openAiClient.createStructuredResponse — input_file routes to /v1/responses (R4-B)', () => {
  const fetchMock = vi.fn();
  const onUsageMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    onUsageMock.mockClear();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('posts file content to /v1/responses with the input_file part verbatim', async () => {
    const { z } = await import('zod');
    const extractionSchema = z.object({
      days: z.array(z.object({ date: z.string(), location: z.string(), summary: z.string() })),
    });
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        output: [
          {
            type: 'message',
            content: [
              {
                type: 'output_text',
                text: '{"days":[{"date":"2026-09-24","location":"Paris","summary":"Conference all day"}]}',
              },
            ],
          },
        ],
        usage: { input_tokens: 7, output_tokens: 3 },
      }),
    } as unknown as Response);

    const result = await openAiClient.createStructuredResponse({
      schema: extractionSchema,
      jsonSchema: {
        name: 'itinerary_extraction',
        description: 'Day-by-day breakdown',
        schema: { type: 'object', properties: { days: { type: 'array' } }, required: ['days'], additionalProperties: false },
      },
      instructions: 'Extract the days.',
      userContent: [
        { type: 'input_text', text: 'Itinerary document (PDF file attached).' },
        { type: 'input_file', filename: 'itinerary.pdf', file_data: 'JVBERi0xLjQK' },
      ],
      feature: 'trip-itinerary-extraction',
      onUsage: onUsageMock,
    });

    expect(result.days).toEqual([{ date: '2026-09-24', location: 'Paris', summary: 'Conference all day' }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]![0])).toBe('https://api.openai.com/v1/responses');
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1].body)) as {
      model: string;
      instructions: string;
      input: { content: unknown[] }[];
      text: { format: { name: string } };
    };
    expect(body.model).toBe('gpt-4o-mini');
    expect(body.instructions).toBe('Extract the days.');
    expect(body.input[0]!.content).toContainEqual({ type: 'input_file', filename: 'itinerary.pdf', file_data: 'JVBERi0xLjQK' });
    expect(body.text.format.name).toBe('itinerary_extraction');
    expect(onUsageMock).toHaveBeenCalledWith({ feature: 'trip-itinerary-extraction', model: 'gpt-4o-mini', inputTokens: 7, outputTokens: 3 });
  });

  it('keeps text-only calls on /v1/chat/completions', async () => {
    const { z } = await import('zod');
    const textSchema = z.object({ title: z.string() });
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: '{"title":"Navy blazer"}' } }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      }),
    } as unknown as Response);

    const result = await openAiClient.createStructuredResponse({
      schema: textSchema,
      jsonSchema: { name: 'test', schema: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'], additionalProperties: false } },
      instructions: 'Answer.',
      userContent: [{ type: 'input_text', text: 'What is this?' }],
    });

    expect(result).toEqual({ title: 'Navy blazer' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]![0])).toBe('https://api.openai.com/v1/chat/completions');
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1].body)) as { messages: unknown[] };
    expect(body.messages).toHaveLength(2);
  });
});

import { describe, expect, it } from 'vitest';

import {
  buildImageRequestBody,
  buildImageWithRefRequestBody,
  buildStructuredRequestBody,
  buildStructuredResponsesRequestBody,
  contentRequiresResponsesApi,
} from '../openai-request-builder';

// D31: the reference-conditioned request sent `tools: [{ type:
// 'image_generation', … }]` with no `tool_choice`, so the model could
// answer with plain text instead of calling the tool — the parser then
// rejects the reply as OPENAI_IMAGE_INVALID. Forcing the tool call makes
// a text-only reply impossible on this path.
describe('buildImageWithRefRequestBody — D31 tool_choice', () => {
  it('forces the image_generation tool call', () => {
    const body = buildImageWithRefRequestBody({
      orchestratorModel: 'gpt-4o-mini',
      imageModel: 'gpt-image-2.6-sunburst',
      prompt: 'Draw the outfit.',
      styleRefImageUrls: ['data:image/jpeg;base64,AAA'],
      size: '1024x1536',
      quality: 'high',
      outputFormat: 'jpeg',
    }) as Record<string, unknown>;
    expect(body.tool_choice).toEqual({ type: 'image_generation' });
  });

  it('attaches the reference images as input_image entries before the prompt text', () => {
    const body = buildImageWithRefRequestBody({
      orchestratorModel: 'gpt-4o-mini',
      imageModel: 'gpt-image-2.6-sunburst',
      prompt: 'Draw the outfit.',
      styleRefImageUrls: ['data:image/jpeg;base64,AAA', 'data:image/jpeg;base64,BBB'],
      size: '1024x1536',
      quality: 'high',
      outputFormat: 'jpeg',
    }) as { input: { content: { type: string; image_url?: string; text?: string }[] }[] };
    const content = body.input[0]!.content;
    expect(content[0]).toEqual({ type: 'input_image', image_url: 'data:image/jpeg;base64,AAA' });
    expect(content[1]).toEqual({ type: 'input_image', image_url: 'data:image/jpeg;base64,BBB' });
    expect(content[2]).toEqual({ type: 'input_text', text: 'Draw the outfit.' });
  });

  it('names the image model on the tool (not just the orchestrator)', () => {
    const body = buildImageWithRefRequestBody({
      orchestratorModel: 'gpt-4o-mini',
      imageModel: 'gpt-image-2.6-flare',
      prompt: 'Draw the outfit.',
      styleRefImageUrls: ['data:image/jpeg;base64,AAA'],
      size: '1024x1536',
      quality: 'medium',
      outputFormat: 'jpeg',
    }) as { tools: { model: string }[] };
    expect(body.tools[0]!.model).toBe('gpt-image-2.6-flare');
  });
});

describe('buildImageRequestBody — plain text-to-image is untouched', () => {
  it('carries no tools or tool_choice key', () => {
    const body = buildImageRequestBody({
      model: 'gpt-image-2.6-sunburst',
      prompt: 'Draw the outfit.',
      size: '1024x1536',
      quality: 'high',
      outputFormat: 'jpeg',
    }) as Record<string, unknown>;
    expect(body).not.toHaveProperty('tools');
    expect(body).not.toHaveProperty('tool_choice');
  });
});

// R4-B: the itinerary PDF itself is sent to the Responses API as an
// input_file (no on-device PDF text extraction exists). The Chat
// Completions body cannot carry a file part, so file content gets its
// own Responses-shaped builder and an explicit routing predicate.
describe('buildStructuredResponsesRequestBody — input_file (R4-B)', () => {
  const jsonSchema = {
    name: 'itinerary_extraction',
    description: 'Day-by-day breakdown',
    schema: { type: 'object', properties: { days: { type: 'array' } }, required: ['days'], additionalProperties: false },
  };

  it('builds a Responses API body with the file content verbatim alongside the prompt text', () => {
    const body = buildStructuredResponsesRequestBody({
      model: 'gpt-4o-mini',
      instructions: 'Extract the days.',
      userContent: [
        { type: 'input_text', text: 'Itinerary document (PDF file attached).' },
        { type: 'input_file', filename: 'itinerary.pdf', file_data: 'JVBERi0xLjQK' },
      ],
      jsonSchema,
    }) as {
      model: string;
      instructions: string;
      input: { role: string; content: { type: string; filename?: string; file_data?: string; text?: string }[] }[];
      text: { format: { type: string; name: string; strict: boolean; schema: unknown } };
    };
    expect(body.model).toBe('gpt-4o-mini');
    expect(body.instructions).toBe('Extract the days.');
    expect(body.input).toHaveLength(1);
    expect(body.input[0]!.role).toBe('user');
    expect(body.input[0]!.content).toEqual([
      { type: 'input_text', text: 'Itinerary document (PDF file attached).' },
      { type: 'input_file', filename: 'itinerary.pdf', file_data: 'JVBERi0xLjQK' },
    ]);
    expect(body.text.format).toEqual({
      type: 'json_schema',
      name: 'itinerary_extraction',
      description: 'Day-by-day breakdown',
      strict: true,
      schema: jsonSchema.schema,
    });
  });

  it('routes only file content to the Responses API', () => {
    expect(contentRequiresResponsesApi([{ type: 'input_text', text: 'hi' }])).toBe(false);
    expect(contentRequiresResponsesApi([{ type: 'input_image', image_url: 'data:image/jpeg;base64,AAA' }])).toBe(false);
    expect(contentRequiresResponsesApi([{ type: 'input_file', filename: 'a.pdf', file_data: 'AAA' }])).toBe(true);
  });

  it('refuses to build a Chat Completions body from file content instead of silently dropping the file', () => {
    expect(() =>
      buildStructuredRequestBody({
        model: 'gpt-4o-mini',
        instructions: 'Extract the days.',
        userContent: [{ type: 'input_file', filename: 'a.pdf', file_data: 'AAA' }],
        jsonSchema,
      }),
    ).toThrow(/Responses API/);
  });

  it('leaves text/image-only Chat Completions bodies unchanged', () => {
    const body = buildStructuredRequestBody({
      model: 'gpt-4o-mini',
      instructions: 'Extract the days.',
      userContent: [{ type: 'input_text', text: 'Itinerary document text:\n\nParis.' }],
      jsonSchema,
    }) as { messages: { role: string; content: { type: string; text?: string }[] }[] };
    expect(body.messages).toHaveLength(2);
    expect(body.messages[1]!.content).toEqual([{ type: 'text', text: 'Itinerary document text:\n\nParis.' }]);
  });
});

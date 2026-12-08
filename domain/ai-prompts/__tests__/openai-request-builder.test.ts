import { describe, expect, it } from 'vitest';

import {
  buildImageRequestBody,
  buildImageWithRefRequestBody,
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

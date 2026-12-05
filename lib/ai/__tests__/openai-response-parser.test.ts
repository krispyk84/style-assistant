import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { parseStructuredResponse, parseImageResponse, parseImageWithRefResponse } from '../openai-response-parser';
import { AiRequestError } from '../ai-request-error';

const schema = z.object({ title: z.string() });

describe('parseStructuredResponse', () => {
  it('parses valid structured output', () => {
    const raw = { ok: true, status: 200, payload: { choices: [{ message: { content: '{"title":"Navy blazer"}' } }], usage: { prompt_tokens: 10, completion_tokens: 5 } } };
    const result = parseStructuredResponse(raw, schema);
    expect(result.data).toEqual({ title: 'Navy blazer' });
    expect(result.inputTokens).toBe(10);
    expect(result.outputTokens).toBe(5);
  });

  it('throws on a non-ok response', () => {
    const raw = { ok: false, status: 500, payload: { error: { message: 'boom' } } };
    expect(() => parseStructuredResponse(raw, schema)).toThrow(AiRequestError);
  });

  it('throws on missing output text', () => {
    const raw = { ok: true, status: 200, payload: { choices: [{ message: {} }] } };
    expect(() => parseStructuredResponse(raw, schema)).toThrow(/empty response/);
  });

  it('throws on schema mismatch', () => {
    const raw = { ok: true, status: 200, payload: { choices: [{ message: { content: '{"wrong":"shape"}' } }] } };
    expect(() => parseStructuredResponse(raw, schema)).toThrow(/unexpected response shape/);
  });
});

describe('parseImageResponse', () => {
  it('extracts base64 image data on success', () => {
    const raw = { ok: true, status: 200, payload: { data: [{ b64_json: 'abc123' }] } };
    expect(parseImageResponse(raw)).toEqual({ imageBase64: 'abc123' });
  });

  it('marks a content-policy rejection as non-retryable', () => {
    const raw = { ok: false, status: 400, payload: { error: { code: 'content_policy_violation', message: 'nope' } } };
    try {
      parseImageResponse(raw);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(AiRequestError);
      expect((error as AiRequestError).retryable).toBe(false);
      expect((error as AiRequestError).code).toBe('OPENAI_IMAGE_CONTENT_POLICY');
    }
  });

  it('marks a transient 503 as retryable', () => {
    const raw = { ok: false, status: 503, payload: { error: { message: 'server busy' } } };
    try {
      parseImageResponse(raw);
      expect.unreachable();
    } catch (error) {
      expect((error as AiRequestError).retryable).toBe(true);
    }
  });

  it('classifies a 404 model_not_found as OPENAI_IMAGE_MODEL_UNAVAILABLE, not retryable', () => {
    const raw = { ok: false, status: 404, payload: { error: { code: 'model_not_found', message: 'No such model' } } };
    try {
      parseImageResponse(raw);
      expect.unreachable();
    } catch (error) {
      expect((error as AiRequestError).code).toBe('OPENAI_IMAGE_MODEL_UNAVAILABLE');
      expect((error as AiRequestError).retryable).toBe(false);
    }
  });

  it('classifies a 400 invalid_value "does not exist" as OPENAI_IMAGE_MODEL_UNAVAILABLE (the exact shape seen on a real retired model)', () => {
    const raw = { ok: false, status: 400, payload: { error: { code: 'invalid_value', message: "The model 'gpt-image-1-mini' does not exist." } } };
    try {
      parseImageResponse(raw);
      expect.unreachable();
    } catch (error) {
      expect((error as AiRequestError).code).toBe('OPENAI_IMAGE_MODEL_UNAVAILABLE');
      expect((error as AiRequestError).message).toContain("does not exist");
    }
  });

  it('does not classify an ordinary 400 invalid_value as model-unavailable', () => {
    const raw = { ok: false, status: 400, payload: { error: { code: 'invalid_value', message: 'size must be one of 1024x1024, ...' } } };
    try {
      parseImageResponse(raw);
      expect.unreachable();
    } catch (error) {
      expect((error as AiRequestError).code).toBe('OPENAI_IMAGE_FAILED');
    }
  });
});

describe('parseImageWithRefResponse', () => {
  it('finds the image_generation_call item even when it is not at index 0', () => {
    const raw = {
      ok: true,
      status: 200,
      payload: {
        output: [
          { type: 'reasoning', result: null },
          { type: 'image_generation_call', result: 'base64-image-data' },
        ],
        usage: { input_tokens: 100, output_tokens: 20 },
      },
    };
    const result = parseImageWithRefResponse(raw);
    expect(result.imageBase64).toBe('base64-image-data');
    expect(result.inputTokens).toBe(100);
    expect(result.outputTokens).toBe(20);
  });

  it('throws when no image item is present', () => {
    const raw = { ok: true, status: 200, payload: { output: [{ type: 'reasoning' }] } };
    expect(() => parseImageWithRefResponse(raw)).toThrow(/invalid sketch response/);
  });
});

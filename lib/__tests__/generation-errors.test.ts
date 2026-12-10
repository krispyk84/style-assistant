// WP5: the generation-failure classifier. The load-bearing property is the
// negative one — unrecognized input (raw provider text, network errors,
// database errors) NEVER renders verbatim; it maps to the generic failure.
// The positive cases pin the closed set of codes and own-message literals
// the classifier is allowed to render.

import { describe, expect, it } from 'vitest';

import { classifyGenerationError } from '../generation-errors';

describe('classifyGenerationError (WP5)', () => {
  it('missing API key → no-key, with the Settings action signalled', () => {
    const failure = classifyGenerationError({ code: 'OPENAI_API_KEY_MISSING', message: 'Add your OpenAI API key in Settings to use AI features.' });
    expect(failure.kind).toBe('no-key');
    expect(failure.title).toBe('Add your OpenAI key');
    expect(failure.needsApiKey).toBe(true);
  });

  it('provider unreachable → unavailable, covering offline and invalid key', () => {
    for (const code of ['OPENAI_UNAVAILABLE', 'OPENAI_IMAGE_UNAVAILABLE', 'OPENAI_REQUEST_FAILED', 'OPENAI_MODELS_LIST_FAILED']) {
      const failure = classifyGenerationError({ code, message: 'anything' });
      expect(failure.kind).toBe('unavailable');
      expect(failure.title).toBe("Couldn't reach the AI provider");
    }
  });

  it('timeouts → timeout kind', () => {
    for (const code of ['OPENAI_TIMEOUT', 'OPENAI_IMAGE_TIMEOUT', 'TRANSCRIPTION_TIMEOUT']) {
      expect(classifyGenerationError({ code, message: 'x' }).kind).toBe('timeout');
    }
  });

  it('schema mismatch / empty response → schema-mismatch kind', () => {
    expect(classifyGenerationError({ code: 'OPENAI_SCHEMA_MISMATCH', message: 'x' }).kind).toBe('schema-mismatch');
    expect(classifyGenerationError({ code: 'OPENAI_INVALID_RESPONSE', message: 'x' }).kind).toBe('schema-mismatch');
  });

  it('image failures → image-failed kind', () => {
    for (const code of ['OPENAI_IMAGE_FAILED', 'OPENAI_IMAGE_INVALID', 'OPENAI_IMAGE_MODEL_UNAVAILABLE']) {
      expect(classifyGenerationError({ code, message: 'x' }).kind).toBe('image-failed');
    }
    expect(classifyGenerationError({ code: 'OPENAI_IMAGE_CONTENT_POLICY', message: 'x' }).message).toMatch(/flagged/);
  });

  it('raw provider text embedded in a known-code message is never rendered', () => {
    const failure = classifyGenerationError({
      code: 'OPENAI_REQUEST_FAILED',
      message: 'The AI provider could not complete the request. (HTTP 401: Incorrect API key provided: sk-proj-abc123)',
    });
    expect(failure.message).not.toContain('sk-proj');
    expect(failure.message).not.toContain('401');
    expect(failure.message).toBe('Check your connection — or your OpenAI API key in Settings — and try again.');
  });

  it('raw provider text on an image failure is never rendered', () => {
    const failure = classifyGenerationError({
      code: 'OPENAI_IMAGE_FAILED',
      message: 'The AI provider could not generate the sketch. (HTTP 500, server_error: boom)',
    });
    expect(failure.message).not.toContain('500');
    expect(failure.message).not.toContain('boom');
  });

  it('zero-resolvable assembly failure renders our own message verbatim', () => {
    const message = "Couldn't assemble an outfit from your closet. Try a different formality, or add more tops, bottoms, or layers.";
    const failure = classifyGenerationError({ code: 'CLOSET_OUTFITS_INVALID', message });
    expect(failure.kind).toBe('zero-resolvable');
    expect(failure.message).toBe(message);
  });

  it('insufficient-wardrobe messages render verbatim', () => {
    for (const message of [
      'Add at least 10 closet items before generating full outfits.',
      'Your closet needs footwear, bottoms, and a top to build a complete outfit.',
    ]) {
      const failure = classifyGenerationError({ code: 'CLOSET_OUTFITS_INVALID', message });
      expect(failure.kind).toBe('insufficient-wardrobe');
      expect(failure.message).toBe(message);
    }
  });

  it('a wardrobe that cannot support the outfit maps to insufficient-wardrobe with the wardrobe title', () => {
    const message =
      "This wardrobe can't support that outfit. It has no shoes for a Business outfit. Add pieces to Business wardrobe, choose a different formality, or use your entire closet.";
    const failure = classifyGenerationError({ code: 'LOCAL_GENERATION_FAILED', message });
    expect(failure.kind).toBe('insufficient-wardrobe');
    expect(failure.title).toBe("This wardrobe can't support that outfit");
    expect(failure.message).toBe(message);
  });

  it('the ≥10 gate message maps to below-gate', () => {
    const failure = classifyGenerationError({
      code: 'CLOSET_ANALYSE_FAILED',
      message: 'Add at least 10 clothing items to unlock closet analysis.',
    });
    expect(failure.kind).toBe('below-gate');
  });

  it('variations failures map to the variations title with our own message', () => {
    const failure = classifyGenerationError({
      code: 'CLOSET_OUTFITS_INVALID',
      message: 'Could not generate variations for that outfit. Please try again.',
    });
    expect(failure.title).toBe("Couldn't generate variations");
    expect(failure.message).toBe('Could not generate variations for that outfit. Please try again.');
  });

  it('a missing request id maps to not-found', () => {
    expect(classifyGenerationError(new Error('Missing request id.')).kind).toBe('not-found');
    expect(classifyGenerationError({ code: 'NOT_FOUND', message: 'No outfit request exists for the provided id.' }).kind).toBe('not-found');
  });

  it('unrecognized input maps to the generic failure — raw text never renders', () => {
    const inputs: unknown[] = [
      new Error('Network request failed'),
      new Error('database disk image is malformed'),
      { code: 'SOME_NEW_PROVIDER_CODE', message: 'Something the model said (HTTP 418: teapot)' },
      'plain string nobody recognizes',
      null,
      undefined,
      42,
    ];
    for (const input of inputs) {
      const failure = classifyGenerationError(input);
      expect(failure.kind).toBe('unknown');
      expect(failure.title).toBe('Something went wrong');
      expect(failure.message).toBe('Please try again.');
    }
  });

  it('an Error instance carrying a code classifies by code', () => {
    const error = new Error('Add your OpenAI API key in Settings to use AI features.') as Error & { code: string };
    error.code = 'OPENAI_API_KEY_MISSING';
    expect(classifyGenerationError(error).kind).toBe('no-key');
  });
});

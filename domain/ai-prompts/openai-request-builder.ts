// ── Shared input types ────────────────────────────────────────────────────────

export type InputContent =
  | { type: 'input_text'; text: string }
  | { type: 'input_image'; image_url: string; detail?: 'low' | 'high' | 'auto' };

export type JsonSchemaConfig = {
  name: string;
  description?: string;
  schema: Record<string, unknown>;
};

// ── Internal mapping ──────────────────────────────────────────────────────────
// Map Responses API content types to Chat Completions content part types.

function toCompletionsContent(content: InputContent): object {
  if (content.type === 'input_text') {
    return { type: 'text', text: content.text };
  }
  return {
    type: 'image_url',
    image_url: {
      url: content.image_url,
      ...(content.detail ? { detail: content.detail } : {}),
    },
  };
}

// ── Request body builders ─────────────────────────────────────────────────────
// Pure functions — no env reads, no side effects.

export function buildStructuredRequestBody(params: {
  model: string;
  instructions: string;
  userContent: InputContent[];
  jsonSchema: JsonSchemaConfig;
}): object {
  return {
    model: params.model,
    messages: [
      { role: 'system', content: params.instructions },
      { role: 'user', content: params.userContent.map(toCompletionsContent) },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: params.jsonSchema.name,
        description: params.jsonSchema.description,
        strict: true,
        schema: params.jsonSchema.schema,
      },
    },
  };
}

export function buildImageRequestBody(params: {
  model: string;
  prompt: string;
  size: string;
  quality: string;
  outputFormat: string;
}): object {
  return {
    model: params.model,
    prompt: params.prompt,
    size: params.size,
    quality: params.quality,
    output_format: params.outputFormat,
  };
}

export function buildImageWithRefRequestBody(params: {
  /** The top-level Responses API model -- a chat-capable orchestrator (e.g. gpt-4o-mini), NOT an image model. */
  orchestratorModel: string;
  /**
   * The image_generation tool's own `model` field -- missing from this
   * request body until now, meaning every ref-conditioned call had been
   * silently relying on whatever undocumented default OpenAI applies when
   * it's omitted, rather than actually requesting Flare/Sunburst. OpenAI's
   * own docs example explicitly sets this field
   * ({ "type": "image_generation", "model": "gpt-image-2.5-sunburst" }).
   */
  imageModel: string;
  prompt: string;
  styleRefImageUrls: string[];
  size: string;
  quality: string;
  outputFormat: string;
}): object {
  return {
    model: params.orchestratorModel,
    input: [
      {
        role: 'user',
        content: [
          ...params.styleRefImageUrls.map((url) => ({ type: 'input_image', image_url: url })),
          { type: 'input_text', text: params.prompt },
        ],
      },
    ],
    tools: [
      {
        type: 'image_generation',
        model: params.imageModel,
        size: params.size,
        quality: params.quality,
        output_format: params.outputFormat,
      },
    ],
    // D31: force the image_generation tool call. Without tool_choice the
    // model may answer with plain text instead of calling the tool, which
    // the response parser then rejects as OPENAI_IMAGE_INVALID — every
    // headshot-backed sketch failing for a reason that looks like a model
    // error. The Responses API accepts { type: 'image_generation' } here.
    tool_choice: { type: 'image_generation' },
  };
}

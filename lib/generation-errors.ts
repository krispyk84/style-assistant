// ── Generation failure classification (WP5, Craft Pass 07) ───────────────────
// One canonical mapping from any thrown error / service error to the
// user-facing failure state: a kind, a plain-language title + message, and
// whether the fix lives in Settings (missing API key). Pure and RN-free so
// it stays directly unit-testable (same precedent as lib/week-days.ts).
//
// Why this exists: the error taxonomy already exists at the AI layer
// (AiRequestError codes) but never reached the UI intact — the service
// boundary (local-first-closet-service.ts's toErrorResponse,
// local-first-outfits-service.ts's fail()) replaced the code with a fixed
// fallback and passed `error.message` straight through, and the response
// parser embeds raw provider text into those messages
// ("(HTTP 401: Incorrect API key provided: …)"). Three surfaces rendered
// that raw text verbatim: GenerateOutfitsScreen's error view, the
// Wardrobe intelligence full-error state, and GeneratedSketchPanel's
// failedDetail via sketchErrorMessage. Nothing unrecognized is ever
// rendered: the classifier keys on the error CODE first, then on our own
// known-safe message literals, and falls back to a generic message for
// anything else. Raw text still goes to console.error at the throw site
// (diagnostics), never to the screen.
//
// The message literals matched below are this repo's own thrown strings
// (closet-outfit-generation-service.ts, closet-analysis-service.ts). If a
// service changes one, the classifier falls back to the generic copy —
// safe by default — and the classifier test pins the literals so the drift
// is caught.

export type GenerationFailureKind =
  | 'no-key'
  | 'unavailable'
  | 'timeout'
  | 'schema-mismatch'
  | 'image-failed'
  | 'zero-resolvable'
  | 'insufficient-wardrobe'
  | 'below-gate'
  | 'not-found'
  | 'unknown';

export type GenerationFailure = {
  kind: GenerationFailureKind;
  /** Plain-language title for the ErrorState / toast. */
  title: string;
  /** Plain-language message — always safe to render. */
  message: string;
  /** True when the fix lives in Settings (missing/invalid API key). */
  needsApiKey?: boolean;
};

type ErrorShape = {
  code?: unknown;
  message?: unknown;
};

function readShape(error: unknown): { code?: string; message?: string } {
  if (error === null || error === undefined) return {};
  if (typeof error === 'string') return { message: error };
  if (typeof error === 'object') {
    const shape = error as ErrorShape;
    return {
      code: typeof shape.code === 'string' ? shape.code : undefined,
      message: typeof shape.message === 'string' ? shape.message : undefined,
    };
  }
  return {};
}

const GENERIC: GenerationFailure = {
  kind: 'unknown',
  title: 'Something went wrong',
  message: 'Please try again.',
};

/** Our own message literals (see the header comment) — the closed set that may be rendered verbatim. */
const GATE_MESSAGE = 'Add at least 10 clothing items to unlock closet analysis.';
const INSUFFICIENT_WARDROBE_PREFIXES = [
  'Add at least 10 closet items before generating full outfits.',
  'Your closet needs footwear, bottoms, and a top to build a complete outfit.',
];
const ZERO_RESOLVABLE_PREFIX = "Couldn't assemble an outfit from your closet.";
/**
 * Collections (C04): thrown by lib/wardrobes/wardrobe-scope.ts's
 * CollectionCannotSupportError when a chosen wardrobe cannot support the
 * requested generation. The literal is pinned here and in that file —
 * if either changes, change both, plus the classifier test.
 */
const WARDROBE_CANNOT_SUPPORT_PREFIX = "This wardrobe can't support that outfit.";
const VARIATIONS_MESSAGES = [
  'Could not generate variations for that outfit. Please try again.',
  'The selected outfit no longer matches your closet.',
  'Select 1 or 2 items from the outfit to swap.',
  'Your closet does not have another item in the same category to swap in.',
  'This outfit no longer matches your closet.',
];

function classifyByCode(code: string): GenerationFailure | null {
  switch (code) {
    case 'OPENAI_API_KEY_MISSING':
      return {
        kind: 'no-key',
        title: 'Add your OpenAI key',
        message: 'AI features need your OpenAI API key. Add it in Settings to keep going.',
        needsApiKey: true,
      };
    case 'OPENAI_UNAVAILABLE':
    case 'OPENAI_IMAGE_UNAVAILABLE':
    case 'TRANSCRIPTION_UNAVAILABLE':
    case 'OPENAI_REQUEST_FAILED':
    case 'OPENAI_MODELS_LIST_FAILED':
      // OPENAI_REQUEST_FAILED's message carries raw provider text
      // ("(HTTP 401: …)") — never render it. The copy covers both the
      // offline case and the invalid-key case, since the client cannot
      // distinguish them (both surface as a failed fetch).
      return {
        kind: 'unavailable',
        title: "Couldn't reach the AI provider",
        message: 'Check your connection — or your OpenAI API key in Settings — and try again.',
      };
    case 'OPENAI_TIMEOUT':
    case 'OPENAI_IMAGE_TIMEOUT':
    case 'TRANSCRIPTION_TIMEOUT':
      return {
        kind: 'timeout',
        title: 'The AI provider timed out',
        message: 'The request took too long. Try again.',
      };
    case 'OPENAI_SCHEMA_MISMATCH':
    case 'OPENAI_INVALID_RESPONSE':
      return {
        kind: 'schema-mismatch',
        title: 'Unexpected AI response',
        message: "The AI provider returned a response we couldn't use. Try again.",
      };
    case 'OPENAI_IMAGE_FAILED':
    case 'OPENAI_IMAGE_INVALID':
    case 'OPENAI_IMAGE_MODEL_UNAVAILABLE':
      // The message carries raw provider detail ("(HTTP …: …)") — generic copy.
      return {
        kind: 'image-failed',
        title: "Couldn't generate the sketch",
        message: 'The AI provider could not generate the sketch. Try again.',
      };
    case 'OPENAI_IMAGE_CONTENT_POLICY':
      return {
        kind: 'image-failed',
        title: "Couldn't generate the sketch",
        message: 'The AI provider flagged this request. Try a different outfit.',
      };
    case 'NOT_FOUND':
      return {
        kind: 'not-found',
        title: 'Result not found',
        message: "This result couldn't be found. It may have been deleted.",
      };
    default:
      return null;
  }
}

function classifyByMessage(message: string): GenerationFailure | null {
  if (message === GATE_MESSAGE) {
    return { kind: 'below-gate', title: 'Full report locked', message };
  }
  if (INSUFFICIENT_WARDROBE_PREFIXES.some((prefix) => message.startsWith(prefix))) {
    return { kind: 'insufficient-wardrobe', title: 'Not enough to work with', message };
  }
  if (message.startsWith(ZERO_RESOLVABLE_PREFIX)) {
    return { kind: 'zero-resolvable', title: "Couldn't assemble an outfit", message };
  }
  if (message.startsWith(WARDROBE_CANNOT_SUPPORT_PREFIX)) {
    return { kind: 'insufficient-wardrobe', title: "This wardrobe can't support that outfit", message };
  }
  if (VARIATIONS_MESSAGES.some((known) => message.startsWith(known))) {
    return { kind: 'zero-resolvable', title: "Couldn't generate variations", message };
  }
  if (message === 'Missing request id.') {
    return {
      kind: 'not-found',
      title: 'Result not found',
      message: "This result couldn't be found. It may have been deleted.",
    };
  }
  return null;
}

/**
 * Map any thrown error, service error ({ code, message }), or plain string
 * to the canonical user-facing failure. Never returns raw provider, network,
 * or database text: unrecognized input maps to the generic failure.
 */
export function classifyGenerationError(error: unknown): GenerationFailure {
  const { code, message } = readShape(error);
  if (code) {
    const byCode = classifyByCode(code);
    if (byCode) return byCode;
  }
  if (message) {
    const byMessage = classifyByMessage(message);
    if (byMessage) return byMessage;
  }
  return GENERIC;
}

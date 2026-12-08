// On-device replacement for backend/src/modules/closet/closet-analysis.service.ts
// (analyzeClosetItem, classifyItemKind, matchClosetItems), as part of the
// local-first migration's BYOK AI cutover. Reuses the exact same prompt
// construction (domain/closet/closet-prompt-builders.ts, moved verbatim
// from the backend file this ports) and response schemas
// (domain/closet/closet-analyze-match.schemas.ts), calling OpenAI directly
// via lib/ai/openai-client.ts instead of routing through the backend.
//
// Simpler than the backend version in one respect: the backend's
// imageUrlToDataUrl had to choose between reading a local disk path or
// making an HTTP fetch, because a stored URL could point at either. On
// device, the image is always already a local file (picked, or already
// saved under lib/images/local-image-store.ts) -- reading it to a base64
// data URL is a single expo-file-system call, no network path needed.

import { File } from 'expo-file-system';
import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import {
  ANALYZE_INSTRUCTIONS,
  buildAnalyzeUserContent,
  buildAnalyzeJsonSchema,
  buildMatchJsonSchema,
  buildMatchUserContent,
  buildMatchInstructions,
} from '@/domain/closet/closet-prompt-builders';
import { analyzeResponseSchema, matchResponseSchema } from '@/domain/closet/closet-analyze-match.schemas';
import {
  buildClassifyItemKindPrompt,
  itemKindResponseSchema,
  type ItemKindResponse,
} from '@/domain/ai-prompts/fragrance-classify.prompts';
import {
  filterCandidatesPerSuggestion,
  buildCandidateItemsForLlm,
  type ClosetMatchCandidateItem,
  type ClosetMatchSuggestion,
} from '@/domain/closet/closet-matcher';

function mimeTypeFromUri(uri: string): string {
  const ext = uri.split('.').pop()?.toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

/** Reads a local file:// (or already-absolute) image URI into a data: URL for an OpenAI vision call. Returns null when the file is missing or unreadable — and logs it (D16): a missing identity/garment image used to fail silently, with callers falling back to a generic figure and no trace of why. */
export function localImageToDataUrl(uri: string): string | null {
  // Never log a data: URI's contents — only its (short) scheme prefix.
  const safeUri = uri.startsWith('data:') ? '(data: URI)' : uri;
  try {
    const file = new File(uri);
    if (!file.exists) {
      console.warn('[closet-ai] local image file no longer exists, returning null', { uri: safeUri });
      return null;
    }
    const base64 = file.base64Sync();
    return `data:${mimeTypeFromUri(uri)};base64,${base64}`;
  } catch (error) {
    console.warn('[closet-ai] failed to read local image file, returning null', { uri: safeUri, error });
    return null;
  }
}

export type AnalyzeClosetItemInput = {
  /** A local file:// URI -- either a freshly-picked temp image, or an already-saved lib/images path. */
  imageUri?: string | null;
  description?: string;
};

export async function analyzeClosetItemLocally(input: AnalyzeClosetItemInput, onUsage?: OnUsage) {
  const resolvedDataUrl = input.imageUri ? localImageToDataUrl(input.imageUri) : null;

  return openAiClient.createStructuredResponse({
    schema: analyzeResponseSchema,
    jsonSchema: buildAnalyzeJsonSchema(),
    instructions: ANALYZE_INSTRUCTIONS,
    userContent: buildAnalyzeUserContent({ description: input.description }, resolvedDataUrl),
    feature: 'closet-analyze',
    onUsage,
  });
}

export async function classifyItemKindLocally(imageUri: string, onUsage?: OnUsage): Promise<ItemKindResponse> {
  const resolvedDataUrl = localImageToDataUrl(imageUri);
  if (!resolvedDataUrl) {
    throw new Error('The item image is no longer available.');
  }

  const { instructions, jsonSchema } = buildClassifyItemKindPrompt();
  return openAiClient.createStructuredResponse({
    schema: itemKindResponseSchema,
    jsonSchema,
    instructions,
    userContent: [
      { type: 'input_image', image_url: resolvedDataUrl, detail: 'high' },
      { type: 'input_text', text: 'What kind of closet item is shown in this photo?' },
    ],
    feature: 'fragrance-classify',
    onUsage,
  });
}

type MatchItemShape = ClosetMatchCandidateItem & {
  title: string;
  brand?: string;
  colorFamily?: string;
  material?: string;
  formality?: string;
  lensShape?: string;
};

export type MatchClosetItemsInput<TItem extends MatchItemShape, TSuggestion extends ClosetMatchSuggestion & { display_name: string; color?: string }> = {
  items: TItem[];
  suggestions: TSuggestion[];
  excludeItemIds?: string[];
  sensitivity?: number;
};

export async function matchClosetItemsLocally<
  TItem extends MatchItemShape,
  TSuggestion extends ClosetMatchSuggestion & { display_name: string; color?: string },
>(input: MatchClosetItemsInput<TItem, TSuggestion>, onUsage?: OnUsage) {
  if (!input.items.length) {
    return {
      matches: input.suggestions.map((s, i) => ({ suggestionIndex: i, suggestion: s.display_name, matchedItemId: null as string | null })),
    };
  }

  const excludeSet = new Set(input.excludeItemIds ?? []);
  const availableItems = excludeSet.size ? input.items.filter((item) => !excludeSet.has(item.id)) : input.items;

  const candidatesPerSuggestion = filterCandidatesPerSuggestion(input.suggestions, availableItems);
  const itemsForLlm = buildCandidateItemsForLlm(availableItems, candidatesPerSuggestion);

  if (!itemsForLlm.length) {
    return {
      matches: input.suggestions.map((s, i) => ({ suggestionIndex: i, suggestion: s.display_name, matchedItemId: null as string | null })),
    };
  }

  const result = await openAiClient.createStructuredResponse({
    schema: matchResponseSchema,
    jsonSchema: buildMatchJsonSchema(),
    instructions: buildMatchInstructions(input.sensitivity),
    userContent: buildMatchUserContent(itemsForLlm, input.suggestions, candidatesPerSuggestion),
    feature: 'closet-match',
    onUsage,
  });

  return {
    matches: result.matches.map((m) => ({
      suggestionIndex: m.suggestionIndex,
      suggestion: input.suggestions[m.suggestionIndex]?.display_name ?? '',
      matchedItemId: m.matchedItemId,
    })),
  };
}

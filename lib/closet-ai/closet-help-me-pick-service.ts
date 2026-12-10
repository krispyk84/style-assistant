// On-device port of backend/src/modules/closet/closet.service.ts's
// helpMePick, as part of the local-first migration's closet
// outfit-generation cutover. Reuses domain/ai-prompts/help-me-pick.prompts.ts
// and domain/closet/closet-outfit-schemas.ts (helpMePickResponseSchema,
// HELP_ME_PICK_JSON_SCHEMA), both already shared with the backend.

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { imageUriFor } from '@/lib/images/local-image-store';
import { buildHelpMePickSystemPrompt, buildHelpMePickUserPrompt, type ClosetIndexItem } from '@/domain/ai-prompts/help-me-pick.prompts';
import { helpMePickResponseSchema, HELP_ME_PICK_JSON_SCHEMA } from '@/domain/closet/closet-outfit-schemas';
import { getClosetItems } from '@/lib/db/repositories/closet-items.repository';
import type { AnyVestureDb, ClosetItemRow } from '@/lib/db/repositories/closet-items.repository';
import type { HelpMePickRequest, HelpMePickResponse } from '@/types/api';

// Categories eligible as anchor pieces (tops, outerwear, bottoms) -- not
// shared with lib/closet-match-taxonomy.ts's CATEGORY_TO_GROUP, mirroring
// the backend's own closet.repository.ts (also kept local there).
const ELIGIBLE_CATEGORIES = new Set([
  'Shirt', 'Polo', 'Knitwear', 'Cardigan', 'Hoodie',
  'T-Shirt', 'Tank Top', 'Swim Shirt', 'Performance Top', 'Athletic Top',
  'Blazer', 'Sports Jacket', 'Jacket', 'Overshirt', 'Coat', 'Suit',
  'Trousers', 'Denim', 'Shorts',
]);

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

export async function helpMePickLocally(
  request: HelpMePickRequest,
  database: AnyVestureDb,
  onUsage?: OnUsage,
): Promise<HelpMePickResponse> {
  const allItems = await getClosetItems(database);
  const eligible = allItems.filter((item) => ELIGIBLE_CATEGORIES.has(item.category));
  if (eligible.length < 3) {
    throw new Error('Add at least 3 eligible pieces (tops, outerwear, or bottoms) to use Help Me Pick.');
  }

  const rejectedSet = new Set(request.rejectedIds ?? []);

  // Cross-session exclusion: last 5 most recently anchored items act as
  // soft "recently chosen" hints, passed to the LLM as context rather than
  // hard-excluded.
  const recentlyPickedIds = eligible
    .filter((item) => item.lastAnchoredAt !== null)
    .sort((a, b) => b.lastAnchoredAt!.getTime() - a.lastAnchoredAt!.getTime())
    .slice(0, 5)
    .map((item) => item.id)
    .filter((id) => !rejectedSet.has(id));

  // Weighted shuffle so the LLM sees a different ordering every call:
  //   Group A: never anchored -> shuffled -> front
  //   Group B: anchored, last anchor > 7 days ago -> shuffled -> middle
  //   Group C: anchored within last 7 days -> shuffled -> back
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const available = eligible.filter((item) => !rejectedSet.has(item.id));
  const groupA = shuffle(available.filter((i) => i.timesAnchored === 0));
  const groupB = shuffle(available.filter((i) => i.timesAnchored > 0 && (!i.lastAnchoredAt || i.lastAnchoredAt < sevenDaysAgo)));
  const groupC = shuffle(available.filter((i) => i.timesAnchored > 0 && i.lastAnchoredAt !== null && i.lastAnchoredAt >= sevenDaysAgo));
  const sorted = [...groupA, ...groupB, ...groupC];

  const index: ClosetIndexItem[] = sorted.map((item) => ({
    id: item.id,
    name: item.title,
    category: item.category,
    color_family: item.colorFamily ?? null,
    formality: item.formality ?? null,
    silhouette: item.silhouette ?? null,
    season: item.season ?? null,
    material: item.material ?? null,
    brand: item.brand || null,
    times_anchored: item.timesAnchored,
  }));

  if (index.length === 0) {
    throw new Error('No eligible pieces remaining after exclusions.');
  }

  const indexById = new Map(eligible.map((item) => [item.id, item]));
  const modelConfig = await resolveModelConfig();

  // Retry up to 2 times if the model returns an invalid id, then fall back
  // to the first (least-recently-anchored) item in the shuffled index.
  let lastResult: { itemId: string; reason: string } | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await openAiClient.createStructuredResponse({
      schema: helpMePickResponseSchema,
      jsonSchema: HELP_ME_PICK_JSON_SCHEMA,
      instructions: buildHelpMePickSystemPrompt(request.stylistId),
      userContent: [
        {
          type: 'input_text',
          text: buildHelpMePickUserPrompt({
            index,
            dayType: request.dayType,
            vibe: request.vibe,
            risk: request.risk,
            season: request.season,
            recentlyPickedIds,
          }),
        },
      ],
      model: modelConfig.textModel,
      feature: 'help-me-pick',
      onUsage,
    });
    if (indexById.has(result.itemId)) {
      lastResult = result;
      break;
    }
  }

  if (!lastResult || !indexById.has(lastResult.itemId)) {
    const fallback = index[0]!;
    lastResult = { itemId: fallback.id, reason: 'A strong starting point for your look.' };
  }

  const chosen: ClosetItemRow = indexById.get(lastResult.itemId)!;
  const imageUrl = chosen.sketchImagePath
    ? imageUriFor(chosen.sketchImagePath)
    : chosen.uploadedImagePath
      ? imageUriFor(chosen.uploadedImagePath)
      : null;

  return {
    itemId: chosen.id,
    itemTitle: chosen.title,
    itemImageUrl: imageUrl,
    itemFitStatus: chosen.fitStatus ?? null,
    reason: lastResult.reason,
    stylistId: request.stylistId,
  };
}

// Local spend tracking for BYOK AI calls (architecture assessment §6) --
// under BYOK there is no shared bill to protect server-side, so this is
// purely a convenience for the user to see their own spend against their
// own key, not an operator cost control the way backend/src/ai/
// openai-usage-tracker.ts's equivalent was.
//
// Not unit-tested directly (it's a one-line fire-and-forget wrapper
// around the db singleton, same native-module-import constraint as
// lib/db/client.ts itself) -- the thing worth testing, the repository
// insert logic, is exercised via lib/db/repositories' own tests against
// the real schema.

import { db } from '@/lib/db/client';
import { aiUsageEntries } from '@/lib/db/schema';
import { randomUuid } from '@/lib/uuid';
import { calcTextCost, calcImageCost, TRANSCRIPTION_COST_PER_CLIP_USD } from '@/domain/usage/costs';
import type { UsageReport } from './openai-client';

function monthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

// size/quality present (generateImage/editImage) -> image pricing;
// the transcription feature -> its own flat per-clip estimate (no
// token/size/quality signal exists to price it off of otherwise);
// everything else (createStructuredResponse) -> token-based text pricing.
// Same "dashboard estimate, not billing source of truth" framing
// domain/usage/costs.ts's own header comment documents.
function estimateCostUsd(usage: UsageReport): number {
  if (usage.size && usage.quality) {
    return calcImageCost(usage.model, usage.size, usage.quality);
  }
  if (usage.feature === 'stylist-brief-transcription') {
    return TRANSCRIPTION_COST_PER_CLIP_USD;
  }
  return calcTextCost(usage.inputTokens ?? 0, usage.outputTokens ?? 0);
}

export function recordAiUsage(usage: UsageReport): void {
  const now = new Date();
  void db
    .insert(aiUsageEntries)
    .values({
      id: randomUuid(),
      monthKey: monthKey(now),
      feature: usage.feature,
      model: usage.model,
      costUsd: estimateCostUsd(usage),
      inputTokens: usage.inputTokens ?? null,
      outputTokens: usage.outputTokens ?? null,
      createdAt: now,
    })
    .catch((error) => console.warn('[ai-usage] failed to record usage entry', error));
}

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
import type { UsageReport } from './openai-client';

function monthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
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
      costUsd: 0, // BYOK: cost isn't computed on-device yet -- token counts alone are kept for now; see README.
      inputTokens: usage.inputTokens ?? null,
      outputTokens: usage.outputTokens ?? null,
      createdAt: now,
    })
    .catch((error) => console.warn('[ai-usage] failed to record usage entry', error));
}

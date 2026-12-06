// See closet-items.repository.ts's header comment for the pattern this
// (and every other domain repository) follows.
//
// Mirrors backend/src/modules/seasonal-trends/trend-feedback.repository.ts.
// No supabaseUserId scoping needed (single device = single account).

import { eq, and } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { trendFeedback } from '../schema';
import { normalizeTrendKey, type TrendFeedbackValue } from '@/domain/seasonal/trend-key';

export { normalizeTrendKey };
export type { TrendFeedbackValue };

export async function findAllTrendFeedback(fashionGender: string, database: AnyVestureDb): Promise<{ trendNameKey: string; feedback: string }[]> {
  return database.select().from(trendFeedback).where(eq(trendFeedback.fashionGender, fashionGender));
}

export async function upsertTrendFeedback(fashionGender: string, trendName: string, feedback: TrendFeedbackValue, database: AnyVestureDb): Promise<void> {
  const trendNameKey = normalizeTrendKey(trendName);
  const existing = await database
    .select()
    .from(trendFeedback)
    .where(and(eq(trendFeedback.fashionGender, fashionGender), eq(trendFeedback.trendNameKey, trendNameKey)))
    .limit(1);

  if (existing[0]) {
    await database.update(trendFeedback).set({ feedback, updatedAt: new Date() }).where(eq(trendFeedback.id, existing[0].id));
    return;
  }

  const now = new Date();
  await database.insert(trendFeedback).values({ id: `${fashionGender}-${trendNameKey}`, fashionGender, trendNameKey, feedback, createdAt: now, updatedAt: now });
}

export async function clearTrendFeedback(fashionGender: string, trendName: string, database: AnyVestureDb): Promise<void> {
  const trendNameKey = normalizeTrendKey(trendName);
  await database.delete(trendFeedback).where(and(eq(trendFeedback.fashionGender, fashionGender), eq(trendFeedback.trendNameKey, trendNameKey)));
}

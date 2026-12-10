// On-device repository for closetOutfitFeedback (lib/db/schema.ts), ported
// as part of the local-first migration's closet-outfit-generation cutover.
// Mirrors backend/src/modules/closet/closet.repository.ts's
// createOutfitFeedbackRows/getRecentlyUsedItemIds/getPreferenceItemIds/
// setOutfitFeedback -- same pattern as closet-items.repository.ts: every
// function takes `database` as a required parameter, never importing
// lib/db/client.ts's singleton directly (see that file's header comment
// for why). No supabaseUserId scoping -- single-user on-device database.

import { eq, inArray, desc } from 'drizzle-orm';
import { closetOutfitFeedback } from '../schema';
import type { AnyVestureDb } from './closet-items.repository';
import { randomUuid } from '@/lib/uuid';

export type ClosetOutfitFeedbackRow = typeof closetOutfitFeedback.$inferSelect;
export type ClosetOutfitFeedbackValue = 'love' | 'hate' | null;

/** One row per outfit created at generation time, later updated in place when the user taps love/hate. */
export async function createOutfitFeedbackRows(
  outfits: { title: string; itemIds: string[] }[],
  formality: string,
  database: AnyVestureDb,
): Promise<ClosetOutfitFeedbackRow[]> {
  if (outfits.length === 0) return [];
  const now = new Date();
  const rows = outfits.map((outfit) => ({
    id: randomUuid(),
    formality,
    title: outfit.title,
    itemIds: outfit.itemIds,
    feedback: null,
    createdAt: now,
    updatedAt: now,
  }));
  return database.insert(closetOutfitFeedback).values(rows).returning();
}

/** Item ids used across this device's last `limit` generated outfits — a variety signal for the next prompt. */
export async function getRecentlyUsedItemIds(limit: number, database: AnyVestureDb): Promise<string[]> {
  const rows = await database
    .select({ itemIds: closetOutfitFeedback.itemIds })
    .from(closetOutfitFeedback)
    .orderBy(desc(closetOutfitFeedback.createdAt))
    .limit(limit);
  const ids = new Set<string>();
  for (const row of rows) {
    for (const id of row.itemIds) ids.add(id);
  }
  return [...ids];
}

/** Item ids from this device's loved/hated outfits — a preference signal for the next prompt. */
export async function getPreferenceItemIds(database: AnyVestureDb): Promise<{ loved: string[]; hated: string[] }> {
  const rows = await database
    .select({ itemIds: closetOutfitFeedback.itemIds, feedback: closetOutfitFeedback.feedback })
    .from(closetOutfitFeedback)
    .where(inArray(closetOutfitFeedback.feedback, ['love', 'hate']))
    .orderBy(desc(closetOutfitFeedback.createdAt))
    .limit(100);
  const loved = new Set<string>();
  const hated = new Set<string>();
  for (const row of rows) {
    const target = row.feedback === 'love' ? loved : hated;
    for (const id of row.itemIds) target.add(id);
  }
  return { loved: [...loved], hated: [...hated] };
}

export async function setOutfitFeedback(
  id: string,
  feedback: ClosetOutfitFeedbackValue,
  database: AnyVestureDb,
): Promise<boolean> {
  const rows = await database
    .update(closetOutfitFeedback)
    .set({ feedback, updatedAt: new Date() })
    .where(eq(closetOutfitFeedback.id, id))
    .returning({ id: closetOutfitFeedback.id });
  return rows.length > 0;
}

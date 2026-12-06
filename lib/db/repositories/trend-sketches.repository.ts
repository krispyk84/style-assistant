// See closet-items.repository.ts's header comment for the pattern this
// (and every other domain repository) follows.
//
// Mirrors backend/src/modules/seasonal-trends/trend-sketch.repository.ts.

import { eq, and, lt, inArray } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { trendSketches } from '../schema';
import { normalizeTrendKey } from '@/domain/seasonal/trend-key';
import type { TrendSketchInput } from '@/domain/ai-prompts/trend-sketch.prompts';

export { normalizeTrendKey };
export type TrendSketchRow = typeof trendSketches.$inferSelect;

export async function findTrendSketchByKey(fashionGender: string, trendName: string, database: AnyVestureDb): Promise<TrendSketchRow | null> {
  const rows = await database
    .select()
    .from(trendSketches)
    .where(and(eq(trendSketches.fashionGender, fashionGender), eq(trendSketches.trendNameKey, normalizeTrendKey(trendName))))
    .limit(1);
  return rows[0] ?? null;
}

export async function createPendingTrendSketch(id: string, fashionGender: string, trend: TrendSketchInput, database: AnyVestureDb): Promise<TrendSketchRow> {
  const now = new Date();
  const rows = await database
    .insert(trendSketches)
    .values({
      id,
      fashionGender,
      trendNameKey: normalizeTrendKey(trend.name),
      trendName: trend.name,
      formality: trend.formality,
      trendData: {
        summary: trend.summary,
        garmentCategories: trend.garmentCategories,
        silhouettes: trend.silhouettes,
        colours: trend.colours,
        materialsOrTextures: trend.materialsOrTextures,
        footwear: trend.footwear,
        accessories: trend.accessories,
      },
      status: 'pending',
      firstGeneratedAt: now,
      lastSeenAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  return rows[0]!;
}

/** Called each time a freshly generated profile still contains this trend name — keeps it alive across season boundaries. */
export async function touchTrendSketchLastSeen(id: string, database: AnyVestureDb): Promise<void> {
  await database.update(trendSketches).set({ lastSeenAt: new Date(), updatedAt: new Date() }).where(eq(trendSketches.id, id));
}

export async function updateTrendSketch(
  id: string,
  data: { status: string; imagePath?: string | null; imageMimeType?: string | null; errorCode?: string | null; errorMessage?: string | null },
  database: AnyVestureDb,
): Promise<void> {
  await database.update(trendSketches).set({ ...data, updatedAt: new Date() }).where(eq(trendSketches.id, id));
}

/** Rows stuck pending or failed for longer than the given cutoff. */
export async function findStuckTrendSketches(olderThan: Date, database: AnyVestureDb): Promise<TrendSketchRow[]> {
  return database
    .select()
    .from(trendSketches)
    .where(and(inArray(trendSketches.status, ['pending', 'failed']), lt(trendSketches.firstGeneratedAt, olderThan)));
}

/** Rows not seen in the current top-N for longer than the given cutoff. */
export async function deleteStaleTrendSketches(olderThan: Date, database: AnyVestureDb): Promise<number> {
  const rows = await database.delete(trendSketches).where(lt(trendSketches.lastSeenAt, olderThan)).returning({ id: trendSketches.id });
  return rows.length;
}

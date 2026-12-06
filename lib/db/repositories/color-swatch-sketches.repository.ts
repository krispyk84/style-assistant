// See closet-items.repository.ts's header comment for the pattern this
// (and every other domain repository) follows.
//
// Mirrors backend/src/modules/seasonal-colors/color-swatch-sketch.repository.ts.

import { eq, and, lt, inArray } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { colorSwatchSketches } from '../schema';
import type { ColorSwatchSketchInput } from '@/domain/ai-prompts/color-swatch-sketch.prompts';

export type ColorSwatchSketchRow = typeof colorSwatchSketches.$inferSelect;

export function normalizeColorKey(name: string): string {
  return name.trim().toLowerCase();
}

export async function findColorSwatchSketchByKey(fashionGender: string, colorName: string, database: AnyVestureDb): Promise<ColorSwatchSketchRow | null> {
  const rows = await database
    .select()
    .from(colorSwatchSketches)
    .where(and(eq(colorSwatchSketches.fashionGender, fashionGender), eq(colorSwatchSketches.colorNameKey, normalizeColorKey(colorName))))
    .limit(1);
  return rows[0] ?? null;
}

export async function createPendingColorSwatchSketch(id: string, fashionGender: string, color: ColorSwatchSketchInput, database: AnyVestureDb): Promise<ColorSwatchSketchRow> {
  const now = new Date();
  const rows = await database
    .insert(colorSwatchSketches)
    .values({
      id,
      fashionGender,
      colorNameKey: normalizeColorKey(color.name),
      colorName: color.name,
      colorData: { hex: color.hex, description: color.description },
      status: 'pending',
      firstGeneratedAt: now,
      lastSeenAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  return rows[0]!;
}

/** Called each time a freshly generated palette still contains this colour name — keeps it alive across season boundaries. */
export async function touchColorSwatchSketchLastSeen(id: string, database: AnyVestureDb): Promise<void> {
  await database.update(colorSwatchSketches).set({ lastSeenAt: new Date(), updatedAt: new Date() }).where(eq(colorSwatchSketches.id, id));
}

export async function updateColorSwatchSketch(
  id: string,
  data: { status: string; imagePath?: string | null; imageMimeType?: string | null; errorCode?: string | null; errorMessage?: string | null },
  database: AnyVestureDb,
): Promise<void> {
  await database.update(colorSwatchSketches).set({ ...data, updatedAt: new Date() }).where(eq(colorSwatchSketches.id, id));
}

export async function findStuckColorSwatchSketches(olderThan: Date, database: AnyVestureDb): Promise<ColorSwatchSketchRow[]> {
  return database
    .select()
    .from(colorSwatchSketches)
    .where(and(inArray(colorSwatchSketches.status, ['pending', 'failed']), lt(colorSwatchSketches.firstGeneratedAt, olderThan)));
}

export async function deleteStaleColorSwatchSketches(olderThan: Date, database: AnyVestureDb): Promise<number> {
  const rows = await database.delete(colorSwatchSketches).where(lt(colorSwatchSketches.lastSeenAt, olderThan)).returning({ id: colorSwatchSketches.id });
  return rows.length;
}

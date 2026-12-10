// See closet-items.repository.ts's header comment for the pattern this
// (and every other domain repository) follows.
//
// Mirrors backend/src/modules/seasonal-colors/color-feedback.repository.ts.
// No supabaseUserId scoping needed (single device = single account).

import { eq, and } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { colorFeedback } from '../schema';
import { normalizeColorKey } from './color-swatch-sketches.repository';

export type ColorFeedbackValue = 'up' | 'down';
export { normalizeColorKey };

export async function findAllColorFeedback(fashionGender: string, database: AnyVestureDb): Promise<{ colorNameKey: string; feedback: string }[]> {
  return database.select().from(colorFeedback).where(eq(colorFeedback.fashionGender, fashionGender));
}

export async function upsertColorFeedback(fashionGender: string, colorName: string, feedback: ColorFeedbackValue, database: AnyVestureDb): Promise<void> {
  const colorNameKey = normalizeColorKey(colorName);
  const existing = await database
    .select()
    .from(colorFeedback)
    .where(and(eq(colorFeedback.fashionGender, fashionGender), eq(colorFeedback.colorNameKey, colorNameKey)))
    .limit(1);

  if (existing[0]) {
    await database.update(colorFeedback).set({ feedback, updatedAt: new Date() }).where(eq(colorFeedback.id, existing[0].id));
    return;
  }

  const now = new Date();
  await database.insert(colorFeedback).values({ id: `${fashionGender}-${colorNameKey}`, fashionGender, colorNameKey, feedback, createdAt: now, updatedAt: now });
}

export async function clearColorFeedback(fashionGender: string, colorName: string, database: AnyVestureDb): Promise<void> {
  const colorNameKey = normalizeColorKey(colorName);
  await database.delete(colorFeedback).where(and(eq(colorFeedback.fashionGender, fashionGender), eq(colorFeedback.colorNameKey, colorNameKey)));
}

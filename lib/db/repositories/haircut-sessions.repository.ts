// See closet-items.repository.ts's header comment for the pattern this
// (and every other domain repository) follows.
//
// Mirrors backend/src/modules/haircut/haircut.repository.ts. No
// supabaseUserId scoping needed (single device = single account).

import { eq, and, isNotNull, isNull, desc, asc, inArray, like } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { haircutSessions, haircutOptions } from '../schema';

export type HaircutSessionRow = typeof haircutSessions.$inferSelect;
export type HaircutOptionRow = typeof haircutOptions.$inferSelect;
export type NewHaircutSessionRow = typeof haircutSessions.$inferInsert;
export type HaircutStyleInput = { key: string; label: string; summary: string };

export type HaircutSessionWithOptions = HaircutSessionRow & { options: HaircutOptionRow[] };

export async function createHaircutSession(input: Omit<NewHaircutSessionRow, 'createdAt' | 'updatedAt'>, database: AnyVestureDb): Promise<HaircutSessionRow> {
  const now = new Date();
  const rows = await database.insert(haircutSessions).values({ ...input, createdAt: now, updatedAt: now }).returning();
  return rows[0]!;
}

/** Returns only the rows just created for this call (scoped by styleKey), not every option in the session. */
export async function createHaircutOptions(sessionId: string, styles: HaircutStyleInput[], database: AnyVestureDb): Promise<HaircutOptionRow[]> {
  const now = new Date();
  await database.insert(haircutOptions).values(
    styles.map((style) => ({
      id: `${sessionId}-${style.key}-${now.getTime()}-${Math.random().toString(36).slice(2)}`,
      sessionId,
      styleKey: style.key,
      styleLabel: style.label,
      styleSummary: style.summary,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    })),
  );
  const keys = styles.map((style) => style.key);
  return database
    .select()
    .from(haircutOptions)
    .where(and(eq(haircutOptions.sessionId, sessionId), inArray(haircutOptions.styleKey, keys)))
    .orderBy(asc(haircutOptions.createdAt));
}

export async function getHaircutSession(id: string, database: AnyVestureDb): Promise<HaircutSessionWithOptions | null> {
  const rows = await database.select().from(haircutSessions).where(eq(haircutSessions.id, id)).limit(1);
  const session = rows[0];
  if (!session) return null;
  const options = await database.select().from(haircutOptions).where(eq(haircutOptions.sessionId, id)).orderBy(asc(haircutOptions.createdAt));
  return { ...session, options };
}

export async function updateHaircutOption(
  id: string,
  data: { status: string; imagePath?: string | null; imageMimeType?: string | null; errorCode?: string | null; errorMessage?: string | null },
  database: AnyVestureDb,
): Promise<void> {
  await database.update(haircutOptions).set({ ...data, updatedAt: new Date() }).where(eq(haircutOptions.id, id));
}

export async function saveHaircutSession(id: string, data: { chosenOptionId: string; guideData: object }, database: AnyVestureDb): Promise<void> {
  await database.update(haircutSessions).set({ chosenOptionId: data.chosenOptionId, guideData: data.guideData, savedAt: new Date(), updatedAt: new Date() }).where(eq(haircutSessions.id, id));
}

/** Only clears savedAt — chosenOptionId/guideData are harmless leftovers once unsaved. */
export async function unsaveHaircutSession(id: string, database: AnyVestureDb): Promise<void> {
  await database.update(haircutSessions).set({ savedAt: null, updatedAt: new Date() }).where(eq(haircutSessions.id, id));
}

export async function listSavedHaircutSessions(database: AnyVestureDb): Promise<HaircutSessionWithOptions[]> {
  const sessions = await database.select().from(haircutSessions).where(isNotNull(haircutSessions.savedAt)).orderBy(desc(haircutSessions.savedAt));
  const withOptions = await Promise.all(
    sessions.map(async (session) => ({
      ...session,
      options: await database.select().from(haircutOptions).where(eq(haircutOptions.sessionId, session.id)).orderBy(asc(haircutOptions.createdAt)),
    })),
  );
  return withOptions;
}

/** Unsaved sessions beyond the retention limit, oldest first — each carries up to ~20 option rows with real images, worth pruning aggressively. Saved sessions are never candidates. */
export async function findUnsavedHaircutSessionIdsBeyondLimit(keep: number, database: AnyVestureDb): Promise<string[]> {
  const rows = await database.select({ id: haircutSessions.id }).from(haircutSessions).where(isNull(haircutSessions.savedAt)).orderBy(desc(haircutSessions.createdAt));
  return rows.slice(keep).map((row) => row.id);
}

/** onDelete: cascade on haircutOptions.sessionId means this also removes every option row belonging to these sessions. */
export async function deleteHaircutSessionsByIds(ids: string[], database: AnyVestureDb): Promise<number> {
  if (ids.length === 0) return 0;
  const rows = await database.delete(haircutSessions).where(inArray(haircutSessions.id, ids)).returning({ id: haircutSessions.id });
  return rows.length;
}

/** Angle-shot options (styleKey contains "::") stuck pending/failed -- not currently used on-device (no stale-retry sweep, matching every other sketch domain in this phase), kept for parity/possible future use. */
export async function findStuckHaircutAngleOptions(database: AnyVestureDb): Promise<HaircutOptionRow[]> {
  return database.select().from(haircutOptions).where(and(inArray(haircutOptions.status, ['pending', 'failed']), like(haircutOptions.styleKey, '%::%')));
}

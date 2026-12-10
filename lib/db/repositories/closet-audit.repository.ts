// Wardrobe audit repository (Item 2 P1) — runs and results for the
// non-destructive audit. Follows the closet-items repository pattern:
// every function takes `database` as a required parameter and this file
// never imports expo-sqlite (even transitively), so tests run against a
// real better-sqlite3-backed DB via lib/db/__tests__/test-db.ts.
//
// The audit's write discipline lives here, next to the SQL:
// - applyAuditResult writes ONLY the five audit columns, and only the
//   non-null ones. It can never touch title/category — those columns are
//   not in the update set, by construction, not by convention.
// - A result row is the unit of review: 'pending' until approved (or
//   auto-applied), 'rejected' when Karim says no, 'applied' once its
//   values land on the item row.

import { eq, and, desc } from 'drizzle-orm';
import { closetAuditRuns, closetAuditResults, closetItems } from '../schema';
import type { AnyVestureDb } from './closet-items.repository';
import { updateClosetItem } from './closet-items.repository';
import type { ClosetAuditMode, ClosetAuditStatus, AuditSuggestion } from '@/domain/closet/closet-audit';

export type ClosetAuditRunRow = typeof closetAuditRuns.$inferSelect;
export type NewClosetAuditRunRow = typeof closetAuditRuns.$inferInsert;
export type ClosetAuditResultRow = typeof closetAuditResults.$inferSelect;
export type NewClosetAuditResultRow = typeof closetAuditResults.$inferInsert;

export async function createAuditRun(
  row: NewClosetAuditRunRow,
  database: AnyVestureDb,
): Promise<ClosetAuditRunRow> {
  const rows = await database.insert(closetAuditRuns).values(row).returning();
  const created = rows[0];
  if (!created) throw new Error('createAuditRun: insert returned no row');
  return created;
}

export async function finishAuditRun(
  id: string,
  patch: {
    status: 'completed' | 'failed';
    analyzedItems: number;
    appliedItems: number;
    pendingItems: number;
    skippedItems: number;
  },
  database: AnyVestureDb,
): Promise<ClosetAuditRunRow | null> {
  const rows = await database
    .update(closetAuditRuns)
    .set({ ...patch, finishedAt: new Date(), updatedAt: new Date() })
    .where(eq(closetAuditRuns.id, id))
    .returning();
  return rows[0] ?? null;
}

export async function getAuditRun(id: string, database: AnyVestureDb): Promise<ClosetAuditRunRow | null> {
  const rows = await database.select().from(closetAuditRuns).where(eq(closetAuditRuns.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function getLatestAuditRun(database: AnyVestureDb): Promise<ClosetAuditRunRow | null> {
  const rows = await database.select().from(closetAuditRuns).orderBy(desc(closetAuditRuns.startedAt)).limit(1);
  return rows[0] ?? null;
}

export async function insertAuditResult(
  row: NewClosetAuditResultRow,
  database: AnyVestureDb,
): Promise<ClosetAuditResultRow> {
  const rows = await database.insert(closetAuditResults).values(row).returning();
  const created = rows[0];
  if (!created) throw new Error('insertAuditResult: insert returned no row');
  return created;
}

export async function getAuditResultsForRun(runId: string, database: AnyVestureDb): Promise<ClosetAuditResultRow[]> {
  return database.select().from(closetAuditResults).where(eq(closetAuditResults.runId, runId));
}

/** The review queue: every result still awaiting a human decision, newest first. */
export async function getPendingAuditResults(database: AnyVestureDb): Promise<ClosetAuditResultRow[]> {
  return database
    .select()
    .from(closetAuditResults)
    .where(eq(closetAuditResults.status, 'pending'))
    .orderBy(desc(closetAuditResults.createdAt));
}

/** The latest audit result for one item across all runs — what resumability and the item sheet read. */
export async function getLatestAuditResultForItem(
  closetItemId: string,
  database: AnyVestureDb,
): Promise<ClosetAuditResultRow | null> {
  const rows = await database
    .select()
    .from(closetAuditResults)
    .where(eq(closetAuditResults.closetItemId, closetItemId))
    .orderBy(desc(closetAuditResults.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

export async function updateAuditResultStatus(
  id: string,
  status: ClosetAuditStatus,
  database: AnyVestureDb,
): Promise<ClosetAuditResultRow | null> {
  const rows = await database
    .update(closetAuditResults)
    .set({ status, reviewedAt: new Date(), updatedAt: new Date() })
    .where(eq(closetAuditResults.id, id))
    .returning();
  return rows[0] ?? null;
}

/**
 * Applies one result's suggestion to its closet item: writes ONLY the
 * five audit columns, and only the non-null ones — a null field means
 * "not suggested", never "clear the existing value". Title and category
 * are not in the update set at all. Marks the result 'applied' and
 * returns the updated item row, or null when the item is gone.
 */
export async function applyAuditResult(
  resultId: string,
  database: AnyVestureDb,
): Promise<{ result: ClosetAuditResultRow | null; item: Awaited<ReturnType<typeof updateClosetItem>> }> {
  const resultRows = await database
    .select()
    .from(closetAuditResults)
    .where(eq(closetAuditResults.id, resultId))
    .limit(1);
  const result = resultRows[0];
  if (!result) return { result: null, item: null };
  if (result.status === 'applied') {
    // Idempotent: already applied — do not write the item twice.
    const itemRows = await database
      .select()
      .from(closetItems)
      .where(eq(closetItems.id, result.closetItemId))
      .limit(1);
    return { result, item: itemRows[0] ?? null };
  }

  // Row columns are plain text; the values were validated against the
  // closed vocabularies by sanitizeAuditSuggestion before insert, so
  // re-narrowing them to the union types here is safe.
  const suggestion: AuditSuggestion = {
    length: result.length as AuditSuggestion['length'],
    structuredSubtype: result.structuredSubtype as AuditSuggestion['structuredSubtype'],
    layeringRole: result.layeringRole as AuditSuggestion['layeringRole'],
    closure: result.closure as AuditSuggestion['closure'],
    collar: result.collar as AuditSuggestion['collar'],
  };
  const patch: Record<string, string> = {};
  if (suggestion.length != null) patch.length = suggestion.length;
  if (suggestion.structuredSubtype != null) patch.structuredSubtype = suggestion.structuredSubtype;
  if (suggestion.layeringRole != null) patch.layeringRole = suggestion.layeringRole;
  if (suggestion.closure != null) patch.closure = suggestion.closure;
  if (suggestion.collar != null) patch.collar = suggestion.collar;

  const item = await updateClosetItem(result.closetItemId, patch, database);
  const updated = await updateAuditResultStatus(resultId, 'applied', database);
  return { result: updated, item };
}

/** Convenience for the runner: the mode a run was executed under. */
export type { ClosetAuditMode };

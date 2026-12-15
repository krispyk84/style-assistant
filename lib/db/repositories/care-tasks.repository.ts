// Care-task repository (Project Rotation, Package 1). Schema-and-
// repository seam only — task creation defaults, the completed-at
// idempotency guard's business logic, and wear-counter reset-on-complete
// are Package 3 (Care Service) work (ROTATION_DATA_MODEL.md §4/§7). This
// file is plain CRUD plus the completed-timestamp idempotency check
// itself (a DB-level guard, not a business decision), so Package 3 has a
// stable base to call into without needing schema changes.

import { eq, and, isNull, inArray } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { careTasks } from '../schema';
import { randomUuid } from '@/lib/uuid';

export type CareTaskRow = typeof careTasks.$inferSelect;
export type NewCareTaskRow = typeof careTasks.$inferInsert;

export async function getCareTaskById(id: string, database: AnyVestureDb): Promise<CareTaskRow | null> {
  const rows = await database.select().from(careTasks).where(eq(careTasks.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function getCareTasksByClosetItem(closetItemId: string, database: AnyVestureDb): Promise<CareTaskRow[]> {
  return database.select().from(careTasks).where(eq(careTasks.closetItemId, closetItemId));
}

export async function getCareTasksByBatch(batchId: string, database: AnyVestureDb): Promise<CareTaskRow[]> {
  return database.select().from(careTasks).where(eq(careTasks.professionalCareBatchId, batchId));
}

export async function getCareTasksByStatus(status: string, database: AnyVestureDb): Promise<CareTaskRow[]> {
  return database.select().from(careTasks).where(eq(careTasks.status, status));
}

/** `resetsWearCounter` must be passed by the caller, captured from the task-type default AT CREATION TIME — never derived from taskType here or at read time (ROTATION_DATA_MODEL.md §2's "steam care without resetting cleaning counters" requirement). */
export async function createCareTask(
  row: Omit<NewCareTaskRow, 'id' | 'createdAt' | 'updatedAt'>,
  database: AnyVestureDb,
): Promise<CareTaskRow> {
  const now = new Date();
  const rows = await database
    .insert(careTasks)
    .values({ ...row, id: randomUuid(), createdAt: now, updatedAt: now })
    .returning();
  const created = rows[0];
  if (!created) throw new Error('createCareTask: insert returned no row');
  return created;
}

/**
 * Idempotent by completed-timestamp guard (ROTATION_DATA_MODEL.md §4):
 * a no-op returning the row unchanged if `completedAt` is already set,
 * rather than double-applying whatever reset the caller would otherwise
 * trigger on a second call. Same reasoning applies to start/cancel.
 */
export async function completeCareTask(id: string, completedAt: Date, database: AnyVestureDb): Promise<CareTaskRow | null> {
  const existing = await getCareTaskById(id, database);
  if (!existing) return null;
  if (existing.completedAt) return existing;
  const rows = await database
    .update(careTasks)
    .set({ status: 'done', completedAt, updatedAt: new Date() })
    .where(and(eq(careTasks.id, id), isNull(careTasks.completedAt)))
    .returning();
  return rows[0] ?? existing;
}

export async function startCareTask(id: string, startedAt: Date, database: AnyVestureDb): Promise<CareTaskRow | null> {
  const existing = await getCareTaskById(id, database);
  if (!existing) return null;
  if (existing.startedAt) return existing;
  const rows = await database
    .update(careTasks)
    .set({ status: 'in-progress', startedAt, updatedAt: new Date() })
    .where(and(eq(careTasks.id, id), isNull(careTasks.startedAt)))
    .returning();
  return rows[0] ?? existing;
}

export async function cancelCareTask(id: string, cancelledAt: Date, database: AnyVestureDb): Promise<CareTaskRow | null> {
  const existing = await getCareTaskById(id, database);
  if (!existing) return null;
  if (existing.cancelledAt) return existing;
  const rows = await database
    .update(careTasks)
    .set({ status: 'cancelled', cancelledAt, updatedAt: new Date() })
    .where(and(eq(careTasks.id, id), isNull(careTasks.cancelledAt)))
    .returning();
  return rows[0] ?? existing;
}

export async function getCareTasksByIds(ids: string[], database: AnyVestureDb): Promise<CareTaskRow[]> {
  if (ids.length === 0) return [];
  return database.select().from(careTasks).where(inArray(careTasks.id, ids));
}

/**
 * Project Rotation Package 3 — "postpone": revert an in-progress task back
 * to queued (clearing startedAt) without cancelling it. A no-op on an
 * already-queued, already-done, or already-cancelled task (returns the row
 * unchanged) — postponement only ever applies to a task actually underway.
 */
export async function postponeCareTask(id: string, database: AnyVestureDb): Promise<CareTaskRow | null> {
  const existing = await getCareTaskById(id, database);
  if (!existing) return null;
  if (existing.status !== 'in-progress') return existing;
  const rows = await database
    .update(careTasks)
    .set({ status: 'queued', startedAt: null, updatedAt: new Date() })
    .where(and(eq(careTasks.id, id), eq(careTasks.status, 'in-progress')))
    .returning();
  return rows[0] ?? existing;
}

/**
 * Project Rotation Package 3 — reverses an auto-assumed completion
 * (`reconcileCareBatchesOnLaunch`'s optimistic "nothing confirmed it, but
 * assume it happened" pass) back to queued, so a subsequent correction
 * that the assumption was WRONG can restore an honest state rather than
 * leaving a stale `completedAt`. Never used for a genuinely, explicitly
 * confirmed completion — see care-service.ts's `correctAssumedReturn`,
 * the only caller.
 */
export async function reopenCareTask(id: string, database: AnyVestureDb): Promise<CareTaskRow | null> {
  const existing = await getCareTaskById(id, database);
  if (!existing) return null;
  if (existing.status !== 'done') return existing;
  const rows = await database
    .update(careTasks)
    .set({ status: 'queued', completedAt: null, updatedAt: new Date() })
    .where(and(eq(careTasks.id, id), eq(careTasks.status, 'done')))
    .returning();
  return rows[0] ?? existing;
}

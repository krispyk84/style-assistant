// Professional-care-batch repository (Project Rotation, Package 1).
// Schema-and-repository seam only — batch scheduling off the fortnightly
// preference, status rollup computation, and the offline/cold-launch
// reconciliation routine are Package 3 (Care Service) work
// (ROTATION_DATA_MODEL.md §3/§4/§7). This file intentionally does no
// more than plain CRUD, following closet-items.repository.ts's pattern.
//
// No professional_care_batch_items join table — a batch's membership is
// just "the care_tasks whose professionalCareBatchId equals this id"
// (care-tasks.repository.ts's `getCareTasksByBatch`).

import { eq, desc, inArray } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { professionalCareBatches } from '../schema';
import { randomUuid } from '@/lib/uuid';

export type ProfessionalCareBatchRow = typeof professionalCareBatches.$inferSelect;
export type NewProfessionalCareBatchRow = typeof professionalCareBatches.$inferInsert;

export async function getProfessionalCareBatches(database: AnyVestureDb): Promise<ProfessionalCareBatchRow[]> {
  return database.select().from(professionalCareBatches).orderBy(desc(professionalCareBatches.pickupDate));
}

export async function getProfessionalCareBatchById(id: string, database: AnyVestureDb): Promise<ProfessionalCareBatchRow | null> {
  const rows = await database.select().from(professionalCareBatches).where(eq(professionalCareBatches.id, id)).limit(1);
  return rows[0] ?? null;
}

/** Project Rotation Package 3 — the reconciliation/rollup routines' read path: every batch currently in one of the given statuses. */
export async function getProfessionalCareBatchesByStatuses(statuses: string[], database: AnyVestureDb): Promise<ProfessionalCareBatchRow[]> {
  if (statuses.length === 0) return [];
  return database.select().from(professionalCareBatches).where(inArray(professionalCareBatches.status, statuses));
}

export async function createProfessionalCareBatch(
  row: Omit<NewProfessionalCareBatchRow, 'id' | 'createdAt' | 'updatedAt'>,
  database: AnyVestureDb,
): Promise<ProfessionalCareBatchRow> {
  const now = new Date();
  const rows = await database
    .insert(professionalCareBatches)
    .values({ ...row, id: randomUuid(), createdAt: now, updatedAt: now })
    .returning();
  const created = rows[0];
  if (!created) throw new Error('createProfessionalCareBatch: insert returned no row');
  return created;
}

/** Status is a rollup the service layer recomputes from this batch's care_tasks — never hand-set by the UI (ROTATION_DATA_MODEL.md §2). This is the one write path for it. */
export async function updateProfessionalCareBatch(
  id: string,
  patch: Partial<Omit<NewProfessionalCareBatchRow, 'id' | 'createdAt'>>,
  database: AnyVestureDb,
): Promise<ProfessionalCareBatchRow | null> {
  const rows = await database
    .update(professionalCareBatches)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(professionalCareBatches.id, id))
    .returning();
  return rows[0] ?? null;
}

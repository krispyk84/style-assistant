// Care-batch membership-event repository (Project Rotation Package 5,
// Decision 1). Plain append-only CRUD, following closet-items.repository.ts's
// pattern — the audit trail itself is a dumb log; care-service.ts decides
// when to write to it and never reads it back to derive batch status
// (that stays care_tasks-derived, per ROTATION_DATA_MODEL.md §2).

import { eq, asc } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { careBatchMembershipEvents } from '../schema';
import { randomUuid } from '@/lib/uuid';

export type CareBatchMembershipEventRow = typeof careBatchMembershipEvents.$inferSelect;
export type NewCareBatchMembershipEventRow = typeof careBatchMembershipEvents.$inferInsert;

export async function recordCareBatchMembershipEvent(
  row: Omit<NewCareBatchMembershipEventRow, 'id'>,
  database: AnyVestureDb,
): Promise<CareBatchMembershipEventRow> {
  const rows = await database
    .insert(careBatchMembershipEvents)
    .values({ ...row, id: randomUuid() })
    .returning();
  const created = rows[0];
  if (!created) throw new Error('recordCareBatchMembershipEvent: insert returned no row');
  return created;
}

/** Chronological (occurred-at) order — a batch's full membership history, oldest first. */
export async function getCareBatchMembershipEvents(batchId: string, database: AnyVestureDb): Promise<CareBatchMembershipEventRow[]> {
  return database
    .select()
    .from(careBatchMembershipEvents)
    .where(eq(careBatchMembershipEvents.professionalCareBatchId, batchId))
    .orderBy(asc(careBatchMembershipEvents.occurredAt));
}

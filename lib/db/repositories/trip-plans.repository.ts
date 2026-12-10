// See closet-items.repository.ts's header comment for the pattern this
// (and every other domain repository) follows.
//
// tripPlans/tripAnchors are a fire-and-forget draft backup only -- nothing
// in the app reads them back (the real in-progress-trip flow runs entirely
// through lib/trip-draft-storage.ts). Kept minimal accordingly: create +
// replace-anchors, no read/list/delete, matching services/trip-plans'
// existing save-only contract.

import { eq } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { tripPlans, tripAnchors } from '../schema';

export type NewTripPlanRow = typeof tripPlans.$inferInsert;
export type NewTripAnchorRow = typeof tripAnchors.$inferInsert;

export async function createTripPlan(row: NewTripPlanRow, database: AnyVestureDb): Promise<string> {
  const rows = await database.insert(tripPlans).values(row).returning({ id: tripPlans.id });
  const created = rows[0];
  if (!created) throw new Error('createTripPlan: insert returned no row');
  return created.id;
}

/** Replaces every anchor for this plan — mirrors the backend's PATCH semantics (full replacement, not a merge). */
export async function replaceTripPlanAnchors(tripPlanId: string, anchorRows: NewTripAnchorRow[], anchorMode: string, database: AnyVestureDb): Promise<void> {
  await database.delete(tripAnchors).where(eq(tripAnchors.tripPlanId, tripPlanId));
  if (anchorRows.length > 0) {
    await database.insert(tripAnchors).values(anchorRows);
  }
  await database.update(tripPlans).set({ anchorMode, updatedAt: new Date() }).where(eq(tripPlans.id, tripPlanId));
}

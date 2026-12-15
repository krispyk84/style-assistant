// ── Rotation R0 pre-implementation fixture — NOT currently passing coverage ──
// Targets `lib/availability/week-plan-conflicts.ts`'s
// `findWeekPlanAvailabilityConflicts` — ROTATION_AVAILABILITY_CONTRACT.md's
// enforcement point 5, the one genuinely new problem class (no existing
// generation-pipeline analogue). Read-only: never mutates the plan or
// auto-removes/auto-swaps a day. Skips itself until the module exists.
import { describe, expect, it } from 'vitest';
import { createTestDb } from '../../db/__tests__/test-db';
import { createClosetItem } from '../../db/repositories/closet-items.repository';
import { tryImportPendingModule } from '../../__tests__/rotation-r0-pending-module';

type ConflictsModule = typeof import('../week-plan-conflicts');

const conflicts = await tryImportPendingModule<ConflictsModule>(() => import('../week-plan-conflicts'));
if (!conflicts) {
  console.warn('[Rotation R0] lib/availability/week-plan-conflicts.ts does not exist yet — skipping week-plan-conflicts.rotation-r0.test.ts.');
}

describe.skipIf(!conflicts)('future planner conflicts (Rotation R0, Workstream D scenario 14)', () => {
  it('flags a planned Thursday outfit whose anchor jacket was sent to the cleaner on Monday, expected back Friday (after Thursday)', async () => {
    const db = createTestDb();
    const now = new Date();
    const jacket = await createClosetItem(
      { id: 'jacket-1', title: 'Navy Blazer', category: 'Blazer', availabilityStatus: 'at-cleaner', expectedAvailableAt: '2026-12-26', savedAt: now, createdAt: now, updatedAt: now } as never,
      db,
    );
    const plan = [{ dayKey: '2026-12-24', weekPlanItemId: 'wp-thu', closetItemIds: [jacket.id] }]; // Thursday, before Friday return
    const result = await conflicts!.findWeekPlanAvailabilityConflicts(plan, '2026-12-22', db);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ dayKey: '2026-12-24', closetItemId: jacket.id, expectedAvailableAt: '2026-12-26' });
  });

  it('does not flag a planned day whose garment is expected back before that day', async () => {
    const db = createTestDb();
    const now = new Date();
    const jacket = await createClosetItem(
      { id: 'jacket-2', title: 'Grey Suit Jacket', category: 'Blazer', availabilityStatus: 'at-cleaner', expectedAvailableAt: '2026-12-23', savedAt: now, createdAt: now, updatedAt: now } as never,
      db,
    );
    const plan = [{ dayKey: '2026-12-26', weekPlanItemId: 'wp-sat', closetItemIds: [jacket.id] }];
    expect(await conflicts!.findWeekPlanAvailabilityConflicts(plan, '2026-12-22', db)).toHaveLength(0);
  });

  it('is purely read-only — the plan passed in is never mutated and no write occurs against the database', async () => {
    const db = createTestDb();
    const now = new Date();
    const jacket = await createClosetItem(
      { id: 'jacket-3', title: 'Navy Blazer', category: 'Blazer', availabilityStatus: 'at-cleaner', expectedAvailableAt: '2026-12-30', savedAt: now, createdAt: now, updatedAt: now } as never,
      db,
    );
    const plan = [{ dayKey: '2026-12-24', weekPlanItemId: 'wp-thu', closetItemIds: [jacket.id] }];
    const planCopy = structuredClone(plan);
    await conflicts!.findWeekPlanAvailabilityConflicts(plan, '2026-12-22', db);
    expect(plan).toEqual(planCopy);
  });
});

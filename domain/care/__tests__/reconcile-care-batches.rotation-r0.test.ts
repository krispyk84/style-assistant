// ── Rotation R0 pre-implementation fixture — NOT currently passing coverage ──
// Targets `domain/care/reconcile-care-batches.ts` (ROTATION_DATA_MODEL.md
// §4's cold-launch reconciliation routine). Skips itself until that module
// exists — see wear-service.rotation-r0.test.ts's header for the pattern.
import { describe, expect, it } from 'vitest';
import { createTestDb } from '../../../lib/db/__tests__/test-db';
import { createClosetItem } from '../../../lib/db/repositories/closet-items.repository';
import { tryImportPendingModule } from '../../../lib/__tests__/rotation-r0-pending-module';

type ReconcileModule = typeof import('../reconcile-care-batches');

const reconcile = await tryImportPendingModule<ReconcileModule>(() => import('../reconcile-care-batches'));
if (!reconcile) {
  console.warn('[Rotation R0] domain/care/reconcile-care-batches.ts does not exist yet — skipping reconcile-care-batches.rotation-r0.test.ts.');
}

describe.skipIf(!reconcile)('offline / cold-launch date reconciliation (Rotation R0, Workstream D scenario 12)', () => {
  it('a batch past its expected return date, never checked while the app was closed, is auto-assumed returned on next launch', async () => {
    const db = createTestDb();
    const now = new Date();
    const item = await createClosetItem({ id: 'item-1', title: 'Navy Blazer', category: 'Blazer', savedAt: now, createdAt: now, updatedAt: now } as never, db);
    // Simulates: pickup 2026-12-08 (expected return 2026-12-12), app not
    // opened again until 2026-12-20 -- a real 8-day offline gap.
    const batch = await reconcile!.seedBatchForTest({ pickupDate: '2026-12-08', expectedReturnDate: '2026-12-12', itemIds: [item.id] }, db);
    await reconcile!.reconcileCareBatchesOnLaunch('2026-12-20', db);
    const result = await reconcile!.getBatchStatus(batch.id, db);
    expect(result.status).toBe('returned');
    expect(result.returnNote).toMatch(/assumed/i);
  });

  it('running the reconciliation twice on the same cold-launch date is a no-op the second time (idempotent)', async () => {
    const db = createTestDb();
    const now = new Date();
    const item = await createClosetItem({ id: 'item-2', title: 'Grey Suit', category: 'Suit', savedAt: now, createdAt: now, updatedAt: now } as never, db);
    const batch = await reconcile!.seedBatchForTest({ pickupDate: '2026-12-08', expectedReturnDate: '2026-12-12', itemIds: [item.id] }, db);
    await reconcile!.reconcileCareBatchesOnLaunch('2026-12-20', db);
    const firstNote = (await reconcile!.getBatchStatus(batch.id, db)).returnNote;
    await reconcile!.reconcileCareBatchesOnLaunch('2026-12-20', db);
    const secondNote = (await reconcile!.getBatchStatus(batch.id, db)).returnNote;
    expect(secondNote).toBe(firstNote); // not re-stamped / duplicated on a second same-day run
  });

  it('a batch already returned before the cold-launch gap is left untouched', async () => {
    const db = createTestDb();
    const now = new Date();
    const item = await createClosetItem({ id: 'item-3', title: 'White Shirt', category: 'Shirt', savedAt: now, createdAt: now, updatedAt: now } as never, db);
    const batch = await reconcile!.seedBatchForTest({ pickupDate: '2026-12-08', expectedReturnDate: '2026-12-12', itemIds: [item.id], status: 'returned', actualReturnDate: '2026-12-11' }, db);
    await reconcile!.reconcileCareBatchesOnLaunch('2026-12-20', db);
    const result = await reconcile!.getBatchStatus(batch.id, db);
    expect(result.actualReturnDate).toBe('2026-12-11'); // unchanged, not overwritten by the reconciliation pass
  });
});

import { describe, expect, it, beforeEach } from 'vitest';
import { createTestDb } from '../../../lib/db/__tests__/test-db';
import { createClosetItem } from '../../../lib/db/repositories/closet-items.repository';
import { getBatchStatus, seedBatchForTest } from '../reconcile-care-batches';
import { ensureCareBatchesReconciliation, __resetCareBatchesReconciliationGuardForTests } from '../care-batches-reconcile';

// Project Rotation Package 5, Workstream G — tests the ACTUAL lifecycle
// wiring (the concurrency guard around reconcileCareBatchesOnLaunch),
// not just a second call to the already-tested underlying function in
// isolation (that coverage already exists in
// reconcile-care-batches.rotation-r0.test.ts). This file simulates the
// real failure mode the authorization named: two overlapping triggers
// (e.g. a cold-start effect and an app-resume AppState handler both
// firing within the same tick).

beforeEach(() => {
  __resetCareBatchesReconciliationGuardForTests();
});

describe('ensureCareBatchesReconciliation — concurrency guard', () => {
  it('two calls fired in the same tick return the SAME promise — a true de-dupe, not two independent runs', () => {
    const db = createTestDb();
    const p1 = ensureCareBatchesReconciliation(db, { now: new Date('2026-12-20T09:00:00') });
    const p2 = ensureCareBatchesReconciliation(db, { now: new Date('2026-12-20T09:00:00') });
    expect(p1).toBe(p2);
    return p1;
  });

  it('simulates a cold-launch trigger immediately followed by an app-resume trigger: the batch is reconciled exactly once, with no corrupted double-write', async () => {
    const db = createTestDb();
    const now = new Date();
    const item = await createClosetItem({ id: 'item-1', title: 'Navy Blazer', category: 'Blazer', savedAt: now, createdAt: now, updatedAt: now } as never, db);
    const batch = await seedBatchForTest({ pickupDate: '2026-12-08', expectedReturnDate: '2026-12-12', itemIds: [item.id] }, db);

    // Cold launch and app-resume firing within the same tick (the real
    // race this guard exists for).
    const coldLaunch = ensureCareBatchesReconciliation(db, { now: new Date('2026-12-20T09:00:00') });
    const appResume = ensureCareBatchesReconciliation(db, { now: new Date('2026-12-20T09:00:01') });
    await Promise.all([coldLaunch, appResume]);

    const result = await getBatchStatus(batch.id, db);
    expect(result.status).toBe('returned');
    expect(result.returnNote).toBe('Auto-assumed returned.'); // not stamped twice with a different note/timestamp
  });

  it('a second trigger AFTER the first has fully completed runs its own independent pass (the guard only blocks genuine overlap, never a later legitimate re-check)', async () => {
    const db = createTestDb();
    const now = new Date();
    const item = await createClosetItem({ id: 'item-1', title: 'Navy Blazer', category: 'Blazer', savedAt: now, createdAt: now, updatedAt: now } as never, db);
    const batch = await seedBatchForTest({ pickupDate: '2026-12-08', expectedReturnDate: '2026-12-12', itemIds: [item.id] }, db);

    await ensureCareBatchesReconciliation(db, { now: new Date('2026-12-20T09:00:00') });
    const afterFirst = await getBatchStatus(batch.id, db);
    expect(afterFirst.status).toBe('returned');

    // A later, fully-sequential second trigger (e.g. the next day's resume) must not error or re-stamp an already-settled batch.
    await ensureCareBatchesReconciliation(db, { now: new Date('2026-12-21T09:00:00') });
    const afterSecond = await getBatchStatus(batch.id, db);
    expect(afterSecond.status).toBe('returned');
    expect(afterSecond.returnNote).toBe('Auto-assumed returned.');
  });

  it('respects a false careServiceAutoAssumeReturn preference — no auto-assumption happens', async () => {
    const db = createTestDb();
    const now = new Date();
    const item = await createClosetItem({ id: 'item-1', title: 'Navy Blazer', category: 'Blazer', savedAt: now, createdAt: now, updatedAt: now } as never, db);
    const batch = await seedBatchForTest({ pickupDate: '2026-12-08', expectedReturnDate: '2026-12-12', itemIds: [item.id] }, db);

    await ensureCareBatchesReconciliation(db, { now: new Date('2026-12-20T09:00:00'), autoAssumeReturn: false });

    const result = await getBatchStatus(batch.id, db);
    expect(result.status).toBe('picked-up'); // untouched — nothing auto-assumed
  });

  it('never throws even when the underlying call fails', async () => {
    const brokenDb = { select: () => { throw new Error('db unavailable'); } } as never;
    await expect(ensureCareBatchesReconciliation(brokenDb, { now: new Date() })).resolves.toBeUndefined();
  });
});

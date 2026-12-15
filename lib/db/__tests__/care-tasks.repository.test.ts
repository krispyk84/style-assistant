import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from './test-db';
import {
  createCareTask,
  getCareTaskById,
  getCareTasksByClosetItem,
  getCareTasksByBatch,
  completeCareTask,
  startCareTask,
  cancelCareTask,
} from '../repositories/care-tasks.repository';
import { createProfessionalCareBatch } from '../repositories/professional-care-batches.repository';
import { createClosetItem } from '../repositories/closet-items.repository';
import { closetItems } from '../schema';
import { eq } from 'drizzle-orm';
import { randomUuid } from '@/lib/uuid';

// ── Why this file exists ─────────────────────────────────────────────────────
// Project Rotation Package 1 — schema-and-repository seam for Package 3
// (Care Service). Pins the one piece of business logic that genuinely
// lives at this layer: the completed/started/cancelled-timestamp
// idempotency guard (ROTATION_DATA_MODEL.md §4) — a second call is a
// no-op, never a double-apply, regardless of what Package 3 later
// layers on top (e.g. a wear-counter reset).

async function seedItem(db: TestDb) {
  const now = new Date();
  return createClosetItem({ id: `item-${randomUuid()}`, title: 'Navy Suit', category: 'Suit', savedAt: now, createdAt: now, updatedAt: now }, db);
}

describe('care tasks (migration 0008)', () => {
  it('creates a task with resetsWearCounter captured at creation time', async () => {
    const db: TestDb = createTestDb();
    const item = await seedItem(db);
    const task = await createCareTask(
      { closetItemId: item.id, taskType: 'home-steam', status: 'queued', resetsWearCounter: false, professionalCareBatchId: null, queuedAt: new Date(), startedAt: null, completedAt: null, cancelledAt: null },
      db,
    );
    expect(task.resetsWearCounter).toBe(false);
    expect(await getCareTasksByClosetItem(item.id, db)).toHaveLength(1);
  });

  it('completeCareTask is idempotent — a second call does not change completedAt', async () => {
    const db: TestDb = createTestDb();
    const item = await seedItem(db);
    const task = await createCareTask(
      { closetItemId: item.id, taskType: 'home-laundry', status: 'queued', resetsWearCounter: true, professionalCareBatchId: null, queuedAt: new Date(), startedAt: null, completedAt: null, cancelledAt: null },
      db,
    );
    const firstCompletedAt = new Date('2026-12-10T10:00:00Z');
    const completedOnce = await completeCareTask(task.id, firstCompletedAt, db);
    expect(completedOnce?.status).toBe('done');

    const secondCompletedAt = new Date('2026-12-11T10:00:00Z');
    const completedTwice = await completeCareTask(task.id, secondCompletedAt, db);
    expect(completedTwice?.completedAt?.getTime()).toBe(firstCompletedAt.getTime()); // unchanged — no double-apply
  });

  it('startCareTask / cancelCareTask are each idempotent by their own timestamp guard', async () => {
    const db: TestDb = createTestDb();
    const item = await seedItem(db);
    const task = await createCareTask(
      { closetItemId: item.id, taskType: 'professional-dry-clean', status: 'queued', resetsWearCounter: true, professionalCareBatchId: null, queuedAt: new Date(), startedAt: null, completedAt: null, cancelledAt: null },
      db,
    );
    const startedAt = new Date('2026-12-10T09:00:00Z');
    await startCareTask(task.id, startedAt, db);
    const startedAgain = await startCareTask(task.id, new Date('2026-12-10T09:30:00Z'), db);
    expect(startedAgain?.startedAt?.getTime()).toBe(startedAt.getTime());

    const cancelledAt = new Date('2026-12-10T11:00:00Z');
    await cancelCareTask(task.id, cancelledAt, db);
    const cancelledAgain = await cancelCareTask(task.id, new Date('2026-12-10T12:00:00Z'), db);
    expect(cancelledAgain?.cancelledAt?.getTime()).toBe(cancelledAt.getTime());
  });

  it('a care task cascades away when its garment is hard-deleted (cascade, unlike wear_event_items)', async () => {
    const db: TestDb = createTestDb();
    const item = await seedItem(db);
    const task = await createCareTask(
      { closetItemId: item.id, taskType: 'home-laundry', status: 'queued', resetsWearCounter: true, professionalCareBatchId: null, queuedAt: new Date(), startedAt: null, completedAt: null, cancelledAt: null },
      db,
    );
    await db.delete(closetItems).where(eq(closetItems.id, item.id));
    expect(await getCareTaskById(task.id, db)).toBeNull();
  });

  it('professional care batch rollup membership is queryable via professionalCareBatchId', async () => {
    const db: TestDb = createTestDb();
    const item = await seedItem(db);
    const batch = await createProfessionalCareBatch(
      { pickupDate: '2026-12-08', expectedReturnDate: '2026-12-12', status: 'picked-up', actualReturnDate: null, returnNote: null },
      db,
    );
    await createCareTask(
      { closetItemId: item.id, taskType: 'professional-dry-clean', status: 'in-progress', resetsWearCounter: true, professionalCareBatchId: batch.id, queuedAt: new Date(), startedAt: new Date(), completedAt: null, cancelledAt: null },
      db,
    );
    expect(await getCareTasksByBatch(batch.id, db)).toHaveLength(1);
  });
});

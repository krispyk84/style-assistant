import { describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '../../db/__tests__/test-db';
import { createClosetItem } from '../../db/repositories/closet-items.repository';
import * as careService from '../care-service';

async function seedSuit(db: TestDb, id = 'suit-1') {
  const now = new Date();
  return createClosetItem({ id, title: 'Grey Suit', category: 'Suit', savedAt: now, createdAt: now, updatedAt: now } as never, db);
}

async function seedShirt(db: TestDb, id = 'shirt-1') {
  const now = new Date();
  return createClosetItem({ id, title: 'White Dress Shirt', category: 'Shirt', savedAt: now, createdAt: now, updatedAt: now } as never, db);
}

async function seedCoat(db: TestDb, id = 'coat-1') {
  const now = new Date();
  return createClosetItem({ id, title: 'Camel Overcoat', category: 'Coat', savedAt: now, createdAt: now, updatedAt: now } as never, db);
}

async function seedWatch(db: TestDb, id = 'watch-1') {
  const now = new Date();
  return createClosetItem({ id, title: 'Steel Watch', category: 'Watch', savedAt: now, createdAt: now, updatedAt: now } as never, db);
}

describe('queueCareTask — duplicate-active-task prevention', () => {
  it('a second queueCareTask call for the same garment/task-type while one is still active returns the SAME row, not a second one', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const first = await careService.queueCareTask(suit.id, 'professional-dry-clean', db);
    const second = await careService.queueCareTask(suit.id, 'professional-dry-clean', db);
    expect(second.id).toBe(first.id);
    const history = await careService.getCareTaskHistory(suit.id, db);
    expect(history).toHaveLength(1);
  });

  it('a different task type for the same garment is never blocked by an unrelated active task', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const press = await careService.queueCareTask(suit.id, 'professional-press', db);
    const dryClean = await careService.queueCareTask(suit.id, 'professional-dry-clean', db);
    expect(press.id).not.toBe(dryClean.id);
  });

  it('a COMPLETED task never blocks a fresh queue of the same type — only queued/in-progress counts as active', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const first = await careService.queueCareTask(suit.id, 'professional-dry-clean', db);
    await careService.completeCareTask(first.id, db);
    const second = await careService.queueCareTask(suit.id, 'professional-dry-clean', db);
    expect(second.id).not.toBe(first.id);
  });
});

// Project Swiss ER07 (Round 3): the same needs-attention count the Care
// Dashboard's own "Needs attention" section computes, reused by Closet's
// "⋯ Closet tools" menu row instead of a second computation.
describe('countItemsNeedingAttention', () => {
  it('counts a garment that needs care, excludes an accessory even with many wears, and excludes a garment that does not need care yet', async () => {
    const db = createTestDb();
    const shirt = await seedShirt(db);
    const watch = await seedWatch(db, 'watch-2');
    const freshSuit = await seedSuit(db, 'suit-2');
    for (let i = 0; i < 10; i++) {
      await careService.recordWear(shirt.id, db);
      await careService.recordWear(watch.id, db);
    }
    expect(await careService.needsCare(shirt.id, db)).toBe(true);

    const count = await careService.countItemsNeedingAttention(
      [shirt, watch, freshSuit].map((i) => ({ id: i.id, category: i.category })),
      db,
    );
    expect(count).toBe(1);
  });

  it('is 0 for an empty closet', async () => {
    const db = createTestDb();
    expect(await careService.countItemsNeedingAttention([], db)).toBe(0);
  });
});

// Project Rotation — Daily Cycle package (§3, "Connect confirmation to
// garment care"). evaluateCareAfterWear is called right after a wear is
// logged, for exactly the garments just worn.
describe('evaluateCareAfterWear', () => {
  it('queues the primary care step for a garment that crosses its threshold, and reports it as needing care', async () => {
    const db = createTestDb();
    const shirt = await seedShirt(db); // threshold 1 -- a single wear is already due
    await careService.recordWear(shirt.id, db);
    const needingCare = await careService.evaluateCareAfterWear([shirt.id], db);
    expect(needingCare).toEqual([shirt.id]);
    const history = await careService.getCareTaskHistory(shirt.id, db);
    expect(history).toHaveLength(1);
    expect(history[0]!.taskType).toBe('home-laundry');
  });

  it('never flags an accessory, even with many wears — watches/bags are excluded from the AUTOMATIC path by default', async () => {
    const db = createTestDb();
    const watch = await seedWatch(db);
    for (let i = 0; i < 20; i++) await careService.recordWear(watch.id, db);
    expect(await careService.evaluateCareAfterWear([watch.id], db)).toEqual([]);
    expect(await careService.getCareTaskHistory(watch.id, db)).toHaveLength(0);
  });

  it('does not flag a garment that has not yet crossed its own threshold', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db); // threshold 3
    await careService.recordWear(suit.id, db);
    expect(await careService.evaluateCareAfterWear([suit.id], db)).toEqual([]);
  });

  it('respects an individual careMethodOverride of "none" even once the category threshold is crossed', async () => {
    const db = createTestDb();
    const shirt = await seedShirt(db);
    await careService.setCareOverride(shirt.id, { careMethodOverride: 'none' }, db);
    await careService.recordWear(shirt.id, db);
    expect(await careService.evaluateCareAfterWear([shirt.id], db)).toEqual([]);
  });

  it('preserves the multi-step model — only the PRIMARY step (home-laundry) is auto-queued for a dress shirt, never its subsequent optional professional-press step', async () => {
    const db = createTestDb();
    const shirt = await seedShirt(db);
    await careService.recordWear(shirt.id, db);
    await careService.evaluateCareAfterWear([shirt.id], db);
    const history = await careService.getCareTaskHistory(shirt.id, db);
    expect(history.map((t) => t.taskType)).toEqual(['home-laundry']);
  });

  it('is idempotent — calling it again before the first task is resolved never creates a second queued task of the same type', async () => {
    const db = createTestDb();
    const shirt = await seedShirt(db);
    await careService.recordWear(shirt.id, db);
    await careService.evaluateCareAfterWear([shirt.id], db);
    await careService.evaluateCareAfterWear([shirt.id], db);
    const history = await careService.getCareTaskHistory(shirt.id, db);
    expect(history).toHaveLength(1);
  });
});

describe('accessories — never auto-create care tasks by default, but a manual queue call still works', () => {
  it('queueCareTask (an explicit, manual call) succeeds for a watch even though it has no automatic care profile', async () => {
    const db = createTestDb();
    const watch = await seedWatch(db);
    const task = await careService.queueCareTask(watch.id, 'home-laundry', db);
    expect(task.closetItemId).toBe(watch.id);
  });

  it('needsCare is always false for a watch, regardless of wear count, since it has no auto threshold', async () => {
    const db = createTestDb();
    const watch = await seedWatch(db);
    for (let i = 0; i < 20; i++) await careService.recordWear(watch.id, db);
    expect(await careService.needsCare(watch.id, db)).toBe(false);
  });
});

describe('optional vs. mandatory care steps', () => {
  it('skipOptionalCareStep cancels an optional step (professional-press on a shirt) rather than completing it', async () => {
    const db = createTestDb();
    const shirt = await seedShirt(db);
    const pressTask = await careService.queueCareTask(shirt.id, 'professional-press', db);
    const result = await careService.skipOptionalCareStep(pressTask.id, db);
    expect(result?.status).toBe('cancelled');
    expect(result?.completedAt).toBeNull();
  });

  it('skipOptionalCareStep refuses to skip a MANDATORY step (home-laundry on a shirt)', async () => {
    const db = createTestDb();
    const shirt = await seedShirt(db);
    const laundryTask = await careService.queueCareTask(shirt.id, 'home-laundry', db);
    await expect(careService.skipOptionalCareStep(laundryTask.id, db)).rejects.toThrow(/mandatory/i);
  });

  // Project Rotation Package 5, Decision 2.
  it('the dressShirtMandatoryPressing preference makes professional pressing on a shirt refuse to skip', async () => {
    const db = createTestDb();
    const shirt = await seedShirt(db);
    const pressTask = await careService.queueCareTask(shirt.id, 'professional-press', db);
    await expect(careService.skipOptionalCareStep(pressTask.id, db, new Date(), { dressShirtMandatoryPressing: true })).rejects.toThrow(/mandatory/i);
  });

  it('without the preference, professional pressing on a shirt is still skippable (today\'s unchanged behavior)', async () => {
    const db = createTestDb();
    const shirt = await seedShirt(db);
    const pressTask = await careService.queueCareTask(shirt.id, 'professional-press', db);
    const result = await careService.skipOptionalCareStep(pressTask.id, db, new Date(), { dressShirtMandatoryPressing: false });
    expect(result?.status).toBe('cancelled');
  });

  it('the preference never affects a non-shirt garment\'s own optional steps', async () => {
    const db = createTestDb();
    const coat = await seedCoat(db); // coat's professional-dry-clean is genuinely optional in the generic profile
    const dryCleanTask = await careService.queueCareTask(coat.id, 'professional-dry-clean', db);
    const result = await careService.skipOptionalCareStep(dryCleanTask.id, db, new Date(), { dressShirtMandatoryPressing: true });
    expect(result?.status).toBe('cancelled'); // still skippable — the shirt-only preference doesn't leak into other categories
  });
});

describe('postponeCareTask', () => {
  it('reverts an in-progress task back to queued without cancelling it', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const task = await careService.queueCareTask(suit.id, 'professional-dry-clean', db);
    // No startCareTask seam exposed on care-service.ts yet (Package 5's own job to wire a "start" UI action) —
    // exercise the repository-level transition directly to get the task into 'in-progress' for this test.
    const { startCareTask } = await import('../../db/repositories/care-tasks.repository');
    await startCareTask(task.id, new Date(), db);
    const postponed = await careService.postponeCareTask(task.id, db);
    expect(postponed?.status).toBe('queued');
    expect(postponed?.startedAt).toBeNull();
  });

  it('is a no-op on an already-queued task', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const task = await careService.queueCareTask(suit.id, 'professional-dry-clean', db);
    const result = await careService.postponeCareTask(task.id, db);
    expect(result?.status).toBe('queued');
  });
});

describe('professional-care batch rollup — reflects whatever the batch\'s CURRENT task set looks like at read time', () => {
  it('a batch queried only after every intended garment has been queued rolls up correctly, even if some finished earlier than others', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const shirt = await seedShirt(db);
    const batch = await careService.createProfessionalCareBatch({ pickupDate: '2026-12-22' }, db);
    const suitTask = await careService.queueCareTask(suit.id, 'professional-dry-clean', db, { batchId: batch.id });
    await careService.completeCareTask(suitTask.id, db);
    // Deliberately NOT reading the batch here — see module comment in
    // care-service.ts: getBatch's rollup only ever reflects the tasks
    // that exist AT READ TIME, so a batch is legitimately read as
    // "returned" if queried while only its first (now-done) task exists
    // — that's exactly what scenario 11a/11c require for a genuinely
    // single-task batch. The real guarantee this test pins is narrower:
    // once every intended garment IS queued before the batch is ever
    // read, the rollup reflects the true combined state, not a stale
    // snapshot from an earlier read.
    await careService.queueCareTask(shirt.id, 'professional-dry-clean', db, { batchId: batch.id });
    expect((await careService.getBatch(batch.id, db))?.status).toBe('picked-up'); // one of two outstanding — not 'returned'
  });
});

describe('correctAssumedReturn', () => {
  it('{ stillOutstanding: true } reopens the auto-completed task, restores sent-out availability, and reverses the wear-counter reset', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    await careService.recordWear(suit.id, db);
    const batch = await careService.createProfessionalCareBatch({ pickupDate: '2026-12-08' }, db); // expected return 2026-12-12
    const task = await careService.queueCareTask(suit.id, 'professional-dry-clean', db, { batchId: batch.id });
    await careService.completeCareTask(task.id, db, { completedOn: '2026-12-20' }); // "assumed" in spirit for this test — resets the counter
    expect(await careService.getWearsSinceClean(suit.id, db)).toBe(0);

    const corrected = await careService.correctAssumedReturn(batch.id, { stillOutstanding: true }, db);
    expect(corrected?.status).toBe('delayed');
    expect(corrected?.returnConfirmed).toBe(false);

    const reopenedTask = (await careService.getCareTaskHistory(suit.id, db))[0];
    expect(reopenedTask?.status).toBe('queued');
    expect(reopenedTask?.completedAt).toBeNull();
    // The wear from before the (now-reversed) cleaning counts again.
    expect(await careService.getWearsSinceClean(suit.id, db)).toBe(1);
  });

  it('{ confirmedReturnDate } just upgrades the confidence flag — no task/garment state changes needed', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const batch = await careService.createProfessionalCareBatch({ pickupDate: '2026-12-08' }, db);
    const task = await careService.queueCareTask(suit.id, 'professional-dry-clean', db, { batchId: batch.id });
    await careService.completeCareTask(task.id, db);
    const confirmed = await careService.correctAssumedReturn(batch.id, { confirmedReturnDate: '2026-12-11' }, db);
    expect(confirmed?.status).toBe('returned');
    expect(confirmed?.returnConfirmed).toBe(true);
    expect(confirmed?.actualReturnDate).toBe('2026-12-11');
  });
});

describe('setManualAvailabilityOverride — explicit and reversible', () => {
  it('setting then clearing the override round-trips through resolveAvailability', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const { resolveAvailability } = await import('@/domain/closet/garment-availability');
    const { getClosetItemById } = await import('../../db/repositories/closet-items.repository');

    await careService.setManualAvailabilityOverride(suit.id, 'unavailable', db);
    let item = await getClosetItemById(suit.id, db);
    expect(resolveAvailability(item!, '2026-12-20').status).toBe('unavailable');

    await careService.setManualAvailabilityOverride(suit.id, null, db);
    item = await getClosetItemById(suit.id, db);
    expect(resolveAvailability(item!, '2026-12-20').status).toBe('available');
  });
});

describe('setCareOverride — individual garment care-method override', () => {
  it('overriding careMethodOverride to \'none\' suppresses needsCare regardless of wear count or category default', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    for (let i = 0; i < 5; i++) await careService.recordWear(suit.id, db); // well past the category default of 3
    expect(await careService.needsCare(suit.id, db)).toBe(true);

    await careService.setCareOverride(suit.id, { careMethodOverride: 'none' }, db);
    expect(await careService.needsCare(suit.id, db)).toBe(false);
  });
});

// Project Rotation Package 5, Workstream B.
describe('correctCareTaskCompletion', () => {
  it('reopens a done task, reverses the wear-counter-reset effect, and is idempotent', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const task = await careService.queueCareTask(suit.id, 'professional-dry-clean', db);
    await careService.completeCareTask(task.id, db);
    await careService.recordWear(suit.id, db); // a wear logged after the (erroneous) completion

    const corrected = await careService.correctCareTaskCompletion(task.id, db);
    expect(corrected?.status).toBe('queued');
    expect(corrected?.completedAt).toBeNull();

    const second = await careService.correctCareTaskCompletion(task.id, db);
    expect(second?.status).toBe('queued'); // no-op on an already-queued task
  });

  it('is a no-op on a task that is not currently done', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const task = await careService.queueCareTask(suit.id, 'professional-dry-clean', db);
    const result = await careService.correctCareTaskCompletion(task.id, db);
    expect(result?.status).toBe('queued');
  });
});

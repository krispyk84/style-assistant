import { describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '../../db/__tests__/test-db';
import { createClosetItem, getClosetItemById } from '../../db/repositories/closet-items.repository';
import * as careService from '../care-service';

// Project Rotation Package 5, Decision 1 — regression coverage for the
// draft/preparation → confirm-handoff batch lifecycle. This is what
// resolves the disclosed Package 3/4 ambiguity: `getBatch`'s read-time
// rollup previously couldn't distinguish "genuinely the only garment in
// this batch" from "more garments are coming," because nothing tracked
// intended membership before handoff. See care-service.ts's
// `createDraftBatch` comment for the full narrative.

async function seedSuit(db: TestDb, id = 'suit-1') {
  const now = new Date();
  return createClosetItem({ id, title: 'Grey Suit', category: 'Suit', savedAt: now, createdAt: now, updatedAt: now } as never, db);
}

async function seedShirt(db: TestDb, id = 'shirt-1') {
  const now = new Date();
  return createClosetItem({ id, title: 'White Dress Shirt', category: 'Shirt', savedAt: now, createdAt: now, updatedAt: now } as never, db);
}

describe('createDraftBatch / addGarmentToDraftBatch / removeGarmentFromDraftBatch', () => {
  it('adding a garment to a draft batch never changes its availability', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const batch = await careService.createDraftBatch({ pickupDate: '2026-12-21' }, db);
    expect(batch.status).toBe('draft');

    await careService.addGarmentToDraftBatch(batch.id, suit.id, 'professional-dry-clean', db);

    const reread = await getClosetItemById(suit.id, db);
    expect(reread?.availabilityStatus).toBeNull();
  });

  it('removing a garment from a draft batch cancels its task and leaves availability untouched', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const batch = await careService.createDraftBatch({ pickupDate: '2026-12-21' }, db);
    const task = await careService.addGarmentToDraftBatch(batch.id, suit.id, 'professional-dry-clean', db);

    await careService.removeGarmentFromDraftBatch(batch.id, task.id, db);

    const reread = await getClosetItemById(suit.id, db);
    expect(reread?.availabilityStatus).toBeNull();
    const history = await careService.getBatchMembershipHistory(batch.id, db);
    expect(history.map((e) => e.action)).toEqual(['added', 'removed']);
    expect(history.every((e) => e.isCorrection === false)).toBe(true);
  });

  it('a draft batch can never be marked returned/completed, even if every current task happens to be done', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const batch = await careService.createDraftBatch({ pickupDate: '2026-12-21' }, db);
    const task = await careService.addGarmentToDraftBatch(batch.id, suit.id, 'professional-dry-clean', db);
    await careService.completeCareTask(task.id, db);

    const read = await careService.getBatch(batch.id, db);
    expect(read?.status).toBe('draft'); // getBatch's rollup must never touch a draft batch

    await careService.reconcilePastDueBatches('2026-12-30', db);
    const stillDraft = await careService.getBatch(batch.id, db);
    expect(stillDraft?.status).toBe('draft');
  });

  it('adding a garment to a non-draft batch is rejected — use correctBatchMembership instead', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const batch = await careService.createProfessionalCareBatch({ pickupDate: '2026-12-21' }, db); // immediate-handoff, legacy entry point
    await expect(careService.addGarmentToDraftBatch(batch.id, suit.id, 'professional-dry-clean', db)).rejects.toThrow(/not in draft status/);
  });
});

describe('confirmBatchHandoff', () => {
  it('finalizes membership, marks every included garment unavailable, and establishes the real expected return in one pass', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const shirt = await seedShirt(db);
    const batch = await careService.createDraftBatch({ pickupDate: '2026-12-21' }, db); // Monday
    await careService.addGarmentToDraftBatch(batch.id, suit.id, 'professional-dry-clean', db);
    await careService.addGarmentToDraftBatch(batch.id, shirt.id, 'professional-press', db);

    const confirmed = await careService.confirmBatchHandoff(batch.id, db);
    expect(confirmed.status).toBe('picked-up');
    expect(confirmed.handedOffAt).toBeInstanceOf(Date);
    expect(confirmed.expectedReturnDate).toBe('2026-12-25'); // Monday + 4 = Friday

    const suitAfter = await getClosetItemById(suit.id, db);
    const shirtAfter = await getClosetItemById(shirt.id, db);
    expect(suitAfter?.availabilityStatus).toBe('at-cleaner');
    expect(shirtAfter?.availabilityStatus).toBe('at-cleaner');
    expect(suitAfter?.expectedAvailableAt).toBe('2026-12-25');
  });

  it('refuses to confirm an empty draft batch', async () => {
    const db = createTestDb();
    const batch = await careService.createDraftBatch({ pickupDate: '2026-12-21' }, db);
    await expect(careService.confirmBatchHandoff(batch.id, db)).rejects.toThrow(/no garments to hand off/);
  });

  it('refuses to confirm a batch that is already handed off', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const batch = await careService.createDraftBatch({ pickupDate: '2026-12-21' }, db);
    await careService.addGarmentToDraftBatch(batch.id, suit.id, 'professional-dry-clean', db);
    await careService.confirmBatchHandoff(batch.id, db);
    await expect(careService.confirmBatchHandoff(batch.id, db)).rejects.toThrow(/not in draft status/);
  });

  it('the originally-caught two-garment staggered-queueing scenario now resolves correctly under the draft/confirm lifecycle', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const shirt = await seedShirt(db);
    const batch = await careService.createDraftBatch({ pickupDate: '2026-12-21' }, db);
    await careService.addGarmentToDraftBatch(batch.id, suit.id, 'professional-dry-clean', db);
    const confirmed = await careService.confirmBatchHandoff(batch.id, db);
    // The second garment is added AFTER handoff — this is now a membership
    // correction, not a draft addition, and must not be silently dropped.
    await careService.correctBatchMembership(confirmed.id, { action: 'add', closetItemId: shirt.id, taskType: 'professional-press' }, db);

    const suitTasks = await careService.getCareTaskHistory(suit.id, db);
    await careService.completeCareTask(suitTasks[0]!.id, db); // only the suit's task is done so far

    const read = await careService.getBatch(confirmed.id, db);
    expect(read?.status).toBe('picked-up'); // must NOT prematurely roll up to 'returned' — the shirt's task is still outstanding
  });
});

describe('correctBatchMembership — post-handoff, explicit and auditable', () => {
  it('rejects a correction on a batch still in draft', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const batch = await careService.createDraftBatch({ pickupDate: '2026-12-21' }, db);
    await expect(
      careService.correctBatchMembership(batch.id, { action: 'add', closetItemId: suit.id, taskType: 'professional-dry-clean' }, db),
    ).rejects.toThrow(/still in draft/);
  });

  it('an "add" correction marks the garment sent-out immediately and is logged as a correction', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const shirt = await seedShirt(db);
    const batch = await careService.createDraftBatch({ pickupDate: '2026-12-21' }, db);
    await careService.addGarmentToDraftBatch(batch.id, suit.id, 'professional-dry-clean', db);
    const confirmed = await careService.confirmBatchHandoff(batch.id, db);

    await careService.correctBatchMembership(confirmed.id, { action: 'add', closetItemId: shirt.id, taskType: 'professional-press', note: 'Forgot this one at drop-off' }, db);

    const shirtAfter = await getClosetItemById(shirt.id, db);
    expect(shirtAfter?.availabilityStatus).toBe('at-cleaner');
    const history = await careService.getBatchMembershipHistory(confirmed.id, db);
    const correction = history.find((e) => e.isCorrection);
    expect(correction?.action).toBe('added');
    expect(correction?.note).toBe('Forgot this one at drop-off');
  });

  it('a "remove" correction restores the garment\'s availability and is auditable', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);
    const shirt = await seedShirt(db);
    const batch = await careService.createDraftBatch({ pickupDate: '2026-12-21' }, db);
    await careService.addGarmentToDraftBatch(batch.id, suit.id, 'professional-dry-clean', db);
    await careService.addGarmentToDraftBatch(batch.id, shirt.id, 'professional-press', db);
    const confirmed = await careService.confirmBatchHandoff(batch.id, db);
    const shirtTask = (await careService.getCareTaskHistory(shirt.id, db))[0]!;

    await careService.correctBatchMembership(confirmed.id, { action: 'remove', taskId: shirtTask.id, note: 'Shirt was actually not sent' }, db);

    const shirtAfter = await getClosetItemById(shirt.id, db);
    expect(shirtAfter?.availabilityStatus).toBeNull();
    const history = await careService.getBatchMembershipHistory(confirmed.id, db);
    const correction = history.find((e) => e.isCorrection && e.action === 'removed');
    expect(correction?.note).toBe('Shirt was actually not sent');
  });
});

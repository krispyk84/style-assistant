// The single trickiest correctness property named explicitly in the
// Package 3 authorization: "a correction to an old wear event must not
// create a misleading new laundry requirement if qualifying care was
// subsequently completed." Exercised end to end against the REAL
// wear-service + care-service, with explicit, controlled dates
// throughout — never real wall-clock time.
import { describe, expect, it } from 'vitest';
import { createTestDb } from '../../db/__tests__/test-db';
import { createClosetItem } from '../../db/repositories/closet-items.repository';
import { logWearEvent, correctWearEvent } from '../../wear-tracking/wear-service';
import * as careService from '../care-service';

async function seedSuit(db: ReturnType<typeof createTestDb>) {
  const now = new Date();
  return createClosetItem({ id: 'suit-backdate', title: 'Navy Suit', category: 'Suit', savedAt: now, createdAt: now, updatedAt: now } as never, db);
}

describe('backdated wear vs. already-completed care', () => {
  it('a wear logged BEFORE the last cleaning never counts toward wearsSinceClean, even when logged/corrected after the fact', async () => {
    const db = createTestDb();
    const suit = await seedSuit(db);

    // Wear on 2026-12-01 (well before today, 2026-12-15 in this environment).
    const early = await logWearEvent(
      { sourceType: 'ad-hoc', wornDate: '2026-12-01', outfitLabel: 'Early wear', items: [{ closetItemId: suit.id, wasPlanned: false }] },
      db,
    );
    expect(await careService.getWearsSinceClean(suit.id, db)).toBe(1);

    // Cleaned on 2026-12-10 — AFTER the 12-01 wear, before today.
    const task = await careService.queueCareTask(suit.id, 'professional-dry-clean', db);
    await careService.completeCareTask(task.id, db, { completedOn: '2026-12-10' });
    expect(await careService.getWearsSinceClean(suit.id, db)).toBe(0); // the 12-01 wear no longer counts — it predates the cleaning.

    // A correction to that SAME old (12-01) wear event — e.g. the user
    // swaps which exact garment was worn, still dated 12-01 — must not
    // resurrect a "needs care" requirement for a wear that's already
    // covered by the completed cleaning.
    await correctWearEvent(early.id, { items: [{ closetItemId: suit.id, wasPlanned: false }] }, db);
    expect(await careService.getWearsSinceClean(suit.id, db)).toBe(0);
    expect(await careService.needsCare(suit.id, db)).toBe(false);

    // A genuinely NEW, backdated wear logged for a date BEFORE the
    // cleaning (e.g. the user remembers and logs an earlier day they'd
    // forgotten) still correctly doesn't count...
    await logWearEvent(
      { sourceType: 'ad-hoc', wornDate: '2026-12-05', outfitLabel: 'Forgotten earlier wear', items: [{ closetItemId: suit.id, wasPlanned: false }] },
      db,
    );
    expect(await careService.getWearsSinceClean(suit.id, db)).toBe(0);

    // ...while a wear dated AFTER the cleaning correctly does.
    await logWearEvent(
      { sourceType: 'ad-hoc', wornDate: '2026-12-12', outfitLabel: 'Post-cleaning wear', items: [{ closetItemId: suit.id, wasPlanned: false }] },
      db,
    );
    expect(await careService.getWearsSinceClean(suit.id, db)).toBe(1);
  });
});

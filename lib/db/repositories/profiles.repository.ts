// See closet-items.repository.ts's header comment for the pattern this
// (and every other domain repository) follows.

import { eq } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { profiles } from '../schema';

export type ProfileRow = typeof profiles.$inferSelect;
export type NewProfileRow = typeof profiles.$inferInsert;

/** There is exactly one profile per device under the local-first model (no supabaseUserId column needed -- the device IS the account). */
export async function getProfile(database: AnyVestureDb): Promise<ProfileRow | null> {
  const rows = await database.select().from(profiles).limit(1);
  return rows[0] ?? null;
}

export async function upsertProfile(row: NewProfileRow, database: AnyVestureDb): Promise<ProfileRow> {
  const existing = await getProfile(database);
  if (!existing) {
    const created = await database.insert(profiles).values(row).returning();
    return created[0]!;
  }
  const updated = await database
    .update(profiles)
    .set({ ...row, updatedAt: new Date() })
    .where(eq(profiles.id, existing.id))
    .returning();
  return updated[0]!;
}

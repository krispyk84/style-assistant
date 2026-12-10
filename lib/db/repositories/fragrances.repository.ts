// See closet-items.repository.ts's header comment for the pattern this
// (and every other domain repository) follows.
//
// Mirrors backend/src/modules/fragrances/fragrances.repository.ts, with one
// structural simplification: userFragrances.fragranceId already has a plain
// UNIQUE index here (not a composite supabaseUserId_fragranceId one) --
// there's only one device/account, so "one owned instance per catalog
// entry" is the whole invariant, matching every other repository's "no
// supabaseUserId column needed" treatment.

import { eq, desc, like, or } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { fragrances, userFragrances } from '../schema';

export type FragranceRow = typeof fragrances.$inferSelect;
export type NewFragranceRow = typeof fragrances.$inferInsert;
export type UserFragranceRow = typeof userFragrances.$inferSelect;
export type NewUserFragranceRow = typeof userFragrances.$inferInsert;
export type UserFragranceUpdate = Partial<Pick<NewUserFragranceRow, 'isSignature' | 'currentVolumeMl' | 'userNotes' | 'profileOverrides' | 'bottleSketchImagePath' | 'bottleSketchStatus'>>;

export type UserFragranceWithCatalog = UserFragranceRow & { fragrance: FragranceRow };

export async function findFragranceByCanonicalKey(canonicalKey: string, database: AnyVestureDb): Promise<FragranceRow | null> {
  const rows = await database.select().from(fragrances).where(eq(fragrances.canonicalKey, canonicalKey)).limit(1);
  return rows[0] ?? null;
}

export async function findFragranceById(id: string, database: AnyVestureDb): Promise<FragranceRow | null> {
  const rows = await database.select().from(fragrances).where(eq(fragrances.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function createFragrance(row: NewFragranceRow, database: AnyVestureDb): Promise<FragranceRow> {
  const rows = await database.insert(fragrances).values(row).returning();
  const created = rows[0];
  if (!created) throw new Error('createFragrance: insert returned no row');
  return created;
}

/** Simple case-insensitive substring search over brand/name — the catalog is expected to stay small relative to a full-text-search use case. */
export async function searchFragranceCatalog(query: string, database: AnyVestureDb, limit = 20): Promise<FragranceRow[]> {
  const pattern = `%${query}%`;
  return database
    .select()
    .from(fragrances)
    .where(or(like(fragrances.brand, pattern), like(fragrances.name, pattern)))
    .orderBy(fragrances.brand)
    .limit(limit);
}

async function attachCatalog(row: UserFragranceRow, database: AnyVestureDb): Promise<UserFragranceWithCatalog> {
  const fragrance = await findFragranceById(row.fragranceId, database);
  if (!fragrance) throw new Error(`User fragrance ${row.id} references a missing catalog entry ${row.fragranceId}`);
  return { ...row, fragrance };
}

export async function createUserFragrance(row: NewUserFragranceRow, database: AnyVestureDb): Promise<UserFragranceWithCatalog> {
  const rows = await database.insert(userFragrances).values(row).returning();
  const created = rows[0];
  if (!created) throw new Error('createUserFragrance: insert returned no row');
  return attachCatalog(created, database);
}

export async function getUserFragrance(id: string, database: AnyVestureDb): Promise<UserFragranceWithCatalog | null> {
  const rows = await database.select().from(userFragrances).where(eq(userFragrances.id, id)).limit(1);
  const row = rows[0];
  return row ? attachCatalog(row, database) : null;
}

export async function listUserFragrances(database: AnyVestureDb): Promise<UserFragranceWithCatalog[]> {
  const rows = await database.select().from(userFragrances).orderBy(desc(userFragrances.createdAt));
  return Promise.all(rows.map((row) => attachCatalog(row, database)));
}

export async function updateUserFragrance(id: string, data: UserFragranceUpdate, database: AnyVestureDb): Promise<void> {
  await database.update(userFragrances).set({ ...data, updatedAt: new Date() }).where(eq(userFragrances.id, id));
}

export async function deleteUserFragrance(id: string, database: AnyVestureDb): Promise<boolean> {
  const rows = await database.delete(userFragrances).where(eq(userFragrances.id, id)).returning({ id: userFragrances.id });
  return rows.length > 0;
}

export async function findExistingOwnership(fragranceId: string, database: AnyVestureDb): Promise<UserFragranceWithCatalog | null> {
  const rows = await database.select().from(userFragrances).where(eq(userFragrances.fragranceId, fragranceId)).limit(1);
  const row = rows[0];
  return row ? attachCatalog(row, database) : null;
}

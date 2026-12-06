// See closet-items.repository.ts's header comment for the pattern this
// (and every other domain repository) follows.
//
// Mirrors backend/src/modules/haircut-trends/haircut-trends.repository.ts.
// No supabaseUserId scoping needed (never had any -- see
// seasonal-trend-profiles.repository.ts's identical note).

import { eq, and, desc } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { haircutTrendProfiles } from '../schema';
import type { Hemisphere } from '@/domain/seasonal/season-math';
import type { HaircutTrendProfileResponse } from '@/domain/haircut/haircut-trends.schemas';

export type HaircutTrendProfileRow = typeof haircutTrendProfiles.$inferSelect;
export type FashionGender = 'menswear' | 'womenswear';

type ProfileKey = {
  season: string;
  year: number;
  fashionGender: FashionGender;
  hemisphere: Hemisphere;
};

export async function findCurrentHaircutTrendProfile(key: ProfileKey, database: AnyVestureDb): Promise<HaircutTrendProfileRow | null> {
  const rows = await database
    .select()
    .from(haircutTrendProfiles)
    .where(and(
      eq(haircutTrendProfiles.season, key.season),
      eq(haircutTrendProfiles.year, key.year),
      eq(haircutTrendProfiles.fashionGender, key.fashionGender),
      eq(haircutTrendProfiles.hemisphere, key.hemisphere),
      eq(haircutTrendProfiles.status, 'valid'),
    ))
    .orderBy(desc(haircutTrendProfiles.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

export async function findMostRecentValidHaircutTrendProfile(fashionGender: FashionGender, hemisphere: Hemisphere, database: AnyVestureDb): Promise<HaircutTrendProfileRow | null> {
  const rows = await database
    .select()
    .from(haircutTrendProfiles)
    .where(and(
      eq(haircutTrendProfiles.fashionGender, fashionGender),
      eq(haircutTrendProfiles.hemisphere, hemisphere),
      eq(haircutTrendProfiles.status, 'valid'),
    ))
    .orderBy(desc(haircutTrendProfiles.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

async function findByKey(key: ProfileKey, database: AnyVestureDb): Promise<HaircutTrendProfileRow | null> {
  const rows = await database
    .select()
    .from(haircutTrendProfiles)
    .where(and(
      eq(haircutTrendProfiles.season, key.season),
      eq(haircutTrendProfiles.year, key.year),
      eq(haircutTrendProfiles.fashionGender, key.fashionGender),
      eq(haircutTrendProfiles.hemisphere, key.hemisphere),
    ))
    .limit(1);
  return rows[0] ?? null;
}

export async function createValidHaircutTrendProfile(
  key: ProfileKey,
  region: string | null,
  profile: HaircutTrendProfileResponse,
  database: AnyVestureDb,
): Promise<HaircutTrendProfileRow> {
  const parsedGeneratedAt = new Date(profile.generatedAt);
  const generatedAt = Number.isNaN(parsedGeneratedAt.getTime()) ? new Date() : parsedGeneratedAt;
  const existing = await findByKey(key, database);

  if (!existing) {
    const rows = await database
      .insert(haircutTrendProfiles)
      .values({
        id: `${key.season}-${key.year}-${key.fashionGender}-${key.hemisphere}`,
        ...key,
        region,
        status: 'valid',
        styles: profile.styles,
        invalidReason: null,
        generatedAt,
        createdAt: new Date(),
      })
      .returning();
    return rows[0]!;
  }

  const rows = await database
    .update(haircutTrendProfiles)
    .set({ region, status: 'valid', invalidReason: null, styles: profile.styles, generatedAt })
    .where(eq(haircutTrendProfiles.id, existing.id))
    .returning();
  return rows[0]!;
}

export async function createInvalidHaircutTrendProfile(
  key: ProfileKey,
  region: string | null,
  reason: string,
  rawResponse: unknown,
  database: AnyVestureDb,
): Promise<HaircutTrendProfileRow> {
  const existing = await findByKey(key, database);
  if (existing?.status === 'valid') return existing;

  const styles = rawResponse && typeof rawResponse === 'object' && 'styles' in rawResponse ? (rawResponse as Record<string, unknown>).styles : [];
  const data = { region, status: 'invalid' as const, invalidReason: reason, styles };

  if (!existing) {
    const rows = await database
      .insert(haircutTrendProfiles)
      .values({ id: `${key.season}-${key.year}-${key.fashionGender}-${key.hemisphere}`, ...key, ...data, generatedAt: new Date(), createdAt: new Date() })
      .returning();
    return rows[0]!;
  }

  const rows = await database.update(haircutTrendProfiles).set(data).where(eq(haircutTrendProfiles.id, existing.id)).returning();
  return rows[0]!;
}

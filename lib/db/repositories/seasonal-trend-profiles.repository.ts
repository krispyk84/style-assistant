// See closet-items.repository.ts's header comment for the pattern this
// (and every other domain repository) follows.
//
// Mirrors backend/src/modules/seasonal-trends/seasonal-trends.repository.ts.
// No supabaseUserId scoping needed (never had any -- this table was always
// a shared-across-all-users cache even server-side; see schema.ts's own
// header note #5 on why every device now generates and caches its own copy).

import { eq, and, desc } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { seasonalTrendProfiles } from '../schema';
import type { Hemisphere } from '@/domain/seasonal/season-math';
import type { SeasonalTrendProfileResponse } from '@/domain/seasonal/seasonal-trends.schemas';

export type SeasonalTrendProfileRow = typeof seasonalTrendProfiles.$inferSelect;
export type FashionGender = 'menswear' | 'womenswear';

type ProfileKey = {
  season: string;
  year: number;
  fashionGender: FashionGender;
  hemisphere: Hemisphere;
};

/** Exact (season, year, fashionGender, hemisphere) match, only if it passed validation. */
export async function findCurrentSeasonalTrendProfile(key: ProfileKey, database: AnyVestureDb): Promise<SeasonalTrendProfileRow | null> {
  const rows = await database
    .select()
    .from(seasonalTrendProfiles)
    .where(and(
      eq(seasonalTrendProfiles.season, key.season),
      eq(seasonalTrendProfiles.year, key.year),
      eq(seasonalTrendProfiles.fashionGender, key.fashionGender),
      eq(seasonalTrendProfiles.hemisphere, key.hemisphere),
      eq(seasonalTrendProfiles.status, 'valid'),
    ))
    .orderBy(desc(seasonalTrendProfiles.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

/** Most recent valid profile for this fashionGender+hemisphere regardless of season/year — the "stale is better than nothing" fallback. */
export async function findMostRecentValidSeasonalTrendProfile(fashionGender: FashionGender, hemisphere: Hemisphere, database: AnyVestureDb): Promise<SeasonalTrendProfileRow | null> {
  const rows = await database
    .select()
    .from(seasonalTrendProfiles)
    .where(and(
      eq(seasonalTrendProfiles.fashionGender, fashionGender),
      eq(seasonalTrendProfiles.hemisphere, hemisphere),
      eq(seasonalTrendProfiles.status, 'valid'),
    ))
    .orderBy(desc(seasonalTrendProfiles.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

async function findByKey(key: ProfileKey, database: AnyVestureDb): Promise<SeasonalTrendProfileRow | null> {
  const rows = await database
    .select()
    .from(seasonalTrendProfiles)
    .where(and(
      eq(seasonalTrendProfiles.season, key.season),
      eq(seasonalTrendProfiles.year, key.year),
      eq(seasonalTrendProfiles.fashionGender, key.fashionGender),
      eq(seasonalTrendProfiles.hemisphere, key.hemisphere),
    ))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Upsert, not create — (season, year, fashionGender, hemisphere) is unique
 * with no status in the key, so a plain insert would conflict the moment
 * *any* row (valid or invalid) already exists for this key, including the
 * ordinary case of a manual/forced refresh regenerating an already-current
 * season.
 */
export async function createValidSeasonalTrendProfile(
  key: ProfileKey,
  region: string | null,
  profile: SeasonalTrendProfileResponse,
  database: AnyVestureDb,
): Promise<SeasonalTrendProfileRow> {
  const parsedGeneratedAt = new Date(profile.generatedAt);
  const generatedAt = Number.isNaN(parsedGeneratedAt.getTime()) ? new Date() : parsedGeneratedAt;
  const existing = await findByKey(key, database);

  if (!existing) {
    const rows = await database
      .insert(seasonalTrendProfiles)
      .values({
        id: `${key.season}-${key.year}-${key.fashionGender}-${key.hemisphere}`,
        ...key,
        region,
        status: 'valid',
        business: profile.business,
        smartCasual: profile.smartCasual,
        casual: profile.casual,
        invalidReason: null,
        generatedAt,
        createdAt: new Date(),
      })
      .returning();
    return rows[0]!;
  }

  const rows = await database
    .update(seasonalTrendProfiles)
    .set({
      region,
      status: 'valid',
      invalidReason: null,
      business: profile.business,
      smartCasual: profile.smartCasual,
      casual: profile.casual,
      generatedAt,
    })
    .where(eq(seasonalTrendProfiles.id, existing.id))
    .returning();
  return rows[0]!;
}

export async function createInvalidSeasonalTrendProfile(
  key: ProfileKey,
  region: string | null,
  reason: string,
  rawResponse: unknown,
  database: AnyVestureDb,
): Promise<SeasonalTrendProfileRow> {
  const existing = await findByKey(key, database);
  // Never overwrite a valid profile with a bad one — a stale-but-valid
  // profile is preferable to a garbage response for this attempt.
  if (existing?.status === 'valid') return existing;

  const safeJson = (key: string) =>
    rawResponse && typeof rawResponse === 'object' && key in rawResponse ? (rawResponse as Record<string, unknown>)[key] : [];

  const data = {
    region,
    status: 'invalid' as const,
    invalidReason: reason,
    business: safeJson('business'),
    smartCasual: safeJson('smartCasual'),
    casual: safeJson('casual'),
  };

  if (!existing) {
    const rows = await database
      .insert(seasonalTrendProfiles)
      .values({
        id: `${key.season}-${key.year}-${key.fashionGender}-${key.hemisphere}`,
        ...key,
        ...data,
        generatedAt: new Date(),
        createdAt: new Date(),
      })
      .returning();
    return rows[0]!;
  }

  const rows = await database
    .update(seasonalTrendProfiles)
    .set(data)
    .where(eq(seasonalTrendProfiles.id, existing.id))
    .returning();
  return rows[0]!;
}

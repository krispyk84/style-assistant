// See closet-items.repository.ts's header comment for the pattern this
// (and every other domain repository) follows.
//
// Mirrors backend/src/modules/seasonal-colors/seasonal-colors.repository.ts.
// No supabaseUserId scoping needed (see seasonal-trend-profiles.repository.ts's
// identical note).

import { eq, and, desc } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { seasonalColorPalettes } from '../schema';
import type { Hemisphere } from '@/domain/seasonal/season-math';
import type { SeasonalColorPaletteResponse } from '@/domain/seasonal-colors/seasonal-colors.schemas';

export type SeasonalColorPaletteRow = typeof seasonalColorPalettes.$inferSelect;
export type FashionGender = 'menswear' | 'womenswear';

type PaletteKey = {
  season: string;
  year: number;
  fashionGender: FashionGender;
  hemisphere: Hemisphere;
};

export async function findCurrentSeasonalColorPalette(key: PaletteKey, database: AnyVestureDb): Promise<SeasonalColorPaletteRow | null> {
  const rows = await database
    .select()
    .from(seasonalColorPalettes)
    .where(and(
      eq(seasonalColorPalettes.season, key.season),
      eq(seasonalColorPalettes.year, key.year),
      eq(seasonalColorPalettes.fashionGender, key.fashionGender),
      eq(seasonalColorPalettes.hemisphere, key.hemisphere),
      eq(seasonalColorPalettes.status, 'valid'),
    ))
    .orderBy(desc(seasonalColorPalettes.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

export async function findMostRecentValidSeasonalColorPalette(fashionGender: FashionGender, hemisphere: Hemisphere, database: AnyVestureDb): Promise<SeasonalColorPaletteRow | null> {
  const rows = await database
    .select()
    .from(seasonalColorPalettes)
    .where(and(
      eq(seasonalColorPalettes.fashionGender, fashionGender),
      eq(seasonalColorPalettes.hemisphere, hemisphere),
      eq(seasonalColorPalettes.status, 'valid'),
    ))
    .orderBy(desc(seasonalColorPalettes.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

async function findByKey(key: PaletteKey, database: AnyVestureDb): Promise<SeasonalColorPaletteRow | null> {
  const rows = await database
    .select()
    .from(seasonalColorPalettes)
    .where(and(
      eq(seasonalColorPalettes.season, key.season),
      eq(seasonalColorPalettes.year, key.year),
      eq(seasonalColorPalettes.fashionGender, key.fashionGender),
      eq(seasonalColorPalettes.hemisphere, key.hemisphere),
    ))
    .limit(1);
  return rows[0] ?? null;
}

export async function createValidSeasonalColorPalette(
  key: PaletteKey,
  region: string | null,
  palette: SeasonalColorPaletteResponse,
  database: AnyVestureDb,
): Promise<SeasonalColorPaletteRow> {
  const parsedGeneratedAt = new Date(palette.generatedAt);
  const generatedAt = Number.isNaN(parsedGeneratedAt.getTime()) ? new Date() : parsedGeneratedAt;
  const existing = await findByKey(key, database);

  if (!existing) {
    const rows = await database
      .insert(seasonalColorPalettes)
      .values({
        id: `${key.season}-${key.year}-${key.fashionGender}-${key.hemisphere}`,
        ...key,
        region,
        status: 'valid',
        colors: palette.colors,
        invalidReason: null,
        generatedAt,
        createdAt: new Date(),
      })
      .returning();
    return rows[0]!;
  }

  const rows = await database
    .update(seasonalColorPalettes)
    .set({ region, status: 'valid', invalidReason: null, colors: palette.colors, generatedAt })
    .where(eq(seasonalColorPalettes.id, existing.id))
    .returning();
  return rows[0]!;
}

export async function createInvalidSeasonalColorPalette(
  key: PaletteKey,
  region: string | null,
  reason: string,
  rawResponse: unknown,
  database: AnyVestureDb,
): Promise<SeasonalColorPaletteRow> {
  const existing = await findByKey(key, database);
  if (existing?.status === 'valid') return existing;

  const colors = rawResponse && typeof rawResponse === 'object' && 'colors' in rawResponse ? (rawResponse as Record<string, unknown>).colors : [];
  const data = { region, status: 'invalid' as const, invalidReason: reason, colors };

  if (!existing) {
    const rows = await database
      .insert(seasonalColorPalettes)
      .values({ id: `${key.season}-${key.year}-${key.fashionGender}-${key.hemisphere}`, ...key, ...data, generatedAt: new Date(), createdAt: new Date() })
      .returning();
    return rows[0]!;
  }

  const rows = await database.update(seasonalColorPalettes).set(data).where(eq(seasonalColorPalettes.id, existing.id)).returning();
  return rows[0]!;
}

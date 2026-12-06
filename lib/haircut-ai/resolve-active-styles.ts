// On-device port of the style-list half of
// backend/src/modules/haircut/haircut.service.ts's resolveActiveStyles.
// The current seasonal top-20 trend list for this fashionGender when
// available (now live on-device since the Haircut Trends phase), falling
// back to the fixed 12-style curated list otherwise -- same
// "stale/missing profile never blocks the feature" principle used
// throughout this migration.

import type { Hemisphere } from '@/domain/seasonal/season-math';
import { HAIRCUT_STYLES, HAIRCUT_STYLES_WOMENSWEAR, type HaircutStyle } from '@/domain/ai-prompts/haircut.prompts';
import { getCurrentHaircutTrendProfileLocally } from '@/lib/haircut-trends-ai/haircut-trends-generation-service';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';
import type { FashionGender } from '@/lib/db/repositories/haircut-trend-profiles.repository';

export function fallbackHaircutStylesFor(fashionGender: FashionGender): HaircutStyle[] {
  return fashionGender === 'womenswear' ? HAIRCUT_STYLES_WOMENSWEAR : HAIRCUT_STYLES;
}

export async function resolveActiveHaircutStylesLocally(
  hemisphere: string | null | undefined,
  fashionGender: FashionGender,
  database: AnyVestureDb,
): Promise<HaircutStyle[]> {
  const fallback = fallbackHaircutStylesFor(fashionGender);
  if (!hemisphere) return fallback;
  const trendData = await getCurrentHaircutTrendProfileLocally(fashionGender, hemisphere as Hemisphere, database);
  if (!trendData) return fallback;
  const styles = trendData.profile.styles as unknown as { key: string; label: string; summary: string }[];
  if (!Array.isArray(styles) || styles.length === 0) return fallback;
  return styles.map((s) => ({ key: s.key, label: s.label, summary: s.summary }));
}

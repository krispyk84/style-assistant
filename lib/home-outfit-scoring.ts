// Pure scoring logic for lib/home-outfit-selection.ts -- deliberately split
// out of that file, which imports lib/db/client.ts (expo-sqlite/drizzle),
// transitively pulling in react-native's own source and breaking under
// plain vitest (Flow syntax, no jest-expo preset configured here). Keeping
// zero I/O dependency here is what makes this actually testable.

import type { LookTierSlug } from '@/types/look-request';
import type { WeatherContext } from '@/types/weather';

// Mon-Fri lean toward business/smart-casual; weekends lean casual. Neither
// is a hard filter -- a candidate missing from the active day type's
// priority map just scores 0 on this axis, it's never excluded outright.
const WORKDAY_TIER_PRIORITY: Partial<Record<LookTierSlug, number>> = { business: 2, 'smart-casual': 1, casual: 0 };
const WEEKEND_TIER_PRIORITY: Partial<Record<LookTierSlug, number>> = { casual: 2, 'smart-casual': 1, business: 0 };

export function isWeekdayToday(): boolean {
  const day = new Date().getDay(); // 0=Sun ... 6=Sat
  return day >= 1 && day <= 5;
}

export function formalityScore(tier: LookTierSlug, isWorkday: boolean): number {
  return (isWorkday ? WORKDAY_TIER_PRIORITY : WEEKEND_TIER_PRIORITY)[tier] ?? 0;
}

/** 0 when either side is unknown (never penalized for missing data). Up to 2 when season and temperature both line up closely. */
export function weatherScore(candidateWeather: WeatherContext | null, currentWeather: WeatherContext | null): number {
  if (!candidateWeather || !currentWeather) return 0;
  let score = 0;
  if (candidateWeather.season === currentWeather.season) score += 1;
  const tempDiff = Math.abs(candidateWeather.temperatureC - currentWeather.temperatureC);
  if (tempDiff <= 5) score += 1;
  else if (tempDiff <= 10) score += 0.5;
  return score;
}

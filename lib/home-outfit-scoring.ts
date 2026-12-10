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

// Per-day priorities (Item 3 — the curated carousel ranks for the day the
// outfit would be worn, not just "workday vs weekend"): Mon–Thu are
// business/smart-casual days; Friday loosens to smart-casual or casual;
// Sat–Sun are casual/elevated-casual days.
const MON_THU_TIER_PRIORITY: Partial<Record<LookTierSlug, number>> = { business: 2, 'smart-casual': 1, casual: 0 };
const FRIDAY_TIER_PRIORITY: Partial<Record<LookTierSlug, number>> = { 'smart-casual': 2, casual: 1, business: 0 };
const WEEKEND_DAY_TIER_PRIORITY: Partial<Record<LookTierSlug, number>> = { casual: 2, 'smart-casual': 1, business: 0 };

export function isWeekdayToday(): boolean {
  const day = new Date().getDay(); // 0=Sun ... 6=Sat
  return day >= 1 && day <= 5;
}

/** Formality priority for a specific date — Mon–Thu business, Fri smart-casual/casual, Sat–Sun casual. */
export function formalityScoreForDay(tier: LookTierSlug, date: Date): number {
  const day = date.getDay(); // 0=Sun ... 6=Sat
  const priorities = day === 5 ? FRIDAY_TIER_PRIORITY : day === 0 || day === 6 ? WEEKEND_DAY_TIER_PRIORITY : MON_THU_TIER_PRIORITY;
  return priorities[tier] ?? 0;
}

export function formalityScore(tier: LookTierSlug, isWorkday: boolean): number {
  return (isWorkday ? WORKDAY_TIER_PRIORITY : WEEKEND_TIER_PRIORITY)[tier] ?? 0;
}

/** 0 when either side is unknown (never penalized for missing data). Up to 2 when season and temperature both line up closely, plus the weather-code score below. */
export function weatherScore(candidateWeather: WeatherContext | null, currentWeather: WeatherContext | null): number {
  if (!candidateWeather || !currentWeather) return 0;
  let score = 0;
  if (candidateWeather.season === currentWeather.season) score += 1;
  const tempDiff = Math.abs(candidateWeather.temperatureC - currentWeather.temperatureC);
  if (tempDiff <= 5) score += 1;
  else if (tempDiff <= 10) score += 0.5;
  score += weatherCodeScore(candidateWeather.weatherCode, currentWeather.weatherCode);
  return score;
}

// ── Weather-code (precipitation) handling ────────────────────────────────────
// WMO weather codes: rain is drizzle/rain/freezing-rain/thunderstorm
// (51–67, 80–82, 95–99); snow is snowfall/snow grains/snow showers
// (71–77, 85–86); everything else (clear, cloudy, fog) is dry for
// outfit purposes. A rain outfit on a dry day — or a dry outfit in the
// rain — is a real mismatch, so unlike the season/temperature axes above
// this one subtracts: +1 when both sides agree on precipitation, −1 when
// they disagree, 0 when either code is unknown.

export type PrecipitationClass = 'dry' | 'rain' | 'snow';

export function precipitationClass(weatherCode: number | null | undefined): PrecipitationClass | null {
  if (weatherCode == null) return null;
  if ((weatherCode >= 51 && weatherCode <= 67) || (weatherCode >= 80 && weatherCode <= 82) || weatherCode >= 95) return 'rain';
  if ((weatherCode >= 71 && weatherCode <= 77) || (weatherCode >= 85 && weatherCode <= 86)) return 'snow';
  return 'dry';
}

export function weatherCodeScore(
  candidateCode: number | null | undefined,
  currentCode: number | null | undefined,
): number {
  const candidate = precipitationClass(candidateCode);
  const current = precipitationClass(currentCode);
  if (!candidate || !current) return 0;
  return candidate === current ? 1 : -1;
}

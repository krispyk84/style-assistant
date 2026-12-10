import type { WeatherContext } from '@/types/weather';

// Project Swiss, Phase 02B Home pilot — physical-device follow-up (Dec
// 2026): weather.stylingHint is required/non-empty everywhere (it also
// feeds the outfit-generation prompt via weatherContext.stylingHint, with
// backend validation requiring a non-empty string -- see
// backend/src/modules/outfits/outfits.validation.ts) and must stay that
// way. A real on-device report was that Home's quotation under the hero
// was showing for every single day regardless of how unremarkable the
// weather was ("Favor breathable fabrics..." on an ordinary mild day),
// reading as decorative filler rather than genuine context.
//
// Rather than touching stylingHint's own type/contract (which would ripple
// into generation), this is a Home-display-only predicate: the quote only
// renders when the weather is actually notable (precipitation, or a real
// temperature outlier) -- using summary/apparentTemperatureC, fields that
// already exist on WeatherContext for other reasons, not stylingHint's own
// text.
const NOTABLE_SUMMARIES = new Set(['Drizzly', 'Rainy', 'Snowy', 'Stormy']);
const EXTREME_COLD_C = 0;
const EXTREME_HOT_C = 30;

export function shouldShowStylingHint(weather: Pick<WeatherContext, 'summary' | 'apparentTemperatureC'>): boolean {
  if (NOTABLE_SUMMARIES.has(weather.summary)) return true;
  return weather.apparentTemperatureC <= EXTREME_COLD_C || weather.apparentTemperatureC >= EXTREME_HOT_C;
}

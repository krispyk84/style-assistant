import { describe, it, expect } from 'vitest';
import { formalityScore, weatherScore } from '../home-outfit-scoring';
import type { WeatherContext } from '@/types/weather';

function weather(overrides: Partial<WeatherContext>): WeatherContext {
  return {
    temperatureC: 14,
    apparentTemperatureC: 13,
    dailyHighC: 16,
    dailyLowC: 8,
    weatherCode: 1,
    season: 'fall',
    summary: 'Overcast',
    stylingHint: '',
    locationLabel: null,
    fetchedAt: new Date().toISOString(),
    hemisphere: 'northern',
    countryCode: null,
    ...overrides,
  };
}

describe('formalityScore', () => {
  it('prefers business, then smart-casual, then casual on a workday', () => {
    expect(formalityScore('business', true)).toBeGreaterThan(formalityScore('smart-casual', true));
    expect(formalityScore('smart-casual', true)).toBeGreaterThan(formalityScore('casual', true));
  });

  it('prefers casual, then smart-casual, then business on a weekend', () => {
    expect(formalityScore('casual', false)).toBeGreaterThan(formalityScore('smart-casual', false));
    expect(formalityScore('smart-casual', false)).toBeGreaterThan(formalityScore('business', false));
  });
});

describe('weatherScore', () => {
  it('returns 0 when either side is missing -- never penalizes missing data', () => {
    expect(weatherScore(null, weather({}))).toBe(0);
    expect(weatherScore(weather({}), null)).toBe(0);
  });

  it('scores highest when season and temperature both match closely', () => {
    const current = weather({ season: 'fall', temperatureC: 14 });
    const closeMatch = weather({ season: 'fall', temperatureC: 15 });
    const seasonOnlyMatch = weather({ season: 'fall', temperatureC: 28 });
    const noMatch = weather({ season: 'summer', temperatureC: 30 });

    expect(weatherScore(closeMatch, current)).toBeGreaterThan(weatherScore(seasonOnlyMatch, current));
    expect(weatherScore(seasonOnlyMatch, current)).toBeGreaterThan(weatherScore(noMatch, current));
  });
});

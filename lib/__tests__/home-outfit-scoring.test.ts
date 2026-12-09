import { describe, it, expect } from 'vitest';
import { formalityScore, formalityScoreForDay, weatherScore, weatherCodeScore, precipitationClass } from '../home-outfit-scoring';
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

describe('formalityScoreForDay — per-day priorities (Item 3)', () => {
  // 2026-12-09 is a Wednesday, 2026-12-11 a Friday, 2026-12-12 a Saturday.
  const wednesday = new Date(2026, 11, 9);
  const friday = new Date(2026, 11, 11);
  const saturday = new Date(2026, 11, 12);

  it('Mon–Thu: business first, then smart-casual, then casual', () => {
    expect(formalityScoreForDay('business', wednesday)).toBeGreaterThan(formalityScoreForDay('smart-casual', wednesday));
    expect(formalityScoreForDay('smart-casual', wednesday)).toBeGreaterThan(formalityScoreForDay('casual', wednesday));
  });

  it('Friday: smart-casual or casual — business drops to the bottom', () => {
    expect(formalityScoreForDay('smart-casual', friday)).toBeGreaterThan(formalityScoreForDay('casual', friday));
    expect(formalityScoreForDay('casual', friday)).toBeGreaterThan(formalityScoreForDay('business', friday));
    expect(formalityScoreForDay('business', friday)).toBe(0);
  });

  it('Sat–Sun: casual first, then smart-casual, business last', () => {
    expect(formalityScoreForDay('casual', saturday)).toBeGreaterThan(formalityScoreForDay('smart-casual', saturday));
    expect(formalityScoreForDay('smart-casual', saturday)).toBeGreaterThan(formalityScoreForDay('business', saturday));
  });
});

describe('weatherCodeScore — rain/snow handling (Item 3)', () => {
  it('classifies WMO codes: rain (drizzle/rain/thunderstorm), snow, dry', () => {
    expect(precipitationClass(0)).toBe('dry');
    expect(precipitationClass(3)).toBe('dry');
    expect(precipitationClass(45)).toBe('dry');
    expect(precipitationClass(51)).toBe('rain');
    expect(precipitationClass(63)).toBe('rain');
    expect(precipitationClass(80)).toBe('rain');
    expect(precipitationClass(95)).toBe('rain');
    expect(precipitationClass(71)).toBe('snow');
    expect(precipitationClass(75)).toBe('snow');
    expect(precipitationClass(85)).toBe('snow');
    expect(precipitationClass(null)).toBeNull();
    expect(precipitationClass(undefined)).toBeNull();
  });

  it('+1 when both sides agree on precipitation (rain/rain, snow/snow, dry/dry)', () => {
    expect(weatherCodeScore(63, 80)).toBe(1);
    expect(weatherCodeScore(71, 85)).toBe(1);
    expect(weatherCodeScore(0, 3)).toBe(1);
  });

  it('−1 when they disagree — a dry outfit in the rain is a real mismatch', () => {
    expect(weatherCodeScore(0, 63)).toBe(-1);
    expect(weatherCodeScore(63, 0)).toBe(-1);
    expect(weatherCodeScore(71, 63)).toBe(-1);
  });

  it('0 when either code is unknown — never penalized for missing data', () => {
    expect(weatherCodeScore(null, 63)).toBe(0);
    expect(weatherCodeScore(63, null)).toBe(0);
    expect(weatherCodeScore(undefined, undefined)).toBe(0);
  });
});

describe('weatherScore with weather codes', () => {
  it('a rain-day candidate outranks a dry-day candidate when it is raining now', () => {
    const raining = weather({ season: 'fall', temperatureC: 14, weatherCode: 63 });
    const rainyCandidate = weather({ season: 'fall', temperatureC: 14, weatherCode: 61 });
    const dryCandidate = weather({ season: 'fall', temperatureC: 14, weatherCode: 0 });
    expect(weatherScore(rainyCandidate, raining)).toBeGreaterThan(weatherScore(dryCandidate, raining));
  });
});

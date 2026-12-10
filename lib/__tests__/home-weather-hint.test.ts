import { describe, expect, it } from 'vitest';

import { shouldShowStylingHint } from '../home-weather-hint';

describe('shouldShowStylingHint', () => {
  it('hides the quote for an ordinary mild day', () => {
    expect(shouldShowStylingHint({ summary: 'Clear', apparentTemperatureC: 18 })).toBe(false);
    expect(shouldShowStylingHint({ summary: 'Partly cloudy', apparentTemperatureC: 20 })).toBe(false);
    expect(shouldShowStylingHint({ summary: 'Mixed conditions', apparentTemperatureC: 15 })).toBe(false);
  });

  it('shows the quote for precipitation, regardless of temperature', () => {
    expect(shouldShowStylingHint({ summary: 'Rainy', apparentTemperatureC: 18 })).toBe(true);
    expect(shouldShowStylingHint({ summary: 'Snowy', apparentTemperatureC: -2 })).toBe(true);
    expect(shouldShowStylingHint({ summary: 'Stormy', apparentTemperatureC: 22 })).toBe(true);
    expect(shouldShowStylingHint({ summary: 'Drizzly', apparentTemperatureC: 16 })).toBe(true);
  });

  it('shows the quote for a genuine temperature outlier even on a clear day', () => {
    expect(shouldShowStylingHint({ summary: 'Clear', apparentTemperatureC: 0 })).toBe(true);
    expect(shouldShowStylingHint({ summary: 'Clear', apparentTemperatureC: -5 })).toBe(true);
    expect(shouldShowStylingHint({ summary: 'Clear', apparentTemperatureC: 30 })).toBe(true);
    expect(shouldShowStylingHint({ summary: 'Clear', apparentTemperatureC: 34 })).toBe(true);
  });

  it('hides the quote just inside the comfortable range', () => {
    expect(shouldShowStylingHint({ summary: 'Foggy', apparentTemperatureC: 1 })).toBe(false);
    expect(shouldShowStylingHint({ summary: 'Foggy', apparentTemperatureC: 29 })).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';

import { formatTemperature, formatTemperatureRange, formatTemperatureRangeCompact } from '../temperature-format';

describe('formatTemperature', () => {
  it('rounds and appends the unit letter for celsius', () => {
    expect(formatTemperature(12.4, 'celsius')).toBe('12°C');
  });

  it('converts and appends the unit letter for fahrenheit', () => {
    expect(formatTemperature(0, 'fahrenheit')).toBe('32°F');
  });
});

describe('formatTemperatureRange', () => {
  it('repeats the unit letter on both numbers', () => {
    expect(formatTemperatureRange(12, 1, 'celsius')).toBe('12°C / 1°C');
  });
});

describe('formatTemperatureRangeCompact', () => {
  it('omits the unit letter entirely — "12° / 1°", not "12°C / 1°C"', () => {
    expect(formatTemperatureRangeCompact(12, 1, 'celsius')).toBe('12° / 1°');
  });

  it('still converts to fahrenheit when that is the preferred unit', () => {
    expect(formatTemperatureRangeCompact(0, -10, 'fahrenheit')).toBe('32° / 14°');
  });
});

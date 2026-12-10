import type { TemperatureUnit } from '@/types/profile';

function toFahrenheit(celsius: number) {
  return (celsius * 9) / 5 + 32;
}

export function formatTemperature(valueC: number, unit: TemperatureUnit) {
  const value = unit === 'fahrenheit' ? toFahrenheit(valueC) : valueC;
  return `${Math.round(value)}°${unit === 'fahrenheit' ? 'F' : 'C'}`;
}

export function formatTemperatureRange(highC: number, lowC: number, unit: TemperatureUnit) {
  return `${formatTemperature(highC, unit)} / ${formatTemperature(lowC, unit)}`;
}

/**
 * Same high/low pair, without repeating the °C/°F unit letter on both
 * numbers — the user's preferred unit is already established elsewhere
 * (Settings), so restating it on every single row is redundant (DESIGN.md's
 * Editorial Copywriting rule). "12° / 1°", never "12°C / 1°C".
 */
export function formatTemperatureRangeCompact(highC: number, lowC: number, unit: TemperatureUnit) {
  const high = unit === 'fahrenheit' ? toFahrenheit(highC) : highC;
  const low = unit === 'fahrenheit' ? toFahrenheit(lowC) : lowC;
  return `${Math.round(high)}° / ${Math.round(low)}°`;
}

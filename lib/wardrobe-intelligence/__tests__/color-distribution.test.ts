import { describe, expect, it } from 'vitest';
import { buildColorDistribution } from '../color-distribution';

describe('buildColorDistribution (WP4)', () => {
  it('sorts families by count desc, resolves each family to its actual garment colour', () => {
    const result = buildColorDistribution({ navy: 5, white: 3, black: 2 }, 10);
    expect(result.segments).toEqual([
      { family: 'navy', count: 5, share: 0.5, hex: '#1B2848' },
      { family: 'white', count: 3, share: 0.3, hex: '#F5F5F5' },
      { family: 'black', count: 2, share: 0.2, hex: '#1C1C1C' },
    ]);
    expect(result.classifiedCount).toBe(10);
    expect(result.unknownCount).toBe(0);
  });

  it('counts items without colour data as unknown, not as a colour', () => {
    const result = buildColorDistribution({ navy: 4 }, 10);
    expect(result.segments).toHaveLength(1);
    expect(result.classifiedCount).toBe(4);
    expect(result.unknownCount).toBe(6);
    expect(result.segments[0]!.share).toBe(1);
  });

  it('renders an unrecognized family neutral (null hex) rather than guessing a colour', () => {
    const result = buildColorDistribution({ 'multi-print': 2, navy: 2 }, 4);
    const multi = result.segments.find((s) => s.family === 'multi-print');
    expect(multi).toBeDefined();
    expect(multi!.hex).toBeNull();
    expect(result.segments.find((s) => s.family === 'navy')!.hex).toBe('#1B2848');
  });

  it('is case-insensitive on family names and breaks count ties alphabetically', () => {
    const result = buildColorDistribution({ NAVY: 2, Blue: 2 }, 4);
    expect(result.segments.map((s) => s.family)).toEqual(['Blue', 'NAVY']);
    expect(result.segments.map((s) => s.hex)).toEqual(['#2255AA', '#1B2848']);
  });

  it('handles an empty wardrobe without dividing by zero', () => {
    const result = buildColorDistribution({}, 0);
    expect(result).toEqual({ segments: [], unknownCount: 0, classifiedCount: 0 });
  });
});

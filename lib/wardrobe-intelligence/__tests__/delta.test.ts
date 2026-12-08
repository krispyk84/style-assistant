import { describe, expect, it } from 'vitest';
import { describeDimensionChanges, methodologyChanged, type DimensionChange } from '../delta';
import type { AnalysisBreakdown } from '@/domain/closet/closet-analysis-stats';

const BEFORE: AnalysisBreakdown = {
  formality_range: 6,
  color_versatility: 7,
  seasonal_coverage: 10,
  layering_options: 8,
  occasion_coverage: 6,
};

describe('describeDimensionChanges (WP4)', () => {
  it('returns nothing for a first analysis (no previous snapshot)', () => {
    expect(describeDimensionChanges(null, BEFORE)).toEqual([]);
    expect(describeDimensionChanges(undefined, BEFORE)).toEqual([]);
  });

  it('returns nothing when nothing moved', () => {
    expect(describeDimensionChanges({ ...BEFORE }, BEFORE)).toEqual([]);
  });

  it('names each moved dimension with its old → new values, in canonical order', () => {
    const after: AnalysisBreakdown = { ...BEFORE, formality_range: 8, layering_options: 6, occasion_coverage: 7 };
    const changes: DimensionChange[] = describeDimensionChanges(BEFORE, after);
    expect(changes).toEqual([
      { key: 'formality_range', label: 'Formality range', from: 6, to: 8, direction: 'up' },
      { key: 'layering_options', label: 'Layering options', from: 8, to: 6, direction: 'down' },
      { key: 'occasion_coverage', label: 'Occasion coverage', from: 6, to: 7, direction: 'up' },
    ]);
  });
});

describe('methodologyChanged (WP4)', () => {
  it('is false on a first analysis or when versions match', () => {
    expect(methodologyChanged(null, 'deterministic-1.0.0')).toBe(false);
    expect(methodologyChanged(undefined, 'deterministic-1.0.0')).toBe(false);
    expect(methodologyChanged('deterministic-1.0.0', 'deterministic-1.0.0')).toBe(false);
  });

  it('is true only when both versions exist and differ', () => {
    expect(methodologyChanged('deterministic-1.0.0', 'deterministic-1.1.0')).toBe(true);
    expect(methodologyChanged('llm-legacy', 'deterministic-1.0.0')).toBe(true);
    expect(methodologyChanged('deterministic-1.0.0', undefined)).toBe(false);
  });
});

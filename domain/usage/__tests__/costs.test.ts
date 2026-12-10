import { describe, it, expect } from 'vitest';
import { calcTextCost, calcImageCost, TRANSCRIPTION_COST_PER_CLIP_USD } from '../costs';

describe('calcTextCost', () => {
  it('prices input and output tokens at their separate per-token rates', () => {
    const cost = calcTextCost(1_000_000, 1_000_000);
    expect(cost).toBeCloseTo(0.15 + 0.6, 10);
  });

  it('returns 0 for a zero-token call', () => {
    expect(calcTextCost(0, 0)).toBe(0);
  });
});

describe('calcImageCost', () => {
  it('looks up the exact size:quality price for a known model', () => {
    expect(calcImageCost('gpt-image-2.6-sunburst', '1024x1536', 'high')).toBe(0.074);
    expect(calcImageCost('gpt-image-2.6-flare', '1024x1024', 'medium')).toBe(0.013);
  });

  it('resolves "auto" quality to medium and "auto" size to 1024x1024', () => {
    expect(calcImageCost('gpt-image-2.6-sunburst', 'auto', 'auto')).toBe(0.013);
  });

  it('falls back to the 1024x1536 medium price for an unrecognized model', () => {
    expect(calcImageCost('some-future-retired-model', '1024x1536', 'high')).toBe(0.018);
  });
});

describe('TRANSCRIPTION_COST_PER_CLIP_USD', () => {
  it('is a small flat positive estimate', () => {
    expect(TRANSCRIPTION_COST_PER_CLIP_USD).toBeGreaterThan(0);
    expect(TRANSCRIPTION_COST_PER_CLIP_USD).toBeLessThan(0.05);
  });
});

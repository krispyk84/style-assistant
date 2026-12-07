import { describe, expect, it } from 'vitest';

import { buildTierSketchPrompt } from '../tier-sketch.prompts';
import type { TierRecommendationDto } from '../../contracts/outfits.contracts';

function fakeRecommendation(overrides: Partial<TierRecommendationDto> = {}): TierRecommendationDto {
  return {
    tier: 'smart-casual',
    title: 'Grey herringbone, styled',
    anchorItem: 'Grey herringbone sport jacket',
    keyPieces: [],
    shoes: [],
    accessories: [],
    fitNotes: [],
    whyItWorks: '',
    stylingDirection: '',
    detailNotes: [],
    sketchStatus: 'pending',
    sketchImageUrl: null,
    sketchStorageKey: null,
    sketchMimeType: null,
    ...overrides,
  } as unknown as TierRecommendationDto;
}

// A real, on-device-reported bug: a single-breasted sport jacket anchor
// rendered as double-breasted. Root cause: the vision-derived anti-drift
// terms (exactly designed to prevent this) were computed but never reached
// this prompt. See DESIGN.md's "Strict anchor garment fidelity" section.
describe('buildTierSketchPrompt — anchor construction lock', () => {
  it('includes an ANCHOR CONSTRUCTION LOCK block naming the anti-drift terms when provided', () => {
    const prompt = buildTierSketchPrompt({
      tierLabel: 'Smart Casual',
      anchorItemDescription: 'Grey herringbone single-breasted sport jacket',
      anchorAntiDrift: 'double-breasted blazer, peak lapels, six-button front',
      recommendation: fakeRecommendation(),
    });
    expect(prompt).toContain('ANCHOR CONSTRUCTION LOCK');
    expect(prompt).toContain('double-breasted blazer, peak lapels, six-button front');
  });

  it('omits the construction lock block entirely when no anti-drift terms are available (text-only anchor)', () => {
    const prompt = buildTierSketchPrompt({
      tierLabel: 'Casual',
      anchorItemDescription: 'White tee',
      anchorAntiDrift: null,
      recommendation: fakeRecommendation(),
    });
    expect(prompt).not.toContain('ANCHOR CONSTRUCTION LOCK');
  });
});

describe('buildTierSketchPrompt — identity reference', () => {
  it('includes an IDENTITY REFERENCE instruction only when hasIdentityReference is true', () => {
    const withRef = buildTierSketchPrompt({
      tierLabel: 'Casual',
      anchorItemDescription: 'White tee',
      hasIdentityReference: true,
      recommendation: fakeRecommendation(),
    });
    const withoutRef = buildTierSketchPrompt({
      tierLabel: 'Casual',
      anchorItemDescription: 'White tee',
      hasIdentityReference: false,
      recommendation: fakeRecommendation(),
    });
    expect(withRef).toContain('IDENTITY REFERENCE');
    expect(withoutRef).not.toContain('IDENTITY REFERENCE');
  });

  it('tells the model the reference image governs ONLY the person, never the garments', () => {
    const prompt = buildTierSketchPrompt({
      tierLabel: 'Casual',
      anchorItemDescription: 'White tee',
      hasIdentityReference: true,
      recommendation: fakeRecommendation(),
    });
    expect(prompt).toMatch(/determines the PERSON.s appearance only/);
  });
});

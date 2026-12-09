import { describe, expect, it } from 'vitest';

import { buildSubjectRenderingBrief } from '@/domain/closet/body-type-severity';
import type { VisualizationRequest } from '../visualization-contract';
import {
  validateSketchPromptText,
  validateTorsoLayerCount,
  validateVisualizationRequest,
} from '../visualization-contract';
import { buildClosetOutfitSketchPrompt } from '../closet-outfit-sketch.prompts';
import { buildClosetOutfitsChoiceSystemPrompt } from '../closet-outfits.prompts';
import { buildGenerateOutfitsInstructions } from '../outfits.prompts';
import { buildTierSketchPrompt } from '../tier-sketch.prompts';
import { buildTripDaySketchPrompt } from '../trips.prompts';
import type { TierRecommendationDto } from '../../contracts/outfits.contracts';

function validRequest(overrides: Partial<VisualizationRequest> = {}): VisualizationRequest {
  return {
    identity: {
      referenceImageUrl: 'data:image/jpeg;base64,/9j/4AAQ',
      hasIdentityReference: true,
      subjectBrief: 'SUBJECT RENDERING BRIEF — Height 180 cm. Build average.',
    },
    garments: {
      pieces: [{ description: 'Navy blazer', closetItemId: 'blazer-1' }],
      anchorDescription: 'Navy single-breasted blazer',
      anchorAntiDrift: ['double-breasted blazer'],
      anchorColor: 'navy #1F2A44',
    },
    composition: { singleSubject: true, style: 'vesture-editorial-realism' },
    feature: 'outfit-sketch',
    ...overrides,
  };
}

describe('validateVisualizationRequest', () => {
  it('accepts a complete, consistent request', () => {
    expect(validateVisualizationRequest(validRequest())).toEqual([]);
  });

  it('rejects an identity flag with no reference image attached', () => {
    const violations = validateVisualizationRequest(
      validRequest({ identity: { referenceImageUrl: null, hasIdentityReference: true, subjectBrief: 'brief' } }),
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatch(/no reference image is attached/);
  });

  it('rejects a reference image attached without the identity flag', () => {
    const violations = validateVisualizationRequest(
      validRequest({
        identity: { referenceImageUrl: 'data:image/jpeg;base64,/9j/', hasIdentityReference: false, subjectBrief: 'brief' },
      }),
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatch(/hasIdentityReference is false/);
  });

  it('rejects an identity reference with an empty subject brief — the D15 regenerate shape', () => {
    const violations = validateVisualizationRequest(
      validRequest({
        identity: { referenceImageUrl: 'data:image/jpeg;base64,/9j/', hasIdentityReference: true, subjectBrief: '   ' },
      }),
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatch(/subject brief is empty/);
  });

  it('rejects a reference URL in a scheme the client cannot attach (D11)', () => {
    const violations = validateVisualizationRequest(
      validRequest({
        identity: {
          referenceImageUrl: 'file:///Documents/images/haircut-headshot/x.jpg',
          hasIdentityReference: true,
          subjectBrief: 'brief',
        },
      }),
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatch(/data: URI or an https: URL/);
  });

  it('rejects a request with no garment pieces', () => {
    const violations = validateVisualizationRequest(validRequest({ garments: { pieces: [] } }));
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatch(/no garment pieces/);
  });
});

describe('validateSketchPromptText', () => {
  it('flags gendered menswear language (D14)', () => {
    expect(validateSketchPromptText('Editorial menswear illustration.', false)).toHaveLength(1);
  });

  it('flags a skin-tone negative alongside an identity reference (D13)', () => {
    const prompt = 'IDENTITY REFERENCE — photo attached. Do not render olive skin — skin tone must be fair.';
    const violations = validateSketchPromptText(prompt, true);
    expect(violations.some((v) => v.includes('skin-tone negative'))).toBe(true);
  });

  it('flags a generic-appearance fragment alongside an identity reference', () => {
    const prompt = 'IDENTITY REFERENCE — photo attached. This is not a specific person\'s likeness.';
    const violations = validateSketchPromptText(prompt, true);
    expect(violations.some((v) => v.includes('generic-appearance'))).toBe(true);
  });

  it('flags a missing identity instruction when a reference is present', () => {
    const violations = validateSketchPromptText('A fashion illustration.', true);
    expect(violations.some((v) => v.includes('no identity instruction'))).toBe(true);
  });

  it('accepts a clean identity-backed prompt', () => {
    expect(
      validateSketchPromptText('IDENTITY REFERENCE — a photo of the real person is attached. Editorial fashion illustration.', true),
    ).toEqual([]);
  });
});

// ── Builder conformance: every active outfit-sketch builder satisfies the
// contract with an identity reference present AND absent. The briefs below
// are built by the real buildSubjectRenderingBrief with a skin tone set —
// the exact input that used to emit the contradicting skin-tone negative.
describe('sketch prompt builders — visualization contract conformance', () => {
  const briefWithIdentity = buildSubjectRenderingBrief({
    heightCm: 180,
    weightKg: 80,
    bodyType: 'average',
    gender: 'man',
    skinTone: 'medium',
    hairColor: 'brown',
    hasIdentityReference: true,
  }).block;
  const briefWithoutIdentity = buildSubjectRenderingBrief({
    heightCm: 180,
    weightKg: 80,
    bodyType: 'average',
    gender: 'man',
    skinTone: 'medium',
    hairColor: 'brown',
    hasIdentityReference: false,
  }).block;

  function fakeTierRecommendation(): TierRecommendationDto {
    return {
      tier: 'smart-casual',
      title: 'Navy layers',
      anchorItem: 'Navy blazer',
      keyPieces: [{ display_name: 'White shirt', metadata: { category: 'Shirt', color: 'White', formality: 'Smart Casual' } }],
      shoes: [{ display_name: 'Brown loafers', metadata: { category: 'Shoes', color: 'Brown', formality: 'Smart Casual' } }],
      accessories: [],
      fitNotes: [],
      whyItWorks: '',
      stylingDirection: '',
      detailNotes: [],
      sketchStatus: 'pending',
      sketchImageUrl: null,
      sketchStorageKey: null,
      sketchMimeType: null,
    } as unknown as TierRecommendationDto;
  }

  it.each([
    ['tier', () =>
      buildTierSketchPrompt({
        tierLabel: 'Smart Casual',
        anchorItemDescription: 'Navy single-breasted blazer',
        anchorAntiDrift: 'double-breasted blazer, peak lapels',
        subjectBrief: briefWithIdentity,
        hasIdentityReference: true,
        recommendation: fakeTierRecommendation(),
      })],
    ['closet-outfit', () =>
      buildClosetOutfitSketchPrompt({
        outfitTitle: 'Navy layers',
        items: [
          { title: 'Navy Blazer', category: 'Blazer', primaryColor: 'Navy' },
          { title: 'White Shirt', category: 'Shirt', primaryColor: 'White' },
        ],
        subjectBrief: briefWithIdentity,
        hasIdentityReference: true,
      })],
    ['trip-day', () =>
      buildTripDaySketchPrompt({
        destination: 'Paris',
        dayTitle: 'Day 1',
        climateLabel: 'Mild',
        pieces: ['Navy blazer', 'White shirt'],
        shoes: 'Brown loafers',
        accessories: [],
        subjectBrief: briefWithIdentity,
        hasIdentityReference: true,
      })],
  ])('%s sketch with an identity reference: identity instruction present, no contradictions', (_name, build) => {
    const prompt = build();
    expect(prompt).toContain('IDENTITY REFERENCE');
    expect(prompt).not.toContain('menswear');
    expect(prompt).not.toMatch(/Do not render [^.\n]*skin/i);
    expect(prompt).not.toContain('not a specific person');
    expect(validateSketchPromptText(prompt, true)).toEqual([]);
  });

  it.each([
    ['tier', () =>
      buildTierSketchPrompt({
        tierLabel: 'Smart Casual',
        anchorItemDescription: 'Navy single-breasted blazer',
        subjectBrief: briefWithoutIdentity,
        hasIdentityReference: false,
        recommendation: fakeTierRecommendation(),
      })],
    ['closet-outfit', () =>
      buildClosetOutfitSketchPrompt({
        outfitTitle: 'Navy layers',
        items: [{ title: 'Navy Blazer', category: 'Blazer', primaryColor: 'Navy' }],
        subjectBrief: briefWithoutIdentity,
        hasIdentityReference: false,
      })],
    ['trip-day', () =>
      buildTripDaySketchPrompt({
        destination: 'Paris',
        dayTitle: 'Day 1',
        climateLabel: 'Mild',
        pieces: ['Navy blazer'],
        shoes: 'Brown loafers',
        accessories: [],
        subjectBrief: briefWithoutIdentity,
        hasIdentityReference: false,
      })],
  ])('%s sketch without an identity reference: no identity instruction, no menswear', (_name, build) => {
    const prompt = build();
    expect(prompt).not.toContain('IDENTITY REFERENCE');
    expect(prompt).not.toContain('menswear');
    expect(validateSketchPromptText(prompt, false)).toEqual([]);
  });
});

describe('validateTorsoLayerCount — Item 1c layer ceiling', () => {
  it('a single top, or top + one layer, passes', () => {
    expect(validateTorsoLayerCount({ primaryTop: 'shirt' })).toBeNull();
    expect(
      validateTorsoLayerCount({ primaryTop: 'shirt', secondaryTop: 'blazer' }),
    ).toBeNull();
  });

  it('primary top + two layers (three torso pieces) passes — the ceiling', () => {
    expect(
      validateTorsoLayerCount({ primaryTop: 'shirt', secondaryTop: 'blazer', outerwear: 'overcoat' }),
    ).toBeNull();
    expect(
      validateTorsoLayerCount({ primaryTop: 'tee', thermalLayer: 'sweater', outerwear: 'coat' }),
    ).toBeNull();
  });

  it('four torso layers — the forced cold-weather business stack — is flagged', () => {
    const violation = validateTorsoLayerCount({
      primaryTop: 'shirt',
      secondaryTop: 'blazer',
      thermalLayer: 'sweater',
      outerwear: 'overcoat',
    });
    expect(violation).toContain('too many torso layers (4');
    expect(violation).toContain('primaryTop, secondaryTop, thermalLayer, outerwear');
  });

  it('null/undefined slots do not count as layers', () => {
    expect(
      validateTorsoLayerCount({ primaryTop: 'shirt', secondaryTop: null, thermalLayer: undefined }),
    ).toBeNull();
  });
});

describe('layer ceiling in the shared stylist rules (Item 1c)', () => {
  it('closet-outfits rule 7 states the ceiling: bottoms + one top, at most two more torso layers', () => {
    const prompt = buildClosetOutfitsChoiceSystemPrompt(1);
    expect(prompt).toContain('LAYER CEILING');
    expect(prompt).toContain('a complete outfit is bottoms + one top');
    expect(prompt).toContain('at most two additional torso layers');
    expect(prompt).toContain('at most three torso pieces in total');
  });

  it('the closet-only outfit framework states the same ceiling', () => {
    const instructions = buildGenerateOutfitsInstructions(['business'], 'male', true);
    expect(instructions).toContain('LAYER CEILING');
    expect(instructions).toContain('a complete outfit is bottoms + one top');
    expect(instructions).toContain('At most three torso pieces in total');
  });
});

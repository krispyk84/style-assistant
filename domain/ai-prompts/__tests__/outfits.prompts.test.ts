import { describe, expect, it } from 'vitest';

import type { GenerateOutfitsRequest, OutfitResponse } from '../../contracts/outfits.contracts';
import {
  buildGenerateOutfitsInstructions,
  buildGenerateOutfitsUserPrompt,
  buildRegenerateTierInstructions,
  buildRegenerateTierUserPrompt,
} from '../outfits.prompts';

// A real, on-device-reported issue: an outfit the stylist labelled "Smart
// Casual" was styled with a necktie, dress shirt, and dress shoes — reading
// as business attire. Root cause: the business tier had explicit shirt/
// footwear guidance; smart-casual had none in this generation path at all.
describe('buildGenerateOutfitsInstructions — smart-casual formality calibration', () => {
  it('explicitly discourages a necktie-and-dress-shirt combination for smart-casual', () => {
    const instructions = buildGenerateOutfitsInstructions(['smart-casual']);
    expect(instructions).toMatch(/smart-casual tier styling/i);
    expect(instructions).toContain('never a full dress-shirt-and-necktie combination');
  });

  it('instructs the model to judge formality holistically rather than by a single piece', () => {
    const instructions = buildGenerateOutfitsInstructions(['smart-casual']);
    expect(instructions).toMatch(/a sport jacket alone does not make an outfit businesswear/);
  });

  it('instructs the model never to alter the anchor to resolve a formality conflict', () => {
    const instructions = buildGenerateOutfitsInstructions(['smart-casual']);
    expect(instructions).toMatch(/anchor vs\. requested tier conflicts/i);
    expect(instructions).toContain('The anchor is fixed.');
  });

  it('includes the same calibration rules in the regenerate-tier path', () => {
    const instructions = buildRegenerateTierInstructions();
    expect(instructions).toMatch(/smart-casual tier styling/i);
    expect(instructions).toMatch(/anchor vs\. requested tier conflicts/i);
  });

  // D15: the stylist persona is part of the original request's inputs — a
  // regeneration that drops it silently changes who is styling the outfit.
  it('keeps the stylist persona in the regenerate-tier path when a stylistId is given', () => {
    const instructions = buildRegenerateTierInstructions('man', false, 'vittorio');
    expect(instructions).toContain('STYLIST PERSONA — VITTORIO');
  });

  it('adds no persona rules to the regenerate-tier path when no stylistId is given', () => {
    const instructions = buildRegenerateTierInstructions('man', false);
    expect(instructions).not.toContain('STYLIST PERSONA');
  });
});

// A real, on-device-reported issue: a generated look included both a
// "Blue dress shirt" and a "Navy turtleneck" as separate pieces — the
// sketch showed a shirt collar awkwardly visible above the turtleneck.
// Unlike the closetOnly-only TOP LAYERING COORDINATION rule (which only
// fires for a specific secondary-top/thermal-layer slot assignment), this
// rule must apply unconditionally, including the default free-invention
// path with no closetOnly flag.
describe('buildGenerateOutfitsInstructions — neck treatment conflict', () => {
  it('prohibits a dress shirt and a turtleneck as separate pieces in the same look', () => {
    const instructions = buildGenerateOutfitsInstructions(['smart-casual']);
    expect(instructions).toMatch(/neck treatment/i);
    expect(instructions).toContain('exactly ONE neck treatment');
  });

  it('applies even without closetOnly (the default free-invention path)', () => {
    const instructions = buildGenerateOutfitsInstructions(['business'], undefined, false);
    expect(instructions).toContain('exactly ONE neck treatment');
  });

  it('includes the same rule in the regenerate-tier path', () => {
    const instructions = buildRegenerateTierInstructions();
    expect(instructions).toContain('exactly ONE neck treatment');
  });
});

// #61: a photo-only anchor used to be listed as "No text description
// provided." — the model echoed that sentence back as the anchor wording and
// it was saved as if it were a real description. The prompt must never
// present placeholder prose as the anchor's description, while still telling
// the model a photo was supplied.
describe('anchor prompt lines — no placeholder description (#61)', () => {
  const PLACEHOLDER = 'No text description provided.';

  function generateRequest(overrides: Partial<GenerateOutfitsRequest>): GenerateOutfitsRequest {
    return {
      requestId: 'req-61',
      anchorItemDescription: '',
      photoPending: false,
      selectedTiers: ['casual'],
      ...overrides,
    };
  }

  function existingResponse(input: Partial<OutfitResponse['input']>): OutfitResponse {
    return {
      requestId: 'req-61',
      status: 'completed',
      provider: 'openai',
      generatedAt: '2026-12-14T00:00:00.000Z',
      input: {
        anchorItemDescription: '',
        anchorImageId: null,
        anchorImageUrl: null,
        photoPending: false,
        selectedTiers: ['casual'],
        ...input,
      },
      recommendations: [],
    } as unknown as OutfitResponse;
  }

  it('generate prompt: lists an empty/whitespace anchor without a placeholder, keeping the image signal', () => {
    const prompt = buildGenerateOutfitsUserPrompt(
      generateRequest({
        anchorItems: [
          { description: '', imageUrl: 'https://example.test/a.jpg' },
          { description: '   ', imageId: 'img-2' },
          { description: 'Navy wool overcoat' },
        ],
      }),
      null,
    );
    expect(prompt).not.toContain(PLACEHOLDER);
    expect(prompt).toContain('- anchorItem 1 | hasImage: true');
    expect(prompt).toContain('- anchorItem 2 | hasImage: true');
    expect(prompt).toContain('- anchorItem 3: Navy wool overcoat | hasImage: false');
  });

  it('generate prompt: legacy single-anchor request with no description and a photo', () => {
    const prompt = buildGenerateOutfitsUserPrompt(
      generateRequest({ anchorItemDescription: '  ', anchorImageUrl: 'https://example.test/a.jpg' }),
      null,
    );
    expect(prompt).not.toContain(PLACEHOLDER);
    expect(prompt).toContain('- anchorItem 1 | hasImage: true');
  });

  it('regenerate prompt: anchorItems with empty/whitespace descriptions carry no placeholder', () => {
    const prompt = buildRegenerateTierUserPrompt({
      profile: null,
      tier: 'casual',
      existing: existingResponse({
        anchorItems: [
          { description: '', imageUrl: 'https://example.test/a.jpg' },
          { description: ' \t ', imageId: 'img-2' },
        ],
      }),
    });
    expect(prompt).not.toContain(PLACEHOLDER);
    expect(prompt).toContain('- anchorItem 1 | hasImage: true');
    expect(prompt).toContain('- anchorItem 2 | hasImage: true');
  });

  it('regenerate prompt: legacy anchorItemDescription line is omitted when empty, hasAnchorImage kept', () => {
    const prompt = buildRegenerateTierUserPrompt({
      profile: null,
      tier: 'casual',
      existing: existingResponse({ anchorItemDescription: '   ', anchorImageId: 'img-1' }),
    });
    expect(prompt).not.toContain(PLACEHOLDER);
    expect(prompt).not.toContain('- anchorItemDescription:');
    expect(prompt).toContain('- hasAnchorImage: true');
  });

  it('regenerate prompt: a real legacy anchorItemDescription is still passed through', () => {
    const prompt = buildRegenerateTierUserPrompt({
      profile: null,
      tier: 'casual',
      existing: existingResponse({ anchorItemDescription: 'Brown suede loafers' }),
    });
    expect(prompt).toContain('- anchorItemDescription: Brown suede loafers');
    expect(prompt).toContain('- hasAnchorImage: false');
  });
});

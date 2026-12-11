import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

import {
  checkVisualizationRequest,
  checkClosetItemSketchReference,
  warnOnVisualizationViolations,
} from '../visualization-contract-check';
import type { VisualizationRequest } from '@/domain/ai-prompts/visualization-contract';

// ── What this file is ───────────────────────────────────────────────────────
//
// R4-W: pins the warn-and-continue contract of the visualization guard — a
// validator violation is logged as a console.warn and generation proceeds
// regardless. A validator false positive must never fail a user's sketch.

function validRequest(overrides: Partial<VisualizationRequest['identity']> = {}): VisualizationRequest {
  return {
    identity: {
      referenceImageUrl: 'data:image/jpeg;base64,AAAA',
      hasIdentityReference: true,
      subjectBrief: 'slim neutral fashion figure',
      ...overrides,
    },
    garments: {
      pieces: [{ description: 'Navy blazer', closetItemId: null }],
    },
    composition: { singleSubject: true, style: 'vesture-editorial-realism' },
    feature: 'outfit-sketch',
  };
}

const CLEAN_PROMPT =
  'IDENTITY REFERENCE — match the attached photo. Editorial fashion illustration of a navy blazer.';

let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  warnSpy.mockRestore();
});

describe('warnOnVisualizationViolations', () => {
  it('warns once per violation and returns normally', () => {
    warnOnVisualizationViolations(['first violation', 'second violation'], { service: 'test' });
    expect(warnSpy).toHaveBeenCalledTimes(2);
    expect(warnSpy.mock.calls[0]?.[1]).toMatchObject({ violation: 'first violation' });
  });

  it('warns nothing when there are no violations', () => {
    warnOnVisualizationViolations([], { service: 'test' });
    expect(warnSpy).not.toHaveBeenCalled();
  });
});

describe('checkVisualizationRequest — warn and continue', () => {
  it('a valid request warns nothing', () => {
    checkVisualizationRequest(validRequest(), CLEAN_PROMPT, { service: 'test' });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('a prompt containing a skin-tone negative with an identity reference warns (D13) and still returns normally', () => {
    const prompt =
      'IDENTITY REFERENCE — match the attached photo. Do not render pale skin tones on the figure.';
    // Returns normally (no throw) — the caller proceeds to generation.
    expect(() => checkVisualizationRequest(validRequest(), prompt, { service: 'test' })).not.toThrow();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]?.[1]).toMatchObject({ violation: expect.stringContaining('skin-tone negative') });
  });

  it('a reference image with an unattachable scheme warns (D11) and still returns normally', () => {
    const request = validRequest({ referenceImageUrl: 'file:///tmp/headshot.jpg' });
    expect(() => checkVisualizationRequest(request, CLEAN_PROMPT, { service: 'test' })).not.toThrow();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]?.[1]).toMatchObject({ violation: expect.stringContaining('data:') });
  });

  it('an identity reference with an empty subject brief warns (D15) and still returns normally', () => {
    const request = validRequest({ subjectBrief: '   ' });
    expect(() => checkVisualizationRequest(request, CLEAN_PROMPT, { service: 'test' })).not.toThrow();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]?.[1]).toMatchObject({ violation: expect.stringContaining('subject brief is empty') });
  });
});

describe('checkClosetItemSketchReference — warn and continue', () => {
  it('both refs attached warns nothing', () => {
    checkClosetItemSketchReference('Watercolor sketch of a navy suit set.', {
      expectedReferenceCount: 2,
      attachedReferenceImageUrls: ['data:image/jpeg;base64,AAAA', 'data:image/jpeg;base64,BBBB'],
      hasReferenceImages: true,
    }, { service: 'test' });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('a dropped garment reference warns (order-sensitive pair mapping) and still returns normally', () => {
    expect(() =>
      checkClosetItemSketchReference('Watercolor sketch of a navy suit set.', {
        expectedReferenceCount: 2,
        attachedReferenceImageUrls: ['data:image/jpeg;base64,AAAA'],
        hasReferenceImages: true,
      }, { service: 'test' }),
    ).not.toThrow();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]?.[1]).toMatchObject({ violation: expect.stringContaining('only 1 of 2') });
  });

  it('flag true with no refs attached warns, and flag false with refs attached warns', () => {
    checkClosetItemSketchReference('prompt', {
      expectedReferenceCount: 1,
      attachedReferenceImageUrls: [],
      hasReferenceImages: true,
    }, { service: 'test' });
    expect(warnSpy).toHaveBeenCalledTimes(2); // flag mismatch + dropped-ref count
    warnSpy.mockClear();

    checkClosetItemSketchReference('prompt', {
      expectedReferenceCount: 0,
      attachedReferenceImageUrls: ['data:image/jpeg;base64,AAAA'],
      hasReferenceImages: false,
    }, { service: 'test' });
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });
});

import { describe, expect, it } from 'vitest';

import { buildItemImageSlides, ITEM_HERO_DEFAULT_ASPECT, resolveItemHeroAspectRatio } from '../item-image-slides';

// Package 04 (#40, #34): the Item Detail carousel labels each image's
// provenance and keeps every stored source image accessible.
describe('buildItemImageSlides', () => {
  it('labels the illustration and the original reference, illustration first', () => {
    const slides = buildItemImageSlides({ sketchImageUrl: 'file:///sketch.jpg', uploadedImageUrl: 'https://cdn/retailer-page.png' });
    expect(slides.map((s) => [s.kind, s.label])).toEqual([
      ['illustration', 'Illustration'],
      ['original-reference', 'Original reference'],
    ]);
  });

  it('keeps the original reference URI exactly as stored (#34 source preserved, acceptance 9)', () => {
    const uploaded = 'https://cdn.example/uploads/tumi-retail-screenshot.png?v=1';
    const slides = buildItemImageSlides({ sketchImageUrl: null, uploadedImageUrl: uploaded });
    expect(slides).toEqual([{ uri: uploaded, kind: 'original-reference', label: 'Original reference' }]);
  });

  it('returns no slides for an item with no images', () => {
    expect(buildItemImageSlides({})).toEqual([]);
    expect(buildItemImageSlides(null)).toEqual([]);
  });

  it('cache-busts the illustration by updatedAt (stale-thumbnail-after-regeneration fix), but never the original reference', () => {
    const slides = buildItemImageSlides({
      sketchImageUrl: 'file:///sketch.jpg',
      uploadedImageUrl: 'https://cdn/retailer-page.png',
      updatedAt: '2026-12-14T00:00:00.000Z',
    });
    expect(slides[0]!.uri).toBe('file:///sketch.jpg?v=2026-12-14T00%3A00%3A00.000Z');
    expect(slides[1]!.uri).toBe('https://cdn/retailer-page.png');
  });

  it('leaves the illustration uri unsuffixed when the item has no updatedAt yet', () => {
    const slides = buildItemImageSlides({ sketchImageUrl: 'file:///sketch.jpg', uploadedImageUrl: null });
    expect(slides[0]!.uri).toBe('file:///sketch.jpg');
  });
});

describe('resolveItemHeroAspectRatio (#40 P2)', () => {
  it('gives a square image a square frame instead of a 3:4 frame with empty bands', () => {
    expect(resolveItemHeroAspectRatio(1024, 1024)).toBe(1);
  });

  it('keeps portrait garments at 3:4 and clamps anything taller or wider', () => {
    expect(resolveItemHeroAspectRatio(1024, 1536)).toBe(ITEM_HERO_DEFAULT_ASPECT);
    expect(resolveItemHeroAspectRatio(1536, 1024)).toBe(1);
    expect(resolveItemHeroAspectRatio(900, 1100)).toBeCloseTo(900 / 1100);
  });

  it('falls back to 3:4 before the image has reported its size', () => {
    expect(resolveItemHeroAspectRatio(undefined, undefined)).toBe(ITEM_HERO_DEFAULT_ASPECT);
    expect(resolveItemHeroAspectRatio(0, 100)).toBe(ITEM_HERO_DEFAULT_ASPECT);
  });
});

import { describe, expect, it } from 'vitest';

import { getWardrobeStylingFields, wardrobeItemHasPersonalFit } from '../wardrobe-field-groups';

describe('getWardrobeStylingFields', () => {
  it('shows every styling field for an ordinary garment', () => {
    const fields = getWardrobeStylingFields('Trousers', 'Slim chino');
    expect(fields).toEqual(['colorFamily', 'formality', 'weight', 'pattern', 'season', 'silhouette']);
  });

  it('drops silhouette, weight and formality for a watch — but keeps color/pattern/season', () => {
    const fields = getWardrobeStylingFields('Watch', 'Dress watch');
    expect(fields).not.toContain('silhouette');
    expect(fields).not.toContain('weight');
    expect(fields).not.toContain('formality');
    expect(fields).not.toContain('pattern');
    expect(fields).toContain('colorFamily');
    expect(fields).toContain('season');
  });

  it('drops silhouette for a bag, but keeps weight, formality and pattern', () => {
    const fields = getWardrobeStylingFields('Bag', 'Leather tote');
    expect(fields).not.toContain('silhouette');
    expect(fields).toContain('weight');
    expect(fields).toContain('formality');
    expect(fields).toContain('pattern');
  });

  it('adds lensShape and frameColor only for sunglasses', () => {
    const sunglasses = getWardrobeStylingFields('Sunglasses', 'Aviators');
    expect(sunglasses).toContain('lensShape');
    expect(sunglasses).toContain('frameColor');

    const shirt = getWardrobeStylingFields('Shirt', 'Dress shirt');
    expect(shirt).not.toContain('lensShape');
    expect(shirt).not.toContain('frameColor');
  });

  it('falls back to showing every field when the category cannot be classified', () => {
    const fields = getWardrobeStylingFields('', '');
    expect(fields).toEqual(['colorFamily', 'formality', 'weight', 'pattern', 'season', 'silhouette']);
  });
});

describe('wardrobeItemHasPersonalFit', () => {
  it('is true for an ordinary garment', () => {
    expect(wardrobeItemHasPersonalFit('Jacket', 'Sport coat')).toBe(true);
  });

  it('is false for a bag, a watch, and sunglasses', () => {
    expect(wardrobeItemHasPersonalFit('Bag', 'Leather tote')).toBe(false);
    expect(wardrobeItemHasPersonalFit('Watch', 'Dress watch')).toBe(false);
    expect(wardrobeItemHasPersonalFit('Sunglasses', 'Aviators')).toBe(false);
  });

  it('defaults true when the category cannot be classified', () => {
    expect(wardrobeItemHasPersonalFit('', '')).toBe(true);
  });
});

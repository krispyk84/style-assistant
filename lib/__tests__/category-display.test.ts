import { describe, expect, it } from 'vitest';

import { pluralizeCategoryLabel } from '@/lib/category-display';

// Project Swiss Package 05 — #28: plural display headings for stored
// singular categories. Presentation only; conservative with labels that
// already read plural or are mass nouns.

describe('pluralizeCategoryLabel', () => {
  it('pluralizes regular singular categories', () => {
    expect(pluralizeCategoryLabel('Bag')).toBe('Bags');
    expect(pluralizeCategoryLabel('Coat')).toBe('Coats');
    expect(pluralizeCategoryLabel('Blazer')).toBe('Blazers');
    expect(pluralizeCategoryLabel('Tie')).toBe('Ties');
    expect(pluralizeCategoryLabel('Polo')).toBe('Polos');
  });

  it('handles -ch/-sh/-x/-ss, consonant-y and the irregular scarf', () => {
    expect(pluralizeCategoryLabel('Watch')).toBe('Watches');
    expect(pluralizeCategoryLabel('Dress')).toBe('Dresses');
    expect(pluralizeCategoryLabel('Accessory')).toBe('Accessories');
    expect(pluralizeCategoryLabel('Jersey')).toBe('Jerseys');
    expect(pluralizeCategoryLabel('Scarf')).toBe('Scarves');
  });

  it('leaves labels that already read plural unchanged', () => {
    for (const label of ['Shoes', 'Trousers', 'Jeans', 'Shorts', 'Sneakers', 'Socks', 'Sunglasses', 'Loafers', 'Boots', 'Accessories']) {
      expect(pluralizeCategoryLabel(label)).toBe(label);
    }
  });

  it('leaves mass nouns unchanged', () => {
    for (const label of ['Knitwear', 'Outerwear', 'Footwear', 'Other', 'Denim', 'Jewelry']) {
      expect(pluralizeCategoryLabel(label)).toBe(label);
    }
  });

  it('inflects only the last word of a multi-word or hyphenated label', () => {
    expect(pluralizeCategoryLabel('Sport coat')).toBe('Sport coats');
    expect(pluralizeCategoryLabel('T-Shirt')).toBe('T-Shirts');
    expect(pluralizeCategoryLabel('Dress shirt')).toBe('Dress shirts');
  });

  it('keeps an all-caps label all caps, and leaves empty or non-alphabetic labels alone', () => {
    expect(pluralizeCategoryLabel('BAG')).toBe('BAGS');
    expect(pluralizeCategoryLabel('')).toBe('');
    expect(pluralizeCategoryLabel('2024')).toBe('2024');
  });
});

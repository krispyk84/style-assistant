import { describe, expect, it } from 'vitest';

import { colorRepeatsColorFamily, isOneSizeValue, shouldShowSizeInView } from '@/components/closet/wardrobe/wardrobe-field-groups';

// Project Swiss Package 05 — #41: the pure rules behind Item Detail's
// read-only metadata presentation. Display decisions only; nothing here
// writes data.

describe('isOneSizeValue', () => {
  it('recognises one-size markers in their common forms', () => {
    for (const v of ['One Size', 'one size', 'ONE SIZE', 'OS', 'O/S', 'One size fits all', 'OSFA', 'N/A', '  one   size ']) {
      expect(isOneSizeValue(v)).toBe(true);
    }
  });

  it('does not treat a real size as one-size', () => {
    for (const v of ['M', '32', '15 in', '42R', '', null, undefined]) {
      expect(isOneSizeValue(v)).toBe(false);
    }
  });
});

describe('shouldShowSizeInView', () => {
  it('hides empty sizes everywhere', () => {
    expect(shouldShowSizeInView('Blazer', '', '')).toBe(false);
    expect(shouldShowSizeInView('Blazer', '', '   ')).toBe(false);
  });

  it('hides one-size on categories with no personal fit', () => {
    expect(shouldShowSizeInView('Bag', 'Duffel', 'One Size')).toBe(false);
    expect(shouldShowSizeInView('Watch', '', 'OS')).toBe(false);
  });

  it('keeps real sizes on accessories and one-size on fitted garments', () => {
    expect(shouldShowSizeInView('Bag', 'Laptop bag', '15 in')).toBe(true);
    expect(shouldShowSizeInView('Sweater', '', 'One size')).toBe(true);
    expect(shouldShowSizeInView('Blazer', '', '42R')).toBe(true);
  });
});

describe('colorRepeatsColorFamily', () => {
  it('is true only when the free-text colour equals the family', () => {
    expect(colorRepeatsColorFamily('Navy', 'navy')).toBe(true);
    expect(colorRepeatsColorFamily(' navy ', 'navy')).toBe(true);
    expect(colorRepeatsColorFamily('Gray', 'grey')).toBe(true);
  });

  it('is false for a more specific colour or a missing side', () => {
    expect(colorRepeatsColorFamily('Midnight navy', 'navy')).toBe(false);
    expect(colorRepeatsColorFamily('Ecru', 'white')).toBe(false);
    expect(colorRepeatsColorFamily('', 'navy')).toBe(false);
    expect(colorRepeatsColorFamily('Navy', undefined)).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';

import { brandSearchKeys, displayBrand, normalizeBrandKey } from '@/lib/brand-display';
import { searchClosetItems } from '@/lib/closet-search';
import type { ClosetItem } from '@/types/closet';

// Project Swiss Package 05 — the code side of #36 (via #41, plan 5.3/5.5):
// brand display and search tolerate the known "Speir & Mackay" misspelling
// and "&" / "and" / spacing variants, without modifying stored data
// (correcting the stored record is DCR-01, not authorized here).

describe('displayBrand', () => {
  it('maps the known misspelling to the canonical brand for display', () => {
    expect(displayBrand('Speir & Mackay')).toBe('Spier & Mackay');
    expect(displayBrand('speir and mackay')).toBe('Spier & Mackay');
    expect(displayBrand('  Spier   &  Mackay ')).toBe('Spier & Mackay');
  });

  it('leaves unknown brands exactly as stored apart from whitespace', () => {
    expect(displayBrand('COS')).toBe('COS');
    expect(displayBrand('rag & bone')).toBe('rag & bone');
    expect(displayBrand('  Acne   Studios ')).toBe('Acne Studios');
    expect(displayBrand(null)).toBe('');
    expect(displayBrand(undefined)).toBe('');
  });

  it('never mutates its input', () => {
    const item = { brand: 'Speir & Mackay' };
    displayBrand(item.brand);
    expect(item.brand).toBe('Speir & Mackay');
  });
});

describe('normalizeBrandKey / brandSearchKeys', () => {
  it('reads & as and and drops punctuation, case, spacing and diacritics', () => {
    expect(normalizeBrandKey('Spier & Mackay')).toBe('spierandmackay');
    expect(normalizeBrandKey('Spier and Mackay')).toBe('spierandmackay');
    expect(normalizeBrandKey('Hermès')).toBe('hermes');
  });

  it('adds the canonical key for a known variant', () => {
    expect(brandSearchKeys('Speir & Mackay')).toEqual(['speirandmackay', 'spierandmackay']);
    expect(brandSearchKeys('COS')).toEqual(['cos']);
    expect(brandSearchKeys('')).toEqual([]);
  });
});

function item(id: string, title: string, brand: string | null): ClosetItem {
  return { id, title, brand } as unknown as ClosetItem;
}

describe('searchClosetItems — brand tolerance', () => {
  const closet = [
    item('coat', 'Navy sport coat', 'Speir & Mackay'),
    item('chinos', 'Stone chinos', 'COS'),
    item('duffel', 'Mason duffel', 'TUMI'),
  ];

  it('finds a piece stored under the misspelling by the correct spelling', () => {
    expect(searchClosetItems(closet, 'spier').map((i) => i.id)).toEqual(['coat']);
    expect(searchClosetItems(closet, 'Spier & Mackay').map((i) => i.id)).toEqual(['coat']);
    expect(searchClosetItems(closet, 'spier and mackay').map((i) => i.id)).toEqual(['coat']);
  });

  it('still finds it by the stored spelling', () => {
    expect(searchClosetItems(closet, 'speir').map((i) => i.id)).toEqual(['coat']);
  });

  it('keeps ordinary title and brand matching unchanged', () => {
    expect(searchClosetItems(closet, 'mason duffel').map((i) => i.id)).toEqual(['duffel']);
    expect(searchClosetItems(closet, 'cos').map((i) => i.id)).toEqual(['chinos']);
    expect(searchClosetItems(closet, 'navy coat').map((i) => i.id)).toEqual(['coat']);
    expect(searchClosetItems(closet, 'zzz')).toEqual([]);
    expect(searchClosetItems(closet, '   ')).toEqual([]);
  });
});

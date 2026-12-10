import { describe, expect, it } from 'vitest';

import {
  auditFieldsForCategory,
  filledAuditFields,
  hasAuditableFields,
  isValidAuditValue,
  sanitizeAuditSuggestion,
} from '../closet-audit';

// Item 2 P1 — the wardrobe audit's pure rules: which fields apply to
// which garment group, and what counts as a valid suggestion. A wrong
// structured subtype is worse than a missing one (the matcher trusts
// it), so validation is strict: the group must apply AND the value must
// be in the closed vocabulary.

describe('auditFieldsForCategory', () => {
  it('a coat gets all five fields — length is the overcoat-vs-bomber discriminator', () => {
    expect(auditFieldsForCategory('Coat', '')).toEqual([
      'structuredSubtype', 'length', 'layeringRole', 'closure', 'collar',
    ]);
  });

  it('footwear gets subtype + closure only — no length, no layering role, no collar', () => {
    expect(auditFieldsForCategory('Boots', '')).toEqual(['structuredSubtype', 'closure']);
  });

  it('a blazer gets all five (subtype, length, layering role, closure, collar/lapel)', () => {
    expect(auditFieldsForCategory('Blazer', '')).toEqual([
      'structuredSubtype', 'length', 'layeringRole', 'closure', 'collar',
    ]);
  });

  it('a knit sweater gets subtype, layering role and collar — no length, no closure', () => {
    expect(auditFieldsForCategory('Knitwear', '')).toEqual(['structuredSubtype', 'layeringRole', 'collar']);
  });

  it('trousers get subtype, length and closure — no layering role, no collar', () => {
    expect(auditFieldsForCategory('Trousers', '')).toEqual(['structuredSubtype', 'length', 'closure']);
  });

  it('an unclassifiable category gets all five fields (no group to rule any out)', () => {
    expect(auditFieldsForCategory('Mystery', '')).toEqual([
      'length', 'structuredSubtype', 'layeringRole', 'closure', 'collar',
    ]);
  });
});

describe('isValidAuditValue', () => {
  it('accepts the Dec 9 bad-match discriminators: chelsea/chukka/desert for boots, overcoat/bomber for coats, chino/cargo for trousers', () => {
    expect(isValidAuditValue('structuredSubtype', 'chelsea', 'Boots', '')).toBe(true);
    expect(isValidAuditValue('structuredSubtype', 'chukka', 'Boots', '')).toBe(true);
    expect(isValidAuditValue('structuredSubtype', 'desert', 'Boots', '')).toBe(true);
    expect(isValidAuditValue('structuredSubtype', 'overcoat', 'Coat', '')).toBe(true);
    expect(isValidAuditValue('structuredSubtype', 'bomber', 'Coat', '')).toBe(true);
    expect(isValidAuditValue('structuredSubtype', 'chino', 'Trousers', '')).toBe(true);
    expect(isValidAuditValue('structuredSubtype', 'cargo', 'Trousers', '')).toBe(true);
  });

  it('rejects a subtype from the wrong group — a chelsea is not a coat, a chino is not a boot', () => {
    expect(isValidAuditValue('structuredSubtype', 'chelsea', 'Coat', '')).toBe(false);
    expect(isValidAuditValue('structuredSubtype', 'chino', 'Boots', '')).toBe(false);
    expect(isValidAuditValue('structuredSubtype', 'overcoat', 'Trousers', '')).toBe(false);
  });

  it('rejects a nonsense value even when the group applies — the vocabulary is closed', () => {
    expect(isValidAuditValue('length', 'banana', 'Coat', '')).toBe(false);
    expect(isValidAuditValue('closure', 'velcro-magic', 'Boots', '')).toBe(false);
    expect(isValidAuditValue('collar', 'ruffled', 'Blazer', '')).toBe(false);
    expect(isValidAuditValue('layeringRole', 'everywhere', 'Knitwear', '')).toBe(false);
  });

  it('rejects a field the group does not have — no collar on boots, no length on a sweater', () => {
    expect(isValidAuditValue('collar', 'crew-neck', 'Boots', '')).toBe(false);
    expect(isValidAuditValue('length', 'knee', 'Knitwear', '')).toBe(false);
    expect(isValidAuditValue('closure', 'zip', 'Knitwear', '')).toBe(false);
  });

  it('accepts slip-on vs lace-up — the Chelsea/chukka discriminator — for boots', () => {
    expect(isValidAuditValue('closure', 'slip-on', 'Boots', '')).toBe(true);
    expect(isValidAuditValue('closure', 'lace-up', 'Boots', '')).toBe(true);
  });
});

describe('sanitizeAuditSuggestion', () => {
  it('keeps valid values and drops invalid ones — never coerces', () => {
    const clean = sanitizeAuditSuggestion(
      {
        structuredSubtype: 'chelsea',
        closure: 'slip-on',
        collar: 'notch-lapel', // boots have no collar — dropped
        length: 'knee', // boots have no length — dropped
      },
      'Boots',
      '',
    );
    expect(clean).toEqual({
      length: null,
      structuredSubtype: 'chelsea',
      layeringRole: null,
      closure: 'slip-on',
      collar: null,
    });
  });

  it('returns all-null when nothing in the suggestion is valid for the group', () => {
    const clean = sanitizeAuditSuggestion(
      { structuredSubtype: 'overcoat', length: 'knee' },
      'Boots',
      '',
    );
    expect(clean).toEqual({
      length: null,
      structuredSubtype: null,
      layeringRole: null,
      closure: null,
      collar: null,
    });
    expect(hasAuditableFields(clean)).toBe(false);
  });

  it('keeps a full valid coat suggestion intact', () => {
    const clean = sanitizeAuditSuggestion(
      {
        structuredSubtype: 'overcoat',
        length: 'knee',
        layeringRole: 'outer',
        closure: 'button',
        collar: 'notch-lapel',
      },
      'Coat',
      '',
    );
    expect(clean.structuredSubtype).toBe('overcoat');
    expect(clean.length).toBe('knee');
    expect(clean.layeringRole).toBe('outer');
    expect(clean.closure).toBe('button');
    expect(clean.collar).toBe('notch-lapel');
    expect(hasAuditableFields(clean)).toBe(true);
    expect(filledAuditFields(clean)).toEqual(['length', 'structuredSubtype', 'layeringRole', 'closure', 'collar']);
  });
});

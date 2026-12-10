import { describe, expect, it } from 'vitest';

import { buildGenerationStatusLine } from '@/lib/generation-status-line';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// The full-screen generation loader renders exactly ONE operational status
// line (components/ui/generation-loader.tsx). This helper owns the
// wording — including the rule that a single look never shows a count,
// so "1 of 1" can never appear — so both loader call sites
// (GenerateOutfitsScreen, MultiLookResults) can never drift apart.

describe('buildGenerationStatusLine', () => {
  it('a single look reads "Curating your look." — never a count', () => {
    expect(buildGenerationStatusLine({ totalLooks: 1 })).toBe('Curating your look.');
    expect(buildGenerationStatusLine({ totalLooks: 1 })).not.toContain('1 of 1');
    expect(buildGenerationStatusLine({ totalLooks: 1, currentLook: 1 })).toBe('Curating your look.');
  });

  it('a non-positive total is treated as a single look', () => {
    expect(buildGenerationStatusLine({ totalLooks: 0 })).toBe('Curating your look.');
    expect(buildGenerationStatusLine({ totalLooks: -2 })).toBe('Curating your look.');
  });

  it('several looks read "Curating look N of M." for the look in progress', () => {
    expect(buildGenerationStatusLine({ totalLooks: 3 })).toBe('Curating look 1 of 3.');
    expect(buildGenerationStatusLine({ totalLooks: 3, currentLook: 2 })).toBe('Curating look 2 of 3.');
    expect(buildGenerationStatusLine({ totalLooks: 3, currentLook: 3 })).toBe('Curating look 3 of 3.');
  });

  it('clamps the current look into [1, total] so progress can never read out of range', () => {
    expect(buildGenerationStatusLine({ totalLooks: 3, currentLook: 0 })).toBe('Curating look 1 of 3.');
    expect(buildGenerationStatusLine({ totalLooks: 3, currentLook: -1 })).toBe('Curating look 1 of 3.');
    expect(buildGenerationStatusLine({ totalLooks: 3, currentLook: 9 })).toBe('Curating look 3 of 3.');
  });

  it('variations generation has its own line, never a count', () => {
    expect(buildGenerationStatusLine({ totalLooks: 3, variationsLoading: true })).toBe(
      'Swapping in a few pieces.',
    );
    expect(buildGenerationStatusLine({ totalLooks: 1, variationsLoading: true })).toBe(
      'Swapping in a few pieces.',
    );
  });
});

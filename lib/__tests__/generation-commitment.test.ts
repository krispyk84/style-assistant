import { describe, expect, it } from 'vitest';

import {
  GENERATION_DEFAULT_LOOK_COUNT,
  GENERATION_LOOK_COUNT_OPTIONS,
  STYLE_A_PIECE_MAX_LOOKS,
  buildGenerationSummary,
  describeGenerationTrigger,
  describeMissingGenerationInput,
  evaluateGenerationTriggers,
  lookCountOptionsUpTo,
  requiresGenerationConfirmation,
  resolveClosetSourcing,
} from '@/lib/generation-commitment';

// D01 (Project Swiss Package 02, #47) with Karim's O-1 policy, Dec 14, 2026:
// confirm ONLY when T1 (looks above the default of 3), T2 (closet-only off)
// or T3 (regenerates over a saved look) applies.

describe('D01 triggers — individually', () => {
  it('no trigger: 3 looks, closet-only on, not a regeneration → no confirmation', () => {
    const request = { lookCount: 3, closetOnly: true, regeneratesSavedLook: false };
    expect(evaluateGenerationTriggers(request)).toEqual([]);
    expect(requiresGenerationConfirmation(request)).toBe(false);
  });

  it('no trigger at 1 look either', () => {
    expect(requiresGenerationConfirmation({ lookCount: 1, closetOnly: true })).toBe(false);
  });

  it('T1 fires only ABOVE the default of 3', () => {
    expect(GENERATION_DEFAULT_LOOK_COUNT).toBe(3);
    expect(evaluateGenerationTriggers({ lookCount: 3, closetOnly: true })).toEqual([]);
    expect(evaluateGenerationTriggers({ lookCount: 4, closetOnly: true })).toEqual(['look-count-above-default']);
    expect(evaluateGenerationTriggers({ lookCount: 5, closetOnly: true })).toEqual(['look-count-above-default']);
  });

  it('T2 fires when closet-only is off', () => {
    expect(evaluateGenerationTriggers({ lookCount: 1, closetOnly: false })).toEqual(['closet-only-off']);
  });

  it('T3 fires when the request regenerates over a saved look', () => {
    expect(evaluateGenerationTriggers({ lookCount: 1, closetOnly: true, regeneratesSavedLook: true })).toEqual(['regenerates-saved-look']);
  });
});

describe('D01 triggers — combined', () => {
  it('T1 + T2', () => {
    expect(evaluateGenerationTriggers({ lookCount: 5, closetOnly: false })).toEqual(['look-count-above-default', 'closet-only-off']);
  });

  it('T2 + T3', () => {
    expect(evaluateGenerationTriggers({ lookCount: 2, closetOnly: false, regeneratesSavedLook: true })).toEqual(['closet-only-off', 'regenerates-saved-look']);
  });

  it('T1 + T3', () => {
    expect(evaluateGenerationTriggers({ lookCount: 5, closetOnly: true, regeneratesSavedLook: true })).toEqual(['look-count-above-default', 'regenerates-saved-look']);
  });

  it('all three', () => {
    const request = { lookCount: 5, closetOnly: false, regeneratesSavedLook: true };
    expect(evaluateGenerationTriggers(request)).toEqual(['look-count-above-default', 'closet-only-off', 'regenerates-saved-look']);
    expect(requiresGenerationConfirmation(request)).toBe(true);
  });
});

describe('D01 copy — no invented precision', () => {
  const allCopy = [
    describeGenerationTrigger('look-count-above-default'),
    describeGenerationTrigger('closet-only-off'),
    describeGenerationTrigger('regenerates-saved-look'),
    buildGenerationSummary({ mode: 'style-a-piece', lookCount: 3, closetOnly: false, startingPieceCount: 2 }),
    buildGenerationSummary({ mode: 'ask-a-stylist', lookCount: 3, closetOnly: true, startingPieceCount: 1, stylistName: 'Alessandra' }),
    buildGenerationSummary({ mode: 'build-from-closet', lookCount: 5, closetOnly: true }),
  ];

  it('never mentions tokens, money or cost', () => {
    for (const line of allCopy) {
      expect(line).not.toMatch(/token|\$|€|£|cost|credit|price/i);
    }
  });

  it('every line is a sentence ending in a period', () => {
    for (const line of allCopy) expect(line.trim().endsWith('.')).toBe(true);
  });
});

describe('buildGenerationSummary — what + how many, from the pending request', () => {
  it('Style a piece', () => {
    expect(buildGenerationSummary({ mode: 'style-a-piece', lookCount: 1, closetOnly: true, startingPieceCount: 1 })).toBe(
      '1 look around your starting piece. Only pieces you own.',
    );
    expect(buildGenerationSummary({ mode: 'style-a-piece', lookCount: 3, closetOnly: false, startingPieceCount: 2 })).toBe(
      "3 looks around your starting pieces. May include pieces you don't own.",
    );
  });

  it('Ask a stylist names the stylist, or falls back to "Your stylist"', () => {
    expect(buildGenerationSummary({ mode: 'ask-a-stylist', lookCount: 3, closetOnly: true, startingPieceCount: 1, stylistName: 'Vittorio' })).toBe(
      'Vittorio styles 3 looks around your starting piece. Only pieces you own.',
    );
    expect(buildGenerationSummary({ mode: 'ask-a-stylist', lookCount: 3, closetOnly: false, startingPieceCount: 1, stylistName: null })).toBe(
      "Your stylist styles 3 looks around your starting piece. May include pieces you don't own.",
    );
  });

  it('Build from closet', () => {
    expect(buildGenerationSummary({ mode: 'build-from-closet', lookCount: 5, closetOnly: true })).toBe('5 looks, using only pieces you own.');
  });
});

describe('describeMissingGenerationInput (#53 cross-reference)', () => {
  it('names each missing prerequisite', () => {
    expect(describeMissingGenerationInput({ hasStartingPiece: false })).toBe('Add a starting piece to continue.');
    expect(describeMissingGenerationInput({ hasStartingPiece: true, hasFormality: false })).toBe('Choose a formality to continue.');
    expect(describeMissingGenerationInput({ hasStartingPiece: false, hasFormality: false })).toBe(
      'Add a starting piece and choose a formality to continue.',
    );
  });

  it('returns null when nothing is missing', () => {
    expect(describeMissingGenerationInput({ hasStartingPiece: true, hasFormality: true })).toBeNull();
    expect(describeMissingGenerationInput({ hasStartingPiece: true })).toBeNull();
  });
});

describe('describeMissingGenerationInput — Ask a stylist prerequisites (Package 03, #53b)', () => {
  it('names a missing stylist or brief exactly', () => {
    expect(describeMissingGenerationInput({ hasStartingPiece: true, hasStylist: false, hasBrief: true })).toBe('Choose a stylist to continue.');
    expect(describeMissingGenerationInput({ hasStartingPiece: true, hasStylist: true, hasBrief: false })).toBe(
      'Tell your stylist what you need to continue.',
    );
  });

  it('lists every missing required input in form order', () => {
    expect(describeMissingGenerationInput({ hasStartingPiece: false, hasStylist: false, hasBrief: false })).toBe(
      'Add a starting piece, choose a stylist and tell your stylist what you need to continue.',
    );
  });

  it('returns null once every required input is present', () => {
    expect(describeMissingGenerationInput({ hasStartingPiece: true, hasStylist: true, hasBrief: true })).toBeNull();
  });
});

describe('look-count policy (D02, #51)', () => {
  it('the structured choices are 1/3/5 and the default is one of them', () => {
    expect([...GENERATION_LOOK_COUNT_OPTIONS]).toEqual([1, 3, 5]);
    expect(GENERATION_LOOK_COUNT_OPTIONS).toContain(GENERATION_DEFAULT_LOOK_COUNT);
  });

  it('a mode offers only the subset its generation path supports', () => {
    expect(lookCountOptionsUpTo(5)).toEqual([1, 3, 5]);
    expect(lookCountOptionsUpTo(STYLE_A_PIECE_MAX_LOOKS)).toEqual([1, 3]);
  });

  it("Style a piece's ceiling still includes the default", () => {
    expect(STYLE_A_PIECE_MAX_LOOKS).toBeGreaterThanOrEqual(GENERATION_DEFAULT_LOOK_COUNT);
  });
});

describe('resolveClosetSourcing (D03, #52) — never silent', () => {
  it('ready closet: the switch is shown and carries the state', () => {
    expect(resolveClosetSourcing({ requestedClosetOnly: true, closetLoaded: true, closetReady: true })).toEqual({
      effectiveClosetOnly: true,
      showToggle: true,
      note: null,
    });
    expect(resolveClosetSourcing({ requestedClosetOnly: false, closetLoaded: true, closetReady: true }).effectiveClosetOnly).toBe(false);
  });

  it('closet below readiness: closet-only is effectively off and that is stated', () => {
    const state = resolveClosetSourcing({
      requestedClosetOnly: true,
      closetLoaded: true,
      closetReady: false,
      readinessShortfall: '2 more bottoms',
    });
    expect(state.effectiveClosetOnly).toBe(false);
    expect(state.showToggle).toBe(false);
    expect(state.note).toBe("Your closet is still small, so looks may include pieces you don't own. Add 2 more bottoms to style from your closet only.");
  });

  it('closet below readiness with no shortfall detail still states the sourcing', () => {
    const state = resolveClosetSourcing({ requestedClosetOnly: false, closetLoaded: true, closetReady: false });
    expect(state.note).toBe("Your closet is still small, so looks may include pieces you don't own.");
  });

  it('while the closet is loading nothing is claimed yet', () => {
    expect(resolveClosetSourcing({ requestedClosetOnly: true, closetLoaded: false, closetReady: false })).toEqual({
      effectiveClosetOnly: true,
      showToggle: false,
      note: null,
    });
  });
});

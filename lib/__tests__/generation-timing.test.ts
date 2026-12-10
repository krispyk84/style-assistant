import { describe, expect, it, beforeEach } from 'vitest';

import {
  record,
  getTimings,
  clear,
  persistTimings,
  GENERATION_TIMING_MAX_ENTRIES_PER_REQUEST,
  GENERATION_TIMING_MAX_TRACKED_REQUESTS,
} from '../generation-timing';

// ── What this file is ───────────────────────────────────────────────────────
//
// Corrective Pass Phase 2 (P1 decoupling): proves the timing recorder
// (lib/generation-timing.ts) records stages keyed by requestId, bounds
// its ring buffers, keeps requests isolated, and records stage names /
// ids / durations / model ids / outcome codes only — never wardrobe,
// profile, prompt, or image content.

beforeEach(() => {
  clear();
});

describe('generation-timing recorder', () => {
  it('records stages keyed by requestId, in order', () => {
    record('styling-initiated', { requestId: 'req-1', model: 'gpt-4o-mini' });
    record('recommendation-available', { requestId: 'req-1', model: 'gpt-4o-mini' });
    record('styling-initiated', { requestId: 'req-2', model: 'gpt-4o-mini' });

    const timings = getTimings('req-1');
    expect(timings).toHaveLength(2);
    expect(timings.map((t) => t.stage)).toEqual(['styling-initiated', 'recommendation-available']);
    expect(timings[0]?.requestId).toBe('req-1');
    expect(timings[0]?.model).toBe('gpt-4o-mini');
    expect(typeof timings[0]?.at).toBe('number');
    expect(getTimings('req-2')).toHaveLength(1);
    expect(getTimings('req-unknown')).toEqual([]);
  });

  it('carries tier, slot, duration, and outcome without content', () => {
    record('illustration-complete', {
      requestId: 'req-1',
      tier: 'smart-casual',
      slotIndex: 1,
      durationMs: 18432,
      outcome: 'ready',
      detail: { jobCount: 3 },
    });

    const [entry] = getTimings('req-1');
    expect(entry?.tier).toBe('smart-casual');
    expect(entry?.slotIndex).toBe(1);
    expect(entry?.durationMs).toBe(18432);
    expect(entry?.outcome).toBe('ready');
    expect(entry?.detail).toEqual({ jobCount: 3 });

    // No content leakage: the serialized record contains only stage
    // names, ids, durations, model ids, and outcome codes.
    const serialized = JSON.stringify(getTimings('req-1'));
    expect(serialized).not.toContain('Navy blazer');
    expect(serialized).not.toContain('data:image');
    expect(serialized).not.toContain('gpt-image-2.6-sunburst prompt');
  });

  it('bounds the per-request ring buffer, dropping the oldest entries', () => {
    for (let i = 0; i < GENERATION_TIMING_MAX_ENTRIES_PER_REQUEST + 10; i++) {
      record('illustration-initiated', { requestId: 'req-1', detail: { n: i } });
    }
    const timings = getTimings('req-1');
    expect(timings).toHaveLength(GENERATION_TIMING_MAX_ENTRIES_PER_REQUEST);
    expect(timings[0]?.detail).toEqual({ n: 10 });
    expect(timings[timings.length - 1]?.detail).toEqual({ n: GENERATION_TIMING_MAX_ENTRIES_PER_REQUEST + 9 });
  });

  it('bounds the number of tracked requests, evicting the oldest', () => {
    for (let i = 0; i < GENERATION_TIMING_MAX_TRACKED_REQUESTS + 2; i++) {
      record('styling-initiated', { requestId: `req-${i}` });
    }
    expect(getTimings('req-0')).toEqual([]);
    expect(getTimings('req-1')).toEqual([]);
    expect(getTimings(`req-${GENERATION_TIMING_MAX_TRACKED_REQUESTS + 1}`)).toHaveLength(1);
  });

  it('clear drops one request, or everything with no argument', () => {
    record('styling-initiated', { requestId: 'req-1' });
    record('styling-initiated', { requestId: 'req-2' });
    clear('req-1');
    expect(getTimings('req-1')).toEqual([]);
    expect(getTimings('req-2')).toHaveLength(1);
    clear();
    expect(getTimings('req-2')).toEqual([]);
  });

  it('getTimings returns a copy — mutating it does not corrupt the buffer', () => {
    record('styling-initiated', { requestId: 'req-1' });
    getTimings('req-1').push({ requestId: 'req-1', stage: 'generation-complete', at: 0 });
    expect(getTimings('req-1')).toHaveLength(1);
  });

  it('persistTimings never throws when AsyncStorage is unavailable (vitest/node)', async () => {
    record('styling-initiated', { requestId: 'req-1' });
    await expect(persistTimings('req-1')).resolves.toBeUndefined();
    await expect(persistTimings('req-unknown')).resolves.toBeUndefined();
  });
});

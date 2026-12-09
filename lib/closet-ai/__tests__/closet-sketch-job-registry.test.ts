import { describe, expect, it } from 'vitest';

import {
  getSketchJob,
  getSketchJobState,
  getSketchJobMeta,
  registerPendingSketchJob,
  resolveSketchJob,
  setSketchJobState,
  cancelSketchJob,
} from '../closet-sketch-job-registry';

describe('closet-sketch-job-registry', () => {
  it('returns null for an unknown job id', () => {
    expect(getSketchJob('unknown-job')).toBeNull();
  });

  it('a registered job starts pending', () => {
    registerPendingSketchJob('job-a');
    expect(getSketchJob('job-a')).toEqual({ sketchStatus: 'pending', sketchImageUrl: null });
  });

  it('resolving a job updates what getSketchJob returns', () => {
    registerPendingSketchJob('job-b');
    resolveSketchJob('job-b', { sketchStatus: 'ready', sketchImageUrl: 'file:///sketch.png' });
    expect(getSketchJob('job-b')).toEqual({ sketchStatus: 'ready', sketchImageUrl: 'file:///sketch.png' });
  });

  it('resolveSketchJob can register a job directly without a prior pending registration', () => {
    resolveSketchJob('job-c', { sketchStatus: 'failed', sketchImageUrl: null, sketchErrorMessage: 'rate limited' });
    expect(getSketchJob('job-c')).toEqual({ sketchStatus: 'failed', sketchImageUrl: null, sketchErrorMessage: 'rate limited' });
  });
});

describe('closet-sketch-job-registry — illustration states (P1 decoupling)', () => {
  it('a registered job starts Queued with its outfit identity attached', () => {
    registerPendingSketchJob('job-state-a', { requestId: 'req-1', tier: 'smart-casual', variantIndex: 0 });
    expect(getSketchJobState('job-state-a')).toBe('queued');
    expect(getSketchJobMeta('job-state-a')).toEqual({ requestId: 'req-1', tier: 'smart-casual', variantIndex: 0 });
    expect(getSketchJobState('unknown-job')).toBeNull();
    expect(getSketchJobMeta('unknown-job')).toBeNull();
  });

  it('resolving a job moves it to Ready / Failed', () => {
    registerPendingSketchJob('job-state-b');
    setSketchJobState('job-state-b', 'generating');
    expect(getSketchJobState('job-state-b')).toBe('generating');
    resolveSketchJob('job-state-b', { sketchStatus: 'ready', sketchImageUrl: 'file:///sketch.png' });
    expect(getSketchJobState('job-state-b')).toBe('ready');

    registerPendingSketchJob('job-state-c');
    resolveSketchJob('job-state-c', { sketchStatus: 'failed', sketchImageUrl: null });
    expect(getSketchJobState('job-state-c')).toBe('failed');
  });

  it('cancel marks a queued/generating job Cancelled, never a terminal one', () => {
    registerPendingSketchJob('job-cancel-a');
    expect(cancelSketchJob('job-cancel-a')).toBe(true);
    expect(getSketchJobState('job-cancel-a')).toBe('cancelled');
    expect(cancelSketchJob('job-cancel-a')).toBe(false);

    registerPendingSketchJob('job-cancel-b');
    resolveSketchJob('job-cancel-b', { sketchStatus: 'ready', sketchImageUrl: 'file:///sketch.png' });
    expect(cancelSketchJob('job-cancel-b')).toBe(false);
    expect(getSketchJobState('job-cancel-b')).toBe('ready');

    expect(cancelSketchJob('unknown-job')).toBe(false);
  });

  it('setSketchJobState is a no-op for unknown jobs', () => {
    expect(() => setSketchJobState('unknown-job', 'generating')).not.toThrow();
    expect(getSketchJobState('unknown-job')).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';

import { getSketchJob, registerPendingSketchJob, resolveSketchJob } from '../closet-sketch-job-registry';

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

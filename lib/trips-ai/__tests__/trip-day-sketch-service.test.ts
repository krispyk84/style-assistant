import { describe, expect, it, vi, beforeEach } from 'vitest';

import { getSketchJob, getSketchJobState } from '@/lib/closet-ai/closet-sketch-job-registry';
import { startDaySketchLocally, getDaySketchStatusLocally } from '../trip-day-sketch-service';

// ── What this file is ───────────────────────────────────────────────────────
//
// Corrective Pass Phase 2 (P1 decoupling): proves startDaySketchLocally
// returns its jobId IMMEDIATELY with status 'pending' and runs the image
// call fire-and-forget — it used to await the whole generation before
// returning, blocking the caller's loading state for the full image call
// even though the poll contract (getDaySketchStatusLocally) was already
// in place. The job is also mirrored into the shared sketch-job registry
// under the same state vocabulary.

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void; reject: (error: unknown) => void };

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const generateImageMock = vi.hoisted(() => vi.fn());
const resolveModelConfigMock = vi.hoisted(() => vi.fn());
const saveImageBase64Mock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/ai/openai-client', () => ({
  openAiClient: { generateImage: generateImageMock },
}));

vi.mock('@/lib/ai/model-config', () => ({
  resolveModelConfig: resolveModelConfigMock,
}));

vi.mock('@/lib/images/local-image-store', () => ({
  saveImageBase64: saveImageBase64Mock,
  imageUriFor: (path: string) => `file:///${path}`,
}));

function params() {
  return {
    destination: 'Paris',
    dayTitle: 'Arrival day',
    climateLabel: 'Mild, 18°C',
    pieces: ['Navy blazer', 'White Oxford shirt', 'Charcoal trousers'],
    shoes: 'Brown leather loafers',
    accessories: ['Leather belt'],
    bag: null,
    subjectBrief: 'slim neutral fashion figure',
    headshotDataUrl: null,
  };
}

beforeEach(() => {
  generateImageMock.mockReset();
  resolveModelConfigMock.mockReset();
  saveImageBase64Mock.mockReset();
  resolveModelConfigMock.mockResolvedValue({
    outfitSketchModel: 'gpt-image-2.6-sunburst',
    outfitSketchQuality: 'high',
    imageModelFallbacks: [],
  });
  saveImageBase64Mock.mockResolvedValue({
    imagePath: 'tier-sketch/trip-day.jpg',
    thumbnailPath: 'tier-sketch/trip-day-thumb.jpg',
    mimeType: 'image/jpeg',
  });
});

describe('startDaySketchLocally — progressive delivery (P1 decoupling)', () => {
  it('returns the jobId immediately with status pending while the image is still generating', async () => {
    const dImage = deferred<{ base64: string; mimeType: string }>();
    generateImageMock.mockReturnValue(dImage.promise);

    const jobId = await startDaySketchLocally(params());
    expect(jobId).toMatch(/^trip-sketch-/);
    expect(getDaySketchStatusLocally(jobId)).toEqual({ sketchStatus: 'pending', sketchImageUrl: null });
    // Mirrored into the shared registry under the same vocabulary.
    expect(getSketchJob(jobId)).toEqual({ sketchStatus: 'pending', sketchImageUrl: null });
    expect(getSketchJobState(jobId)).toBe('queued');
    expect(generateImageMock).toHaveBeenCalledTimes(1);

    dImage.resolve({ base64: 'aGVsbG8=', mimeType: 'image/jpeg' });
    await vi.waitFor(() => expect(getDaySketchStatusLocally(jobId).sketchStatus).toBe('ready'));
    expect(getDaySketchStatusLocally(jobId)).toEqual({
      sketchStatus: 'ready',
      sketchImageUrl: 'file:///tier-sketch/trip-day.jpg',
    });
    expect(getSketchJob(jobId)?.sketchStatus).toBe('ready');
  });

  it('a failed image call resolves the job as failed (never hangs pending)', async () => {
    const dImage = deferred<{ base64: string; mimeType: string }>();
    generateImageMock.mockReturnValue(dImage.promise);

    const jobId = await startDaySketchLocally(params());
    dImage.reject(new Error('image model unavailable'));
    await vi.waitFor(() => expect(getDaySketchStatusLocally(jobId).sketchStatus).toBe('failed'));
    expect(getDaySketchStatusLocally(jobId)).toEqual({ sketchStatus: 'failed', sketchImageUrl: null });
    expect(getSketchJobState(jobId)).toBe('failed');
  });

  it('an unknown jobId reads as failed (unchanged contract)', () => {
    expect(getDaySketchStatusLocally('trip-sketch-nope')).toEqual({ sketchStatus: 'failed', sketchImageUrl: null });
  });
});

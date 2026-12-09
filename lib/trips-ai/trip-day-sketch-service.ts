// On-device port of the sketch half of backend/src/modules/trips/trips.service.ts
// (startDaySketchJob/generateDaySketch/getDaySketchStatus), as part of the
// local-first migration's Trips phase.
//
// The backend's job/poll pattern exists only for Render's ephemeral
// filesystem and shared-process concurrency limits, neither applicable
// on-device — same reasoning as every other *-sketch-service.ts in this
// migration. Unlike Create a Look's tier sketches (generated inline as part
// of one synchronous generation call), trip day sketches are a genuinely
// separate step on the frontend's own contract (startDaySketch returns a
// jobId, a separate getDaySketchStatus(jobId) polls for the result — see
// useTripSketchPolling.ts) — preserved here via an in-memory job map rather
// than collapsing the two calls into one, so the existing frontend contract
// needs no changes. startDaySketchLocally does the full generation
// synchronously before returning; the jobId it returns already points at a
// resolved ('ready' or 'failed') entry, so the first poll tick resolves
// immediately. Jobs are session-lived only (never persisted) — once a day's
// sketch is ready, its url is folded into the day object and saved via the
// normal trip-outfits-storage/saved-trips path, which is the only durable
// copy that matters.

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { checkVisualizationRequest } from '@/lib/ai/visualization-contract-check';
import { saveImageBase64, imageUriFor } from '@/lib/images/local-image-store';
import { buildTripDaySketchPrompt } from '@/domain/ai-prompts/trips.prompts';

type SketchJobState =
  | { status: 'pending' }
  | { status: 'ready'; imagePath: string }
  | { status: 'failed' };

const jobs = new Map<string, SketchJobState>();

let jobCounter = 0;
function createJobId(): string {
  jobCounter += 1;
  return `trip-sketch-${Date.now()}-${jobCounter}`;
}

export type StartDaySketchParams = {
  destination: string;
  dayTitle: string;
  climateLabel: string;
  pieces: string[];
  shoes: string;
  accessories: string[];
  bag?: string | null;
  subjectBrief: string;
  /** The user's own saved identity-reference photo, already resolved to a data: URI by the caller — see closet-outfit-sketch-service.ts's identical resolution pattern. */
  headshotDataUrl?: string | null;
};

export async function startDaySketchLocally(params: StartDaySketchParams, onUsage?: OnUsage): Promise<string> {
  const jobId = createJobId();
  jobs.set(jobId, { status: 'pending' });

  try {
    const prompt = buildTripDaySketchPrompt({
      destination: params.destination,
      dayTitle: params.dayTitle,
      climateLabel: params.climateLabel,
      pieces: params.pieces,
      shoes: params.shoes,
      accessories: params.accessories,
      bag: params.bag,
      subjectBrief: params.subjectBrief,
      hasIdentityReference: Boolean(params.headshotDataUrl),
    });

    // R4-W: visualization-contract wiring — validate the built request
    // (shape + prompt text) before the image call. Warn-and-continue only:
    // a validator false positive must never fail a user's sketch, so any
    // violation is logged and generation proceeds. Covers trip-day
    // regeneration and day variants (their sketches funnel through here).
    // Trip slots carry no closet ids, so closetItemId stays null.
    checkVisualizationRequest(
      {
        identity: {
          referenceImageUrl: params.headshotDataUrl ?? null,
          hasIdentityReference: Boolean(params.headshotDataUrl),
          subjectBrief: params.subjectBrief,
        },
        garments: {
          pieces: [
            ...params.pieces.map((description) => ({ description, closetItemId: null })),
            { description: params.shoes, closetItemId: null },
            ...params.accessories.map((description) => ({ description, closetItemId: null })),
            ...(params.bag ? [{ description: params.bag, closetItemId: null }] : []),
          ],
        },
        composition: { singleSubject: true, style: 'vesture-editorial-realism' },
        feature: 'trip-sketch',
      },
      prompt,
      { service: 'trip-day-sketch', jobId },
    );

    const modelConfig = await resolveModelConfig();
    const generatedImage = await openAiClient.generateImage({
      prompt,
      model: modelConfig.outfitSketchModel,
      fallbackModels: modelConfig.imageModelFallbacks,
      size: '1024x1536',
      quality: modelConfig.outfitSketchQuality,
      outputFormat: 'jpeg',
      feature: 'trip-sketch',
      styleRefImageUrls: params.headshotDataUrl ? [params.headshotDataUrl] : undefined,
      logContext: { jobId },
      onUsage,
    });

    // 'tier-sketch' is the existing storage bucket for full-outfit
    // illustrations (lib/images/image-paths.ts's ImageCategory union) —
    // trip days are the same kind of asset, no need for a dedicated category.
    const saved = await saveImageBase64('tier-sketch', jobId, generatedImage.base64, generatedImage.mimeType);
    jobs.set(jobId, { status: 'ready', imagePath: saved.imagePath });
  } catch (error) {
    console.error('[trip-day-sketch] sketch generation failed', { jobId, error });
    jobs.set(jobId, { status: 'failed' });
  }

  return jobId;
}

export function getDaySketchStatusLocally(jobId: string): { sketchStatus: 'pending' | 'ready' | 'failed'; sketchImageUrl: string | null } {
  const job = jobs.get(jobId);
  if (!job) return { sketchStatus: 'failed', sketchImageUrl: null };
  if (job.status === 'ready') return { sketchStatus: 'ready', sketchImageUrl: imageUriFor(job.imagePath) };
  return { sketchStatus: job.status, sketchImageUrl: null };
}

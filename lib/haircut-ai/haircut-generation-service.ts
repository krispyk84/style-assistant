// On-device port of backend/src/modules/haircut/haircut.service.ts, as
// part of the local-first migration's Haircut phase. The one real
// capability swap: generateOption/generateAngleOption use OpenAI's
// /v1/images/edits (openAiClient.editImage) with input_fidelity:'high'
// instead of Gemini's image-editing client -- see lib/ai/openai-client.ts's
// editImage for why this is a genuine, purpose-built OpenAI capability for
// "edit a real photo, preserve identity," not a workaround. generateGuide
// was already OpenAI on both platforms.
//
// Deliberately simplified vs. the backend: no retryStuckAngleShots sweep
// (same reasoning as every other sketch domain in this migration -- that
// existed to recover from a 24/7 server's restarts; a single device
// doesn't accumulate orphaned rows the same way).

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';
import { imageUriFor, saveImageBase64 } from '@/lib/images/local-image-store';
import { runWithConcurrencyLimit } from '@/domain/shared/concurrency-limit';
import {
  HAIRCUT_ANGLES,
  INITIAL_BATCH_SIZE,
  MORE_BATCH_SIZE,
  buildHaircutEditPrompt,
  buildHaircutAngleEditPrompt,
  buildHaircutGuideSystemPrompt,
  buildHaircutGuideUserPrompt,
  type HaircutAngle,
  type HaircutStyle,
} from '@/domain/ai-prompts/haircut.prompts';
import { haircutGuideResponseSchema, HAIRCUT_GUIDE_JSON_SCHEMA } from '@/domain/haircut/haircut.schemas';
import { resolveModelConfig } from '@/lib/ai/model-config';
import { getProfile } from '@/lib/db/repositories/profiles.repository';
import {
  createHaircutSession,
  createHaircutOptions,
  getHaircutSession,
  updateHaircutOption,
  saveHaircutSession,
  unsaveHaircutSession,
  listSavedHaircutSessions,
  findUnsavedHaircutSessionIdsBeyondLimit,
  deleteHaircutSessionsByIds,
  type HaircutOptionRow,
} from '@/lib/db/repositories/haircut-sessions.repository';
import type { FashionGender } from '@/lib/db/repositories/haircut-trend-profiles.repository';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';
import { resolveActiveHaircutStylesLocally } from './resolve-active-styles';
import { randomUuid } from '@/lib/uuid';

const GENERATION_CONCURRENCY = 3;

// Each unsaved session carries up to ~20 option rows with real images —
// deliberately smaller than other history-retention limits in this app.
export const HAIRCUT_SESSION_RETENTION_LIMIT = 10;

function fashionGenderForProfile(profile: { gender?: string | null } | null | undefined): FashionGender {
  return profile?.gender === 'woman' ? 'womenswear' : 'menswear';
}

function mapOption(option: HaircutOptionRow) {
  return {
    id: option.id,
    styleKey: option.styleKey,
    styleLabel: option.styleLabel,
    styleSummary: option.styleSummary,
    status: option.status as 'pending' | 'ready' | 'failed',
    imageUrl: option.imagePath ? imageUriFor(option.imagePath) : null,
    errorMessage: option.errorMessage,
  };
}

function deriveSessionStatus(options: { status: string }[]): 'generating' | 'ready' {
  return options.every((option) => option.status === 'ready' || option.status === 'failed') ? 'ready' : 'generating';
}

async function generateOption(optionId: string, headshotUri: string, style: HaircutStyle, database: AnyVestureDb, onUsage?: OnUsage) {
  try {
    const modelConfig = await resolveModelConfig();
    const image = await openAiClient.editImage({
      prompt: buildHaircutEditPrompt(style),
      imageUri: headshotUri,
      model: modelConfig.outfitSketchModel,
      fallbackModels: modelConfig.imageModelFallbacks,
      size: '1024x1536',
      quality: 'high',
      outputFormat: 'jpeg',
      inputFidelity: 'high',
      feature: 'haircut-generation',
      logContext: { optionId, styleKey: style.key },
      onUsage,
    });
    const saved = await saveImageBase64('haircut-option', optionId, image.base64, image.mimeType);
    await updateHaircutOption(optionId, { status: 'ready', imagePath: saved.imagePath, imageMimeType: image.mimeType }, database);
  } catch (error) {
    console.error('[haircut] option generation failed', { optionId, styleKey: style.key, error });
    await updateHaircutOption(optionId, { status: 'failed', errorMessage: error instanceof Error ? error.message : 'Unknown error.' }, database);
  }
}

async function generateAngleOption(optionId: string, haircutUri: string, style: HaircutStyle, angle: HaircutAngle, database: AnyVestureDb, onUsage?: OnUsage) {
  try {
    const modelConfig = await resolveModelConfig();
    const image = await openAiClient.editImage({
      prompt: buildHaircutAngleEditPrompt(style, angle),
      imageUri: haircutUri,
      model: modelConfig.outfitSketchModel,
      fallbackModels: modelConfig.imageModelFallbacks,
      size: '1024x1536',
      quality: 'high',
      outputFormat: 'jpeg',
      inputFidelity: 'high',
      feature: 'haircut-generation',
      logContext: { optionId, styleKey: style.key, angle },
      onUsage,
    });
    const saved = await saveImageBase64('haircut-option', optionId, image.base64, image.mimeType);
    await updateHaircutOption(optionId, { status: 'ready', imagePath: saved.imagePath, imageMimeType: image.mimeType }, database);
  } catch (error) {
    console.error('[haircut] angle shot generation failed', { optionId, styleKey: style.key, angle, error });
    await updateHaircutOption(optionId, { status: 'failed', errorMessage: error instanceof Error ? error.message : 'Unknown error.' }, database);
  }
}

export async function pruneUnsavedHaircutSessionsLocally(database: AnyVestureDb, keep: number = HAIRCUT_SESSION_RETENTION_LIMIT): Promise<number> {
  const staleIds = await findUnsavedHaircutSessionIdsBeyondLimit(keep, database);
  if (staleIds.length === 0) return 0;
  return deleteHaircutSessionsByIds(staleIds, database);
}

export async function createHaircutSessionLocally(
  payload: { headshotImageUrl: string; hemisphere?: string; region?: string },
  database: AnyVestureDb,
  onUsage?: OnUsage,
) {
  const headshotUri = imageUriFor(payload.headshotImageUrl);
  const profile = await getProfile(database);
  const fashionGender = fashionGenderForProfile(profile);
  const activeStyles = await resolveActiveHaircutStylesLocally(payload.hemisphere, fashionGender, database);

  const session = await createHaircutSession(
    { id: randomUuid(), headshotImagePath: payload.headshotImageUrl, hemisphere: payload.hemisphere ?? null, region: payload.region ?? null, fashionGender },
    database,
  );
  const options = await createHaircutOptions(session.id, activeStyles.slice(0, INITIAL_BATCH_SIZE), database);

  runWithConcurrencyLimit(options, GENERATION_CONCURRENCY, (option) => {
    const style: HaircutStyle = { key: option.styleKey, label: option.styleLabel, summary: option.styleSummary };
    return generateOption(option.id, headshotUri, style, database, onUsage);
  }).catch((error) => console.error('[haircut] option batch generation failed', { sessionId: session.id, error }));

  pruneUnsavedHaircutSessionsLocally(database).catch((error) => console.error('[haircut] session prune failed', error));

  return { sessionId: session.id, status: 'generating' as const, options: options.map(mapOption) };
}

export async function getHaircutSessionLocally(id: string, database: AnyVestureDb) {
  const session = await getHaircutSession(id, database);
  if (!session) throw new Error('Haircut session not found.');
  return { sessionId: session.id, status: deriveSessionStatus(session.options), options: session.options.map(mapOption) };
}

export async function addMoreHaircutOptionsLocally(id: string, database: AnyVestureDb, onUsage?: OnUsage) {
  const session = await getHaircutSession(id, database);
  if (!session) throw new Error('Haircut session not found.');

  const fashionGender = (session.fashionGender as FashionGender | null) ?? fashionGenderForProfile(await getProfile(database));
  const activeStyles = await resolveActiveHaircutStylesLocally(session.hemisphere, fashionGender, database);
  const usedKeys = new Set(session.options.map((option) => option.styleKey));
  const nextStyles = activeStyles.filter((style) => !usedKeys.has(style.key)).slice(0, MORE_BATCH_SIZE);
  if (nextStyles.length === 0) {
    throw new Error('No more haircut styles left to try for this photo.');
  }

  const headshotUri = imageUriFor(session.headshotImagePath);
  const newOptions = await createHaircutOptions(id, nextStyles, database);

  runWithConcurrencyLimit(newOptions, GENERATION_CONCURRENCY, (option) => {
    const style: HaircutStyle = { key: option.styleKey, label: option.styleLabel, summary: option.styleSummary };
    return generateOption(option.id, headshotUri, style, database, onUsage);
  }).catch((error) => console.error('[haircut] "see more" option batch generation failed', { sessionId: id, error }));

  return { sessionId: id, status: 'generating' as const, options: [...session.options, ...newOptions].map(mapOption) };
}

export async function generateHaircutAngleShotsLocally(id: string, optionId: string, database: AnyVestureDb, onUsage?: OnUsage) {
  const session = await getHaircutSession(id, database);
  if (!session) throw new Error('Haircut session not found.');

  const chosen = session.options.find((option) => option.id === optionId);
  if (!chosen || chosen.status !== 'ready' || !chosen.imagePath) {
    throw new Error('That haircut is not ready yet.');
  }

  const haircutUri = imageUriFor(chosen.imagePath);
  const style: HaircutStyle = { key: chosen.styleKey, label: chosen.styleLabel, summary: chosen.styleSummary };
  const angleStyles: HaircutStyle[] = HAIRCUT_ANGLES.map(({ angle, label }) => ({ key: `${chosen.styleKey}::${angle}`, label, summary: chosen.styleSummary }));

  const angleOptions = await createHaircutOptions(id, angleStyles, database);

  runWithConcurrencyLimit(angleOptions, GENERATION_CONCURRENCY, (option, index) => {
    const angle = HAIRCUT_ANGLES[index]!.angle;
    return generateAngleOption(option.id, haircutUri, style, angle, database, onUsage);
  }).catch((error) => console.error('[haircut] angle-shot batch generation failed', { sessionId: id, optionId, error }));

  const mappedAngles = angleOptions.map(mapOption);
  return {
    sessionId: id,
    front: mapOption(chosen),
    top: mappedAngles[0]!,
    side: mappedAngles[1]!,
    back: mappedAngles[2]!,
  };
}

export async function generateHaircutGuideLocally(payload: { styleLabel: string; styleSummary: string }, onUsage?: OnUsage) {
  const modelConfig = await resolveModelConfig();
  return openAiClient.createStructuredResponse({
    schema: haircutGuideResponseSchema,
    jsonSchema: HAIRCUT_GUIDE_JSON_SCHEMA,
    instructions: buildHaircutGuideSystemPrompt(),
    userContent: [{ type: 'input_text' as const, text: buildHaircutGuideUserPrompt({ label: payload.styleLabel, summary: payload.styleSummary }) }],
    model: modelConfig.textModel,
    feature: 'haircut-generation',
    onUsage,
  });
}

export async function saveHaircutSessionLocally(id: string, payload: { optionId: string; guide: object }, database: AnyVestureDb) {
  const session = await getHaircutSession(id, database);
  if (!session) throw new Error('Haircut session not found.');

  const chosen = session.options.find((option) => option.id === payload.optionId);
  if (!chosen || chosen.status !== 'ready') {
    throw new Error('That haircut is not ready yet.');
  }

  await saveHaircutSession(id, { chosenOptionId: payload.optionId, guideData: payload.guide }, database);
  return { sessionId: id, saved: true as const };
}

export async function unsaveHaircutSessionLocally(id: string, database: AnyVestureDb) {
  await unsaveHaircutSession(id, database);
  return { sessionId: id, saved: false as const };
}

export async function listSavedHaircutSessionsLocally(database: AnyVestureDb) {
  const sessions = await listSavedHaircutSessions(database);
  return sessions.flatMap((session) => {
    const chosen = session.options.find((option) => option.id === session.chosenOptionId);
    if (!chosen || !session.guideData || !session.savedAt) return [];

    const angleFor = (angle: HaircutAngle) => {
      const option = session.options.find((o) => o.styleKey === `${chosen.styleKey}::${angle}`);
      return option ? mapOption(option) : null;
    };
    const top = angleFor('top');
    const side = angleFor('side');
    const back = angleFor('back');

    return [{
      sessionId: session.id,
      styleLabel: chosen.styleLabel,
      savedAt: session.savedAt.toISOString(),
      option: mapOption(chosen),
      angleShots: top && side && back ? { top, side, back } : null,
      guide: session.guideData as { theLook: string; whatToAskFor: string[]; cutDetails: string[]; stylingTips: string[]; whatToAvoid: string[]; maintenance: string; products: string[] },
    }];
  });
}

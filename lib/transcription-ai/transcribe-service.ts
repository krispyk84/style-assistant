// On-device port of backend/src/modules/stylist-brief/stylist-brief.service.ts,
// as part of the local-first migration's final Utilities phase. Stateless --
// the recording is transcribed and the result returned; audio is never
// persisted on-device either, matching the backend's own "don't persist
// raw audio" invariant.

import { openAiClient } from '@/lib/ai/openai-client';
import type { OnUsage } from '@/lib/ai/openai-client';

export async function transcribeAudioLocally(
  audio: { uri: string; fileName: string; mimeType: string },
  onUsage?: OnUsage,
): Promise<string> {
  const result = await openAiClient.transcribeAudio({
    audioUri: audio.uri,
    fileName: audio.fileName,
    mimeType: audio.mimeType,
    feature: 'stylist-brief-transcription',
    onUsage,
  });
  return result.text;
}

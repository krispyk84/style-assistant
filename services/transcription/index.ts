import { canUseRealApi } from '@/lib/api/api-client';
import { mockTranscriptionService } from '@/services/transcription/mock-transcription-service';
import type { TranscriptionService } from '@/services/transcription/transcription-service';

export type { RecordedAudioAsset, TranscribeAudioResponse } from './transcription-service';

// Backend removed (no server-side code) -- local-first is the only real
// implementation now (on-device Whisper, no network call). The require()
// stays runtime-only (never a top-level import): the local-first module
// transitively imports native modules vitest's transform cannot parse, so
// any test that imports this module unmocked needs the catch below to
// resolve to something vitest CAN load -- the mock service. In the real
// app this require() always succeeds and the catch is never reached.
function resolveTranscriptionService(): TranscriptionService {
  if (!canUseRealApi()) return mockTranscriptionService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/transcription/local-first-transcription-service').localFirstTranscriptionService;
  } catch {
    return mockTranscriptionService;
  }
}

export const transcriptionService: TranscriptionService = resolveTranscriptionService();

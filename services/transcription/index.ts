import { canUseRealApi } from '@/lib/api/api-client';
import { apiTranscriptionService } from '@/services/transcription/api-transcription-service';
import { mockTranscriptionService } from '@/services/transcription/mock-transcription-service';
import type { TranscriptionService } from '@/services/transcription/transcription-service';

export type { RecordedAudioAsset, TranscribeAudioResponse } from './transcription-service';

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import.
function resolveTranscriptionService(): TranscriptionService {
  if (!canUseRealApi()) return mockTranscriptionService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/transcription/local-first-transcription-service').localFirstTranscriptionService;
  } catch {
    return apiTranscriptionService;
  }
}

export const transcriptionService: TranscriptionService = resolveTranscriptionService();

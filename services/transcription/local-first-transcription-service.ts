import { recordAiUsage } from '@/lib/ai/usage-tracker';
import { transcribeAudioLocally } from '@/lib/transcription-ai/transcribe-service';
import type { TranscriptionService, TranscribeAudioResponse } from '@/services/transcription/transcription-service';
import type { ApiResponse } from '@/types/api';

export const localFirstTranscriptionService: TranscriptionService = {
  async transcribeAudio(audio): Promise<ApiResponse<TranscribeAudioResponse>> {
    try {
      const text = await transcribeAudioLocally(audio, recordAiUsage);
      return { success: true, data: { text }, error: null };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: { code: 'TRANSCRIPTION_FAILED', message: error instanceof Error ? error.message : 'Could not transcribe this recording.' },
      };
    }
  },
};

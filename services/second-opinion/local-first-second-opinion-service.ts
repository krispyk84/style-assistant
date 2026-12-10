import { db } from '@/lib/db/client';
import { recordAiUsage } from '@/lib/ai/usage-tracker';
import { getSecondOpinionLocally } from '@/lib/second-opinion-ai/second-opinion-service';
import type { SecondOpinionService } from '@/services/second-opinion/second-opinion-service';
import type { ApiResponse, SecondOpinionResponse } from '@/types/api';

export const localFirstSecondOpinionService: SecondOpinionService = {
  async getOpinion(request): Promise<ApiResponse<SecondOpinionResponse>> {
    try {
      const result = await getSecondOpinionLocally(request, db, recordAiUsage);
      return { success: true, data: result, error: null };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: { code: 'SECOND_OPINION_FAILED', message: error instanceof Error ? error.message : 'Failed to get a second opinion.' },
      };
    }
  },
};

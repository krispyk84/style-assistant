import { db } from '@/lib/db/client';
import { recordAiUsage } from '@/lib/ai/usage-tracker';
import { evaluateClosetFitCheckLocally } from '@/lib/closet-fit-check-ai/closet-fit-check-service';
import type { ClosetFitCheckService } from '@/services/closet-fit-check/closet-fit-check-service';
import type { ApiResponse, ClosetFitCheckResponse } from '@/types/api';

export const localFirstClosetFitCheckService: ClosetFitCheckService = {
  async evaluate(request): Promise<ApiResponse<ClosetFitCheckResponse>> {
    try {
      const result = await evaluateClosetFitCheckLocally(
        {
          uploadedImageUrl: request.uploadedImageUrl,
          notes: request.notes?.trim() || undefined,
          trendiness: request.trendiness,
        },
        db,
        recordAiUsage,
      );
      return { success: true, data: result, error: null };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: { code: 'CLOSET_FIT_CHECK_FAILED', message: error instanceof Error ? error.message : 'Failed to evaluate this piece.' },
      };
    }
  },
};

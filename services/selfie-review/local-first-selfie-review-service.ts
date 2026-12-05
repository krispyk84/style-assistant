import { db } from '@/lib/db/client';
import { recordAiUsage } from '@/lib/ai/usage-tracker';
import { analyzeSelfieLocally } from '@/lib/selfie-review-ai/selfie-review-service';
import type { SelfieReviewService } from '@/services/selfie-review/selfie-review-service';
import type { ApiResponse, SelfieReviewResponse } from '@/types/api';

export const localFirstSelfieReviewService: SelfieReviewService = {
  async analyzeSelfie(request): Promise<ApiResponse<SelfieReviewResponse>> {
    try {
      const result = await analyzeSelfieLocally(
        {
          imageUrl: request.uploadedImage?.publicUrl ?? request.image.uri,
          imageFilename: (request.uploadedImage?.originalFilename ?? request.image.fileName) ?? undefined,
          tier: request.tier,
          outfitTitle: request.outfitTitle,
          anchorItemDescription: request.anchorItemDescription,
        },
        db,
        recordAiUsage,
      );
      return { success: true, data: result, error: null };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: { code: 'SELFIE_REVIEW_FAILED', message: error instanceof Error ? error.message : 'Failed to review this selfie.' },
      };
    }
  },
};

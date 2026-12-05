import { db } from '@/lib/db/client';
import { recordAiUsage } from '@/lib/ai/usage-tracker';
import { analyzePieceLocally } from '@/lib/compatibility-ai/compatibility-service';
import type { CompatibilityService } from '@/services/compatibility/compatibility-service';
import type { ApiResponse, CompatibilityCheckResponse } from '@/types/api';

export const localFirstCompatibilityService: CompatibilityService = {
  async analyzePiece(request): Promise<ApiResponse<CompatibilityCheckResponse>> {
    try {
      const result = await analyzePieceLocally(
        {
          imageUrl: request.uploadedImage?.publicUrl ?? request.image.uri,
          imageFilename: (request.uploadedImage?.originalFilename ?? request.image.fileName) ?? undefined,
          tier: request.tier,
          outfitTitle: request.outfitTitle,
          anchorItemDescription: request.anchorItemDescription,
          pieceName: request.pieceName,
          candidateItemDescription: request.candidateItemDescription,
        },
        db,
        recordAiUsage,
      );
      return { success: true, data: result, error: null };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: { code: 'COMPATIBILITY_CHECK_FAILED', message: error instanceof Error ? error.message : 'Failed to analyze this piece.' },
      };
    }
  },
};

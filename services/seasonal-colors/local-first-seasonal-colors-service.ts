import { db } from '@/lib/db/client';
import { recordAiUsage } from '@/lib/ai/usage-tracker';
import {
  ensureCurrentColorPaletteLocally,
  forceRefreshColorPaletteLocally,
  getColorReportLocally,
  setColorFeedbackLocally,
} from '@/lib/seasonal-colors-ai/seasonal-colors-generation-service';
import type { SeasonalColorsService } from '@/services/seasonal-colors/seasonal-colors-service';
import type { ApiResponse, GetSeasonalColorsReportResponse, SeasonalColorEntry } from '@/types/api';

export const localFirstSeasonalColorsService: SeasonalColorsService = {
  async ensure(request) {
    ensureCurrentColorPaletteLocally(request, db, recordAiUsage);
    return { success: true, data: { acknowledged: true }, error: null };
  },

  async refresh(request) {
    forceRefreshColorPaletteLocally(request, db, recordAiUsage);
    return { success: true, data: { acknowledged: true }, error: null };
  },

  async getReport(fashionGender, hemisphere): Promise<ApiResponse<GetSeasonalColorsReportResponse>> {
    try {
      const result = await getColorReportLocally(fashionGender, hemisphere, db);
      if (!result) return { success: true, data: { available: false }, error: null };
      return {
        success: true,
        data: {
          available: true,
          isStale: result.isStale,
          generatedAt: result.generatedAt instanceof Date ? result.generatedAt.toISOString() : result.generatedAt,
          colors: result.colors as SeasonalColorEntry[],
        },
        error: null,
      };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: { code: 'COLOR_REPORT_FAILED', message: error instanceof Error ? error.message : 'Failed to load the colour report.' },
      };
    }
  },

  async setFeedback(request) {
    try {
      await setColorFeedbackLocally(request.fashionGender, request.colorName, request.feedback, db);
      return { success: true, data: { acknowledged: true }, error: null };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: { code: 'COLOR_FEEDBACK_FAILED', message: error instanceof Error ? error.message : 'Failed to save feedback.' },
      };
    }
  },
};

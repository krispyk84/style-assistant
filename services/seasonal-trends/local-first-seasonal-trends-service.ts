import { db } from '@/lib/db/client';
import { recordAiUsage } from '@/lib/ai/usage-tracker';
import {
  ensureCurrentSeasonalTrendProfileLocally,
  forceRefreshSeasonalTrendProfileLocally,
  getTrendReportLocally,
  setTrendFeedbackLocally,
} from '@/lib/seasonal-trends-ai/seasonal-trends-generation-service';
import type { SeasonalTrendsService } from '@/services/seasonal-trends/seasonal-trends-service';
import type { ApiResponse, GetSeasonalTrendsReportResponse, SeasonalTrendReportEntry } from '@/types/api';

export const localFirstSeasonalTrendsService: SeasonalTrendsService = {
  async ensure(request) {
    ensureCurrentSeasonalTrendProfileLocally(request, db, recordAiUsage);
    return { success: true, data: { acknowledged: true }, error: null };
  },

  async refresh(request) {
    forceRefreshSeasonalTrendProfileLocally(request, db, recordAiUsage);
    return { success: true, data: { acknowledged: true }, error: null };
  },

  async getReport(fashionGender, hemisphere): Promise<ApiResponse<GetSeasonalTrendsReportResponse>> {
    try {
      const result = await getTrendReportLocally(fashionGender, hemisphere, db);
      if (!result) return { success: true, data: { available: false }, error: null };
      return {
        success: true,
        data: {
          available: true,
          isStale: result.isStale,
          generatedAt: result.generatedAt instanceof Date ? result.generatedAt.toISOString() : result.generatedAt,
          trends: result.trends as SeasonalTrendReportEntry[],
        },
        error: null,
      };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: { code: 'TREND_REPORT_FAILED', message: error instanceof Error ? error.message : 'Failed to load the trend report.' },
      };
    }
  },

  async setFeedback(request) {
    try {
      await setTrendFeedbackLocally(request.fashionGender, request.trendName, request.feedback, db);
      return { success: true, data: { acknowledged: true }, error: null };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: { code: 'TREND_FEEDBACK_FAILED', message: error instanceof Error ? error.message : 'Failed to save feedback.' },
      };
    }
  },
};

import { db } from '@/lib/db/client';
import { recordAiUsage } from '@/lib/ai/usage-tracker';
import {
  ensureCurrentHaircutTrendProfileLocally,
  forceRefreshHaircutTrendProfileLocally,
  getCurrentHaircutTrendProfileLocally,
} from '@/lib/haircut-trends-ai/haircut-trends-generation-service';
import type { HaircutTrendsService } from '@/services/haircut-trends/haircut-trends-service';
import type { ApiResponse, GetHaircutTrendsResponse, HaircutTrendStyle } from '@/types/api';

export const localFirstHaircutTrendsService: HaircutTrendsService = {
  async ensure(request) {
    ensureCurrentHaircutTrendProfileLocally(request, db, recordAiUsage);
    return { success: true, data: { acknowledged: true }, error: null };
  },

  async refresh(request) {
    forceRefreshHaircutTrendProfileLocally(request, db, recordAiUsage);
    return { success: true, data: { acknowledged: true }, error: null };
  },

  async getCurrent(fashionGender, hemisphere): Promise<ApiResponse<GetHaircutTrendsResponse>> {
    try {
      const result = await getCurrentHaircutTrendProfileLocally(fashionGender, hemisphere, db);
      if (!result) return { success: true, data: { available: false }, error: null };
      return {
        success: true,
        data: {
          available: true,
          isStale: result.isStale,
          generatedAt: result.profile.generatedAt instanceof Date ? result.profile.generatedAt.toISOString() : result.profile.generatedAt,
          styles: result.profile.styles as HaircutTrendStyle[],
        },
        error: null,
      };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: { code: 'HAIRCUT_TRENDS_FAILED', message: error instanceof Error ? error.message : 'Failed to load haircut trends.' },
      };
    }
  },
};

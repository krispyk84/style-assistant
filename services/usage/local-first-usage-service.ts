import { db } from '@/lib/db/client';
import { getMonthlyAiCostTotal } from '@/lib/db/repositories/ai-usage-entries.repository';
import type { ApiResponse } from '@/types/api';

export const localFirstUsageService = {
  async getMonthlyTotal(): Promise<ApiResponse<{ totalCostUsd: number }>> {
    try {
      const totalCostUsd = await getMonthlyAiCostTotal(db);
      return { success: true, data: { totalCostUsd }, error: null };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: { code: 'USAGE_TOTAL_FAILED', message: error instanceof Error ? error.message : 'Failed to load AI usage.' },
      };
    }
  },
};

import { createApiClient } from '@/lib/api/api-client';
import type { ApiResponse } from '@/types/api';

const apiUsageService = {
  async getMonthlyTotal(): Promise<ApiResponse<{ totalCostUsd: number }>> {
    return createApiClient().request<{ totalCostUsd: number }>('/usage/monthly');
  },
};

type UsageService = typeof apiUsageService;

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import. No mock variant exists for this domain (never
// did), so the fallback is the api implementation directly.
function resolveUsageService(): UsageService {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/usage/local-first-usage-service').localFirstUsageService;
  } catch {
    return apiUsageService;
  }
}

export const usageService: UsageService = resolveUsageService();

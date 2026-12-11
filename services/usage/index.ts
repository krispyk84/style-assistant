import type { ApiResponse } from '@/types/api';

type UsageService = {
  getMonthlyTotal(): Promise<ApiResponse<{ totalCostUsd: number }>>;
};

// Backend removed (no server-side code) -- local-first (on-device SQLite
// ledger) is the only real implementation now; there was never a mock
// variant for this domain. The require() stays runtime-only (never a
// top-level import): the local-first module transitively imports
// expo-sqlite, which vitest's transform cannot parse, so any test that
// imports this module unmocked needs the catch below to resolve to
// something vitest CAN load -- a safe zero-value stub, never reached in
// the real app (the require() always succeeds there).
const unavailableUsageService: UsageService = {
  getMonthlyTotal: () => Promise.resolve({ success: true, data: { totalCostUsd: 0 }, error: null }),
};

function resolveUsageService(): UsageService {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/usage/local-first-usage-service').localFirstUsageService;
  } catch {
    return unavailableUsageService;
  }
}

export const usageService: UsageService = resolveUsageService();

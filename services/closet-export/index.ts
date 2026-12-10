import { canUseRealApi } from '@/lib/api/api-client';
import { apiClosetExportService } from '@/services/closet-export/api-closet-export-service';
import type { ClosetExportService } from '@/services/closet-export/closet-export-service';

// Local-first migration (full cutover) -- see services/uploads/index.ts's
// header comment for why this is a runtime require() inside a try/catch,
// never a top-level import.
function resolveClosetExportService(): ClosetExportService {
  if (!canUseRealApi()) return apiClosetExportService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/closet-export/local-closet-export-service').localFirstClosetExportService;
  } catch {
    return apiClosetExportService;
  }
}

export const closetExportService: ClosetExportService = resolveClosetExportService();

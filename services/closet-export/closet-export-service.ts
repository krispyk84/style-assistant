import type { ApiResponse } from '@/types/api';

export type ClosetExportService = {
  downloadArchive: () => Promise<ApiResponse<ArrayBuffer>>;
};

// Backwards-compatible entry point: app/(app)/useClosetExport.ts imports
// `closetExportService` from this path, and that import is deliberately
// left unchanged — it now resolves through services/closet-export/index.ts,
// which returns the local-first implementation (local-closet-export-service.ts)
// with the API service (api-closet-export-service.ts, GET /closet/export)
// as fallback. The backend route itself stays until R7.
export { closetExportService } from '@/services/closet-export/index';

import type { ClosetExportService } from '@/services/closet-export/closet-export-service';

// Backend removed (no server-side code) -- local-first is the only real
// implementation now (builds the export archive entirely on-device, no
// network call); there was never a mock variant for this domain. The
// require() stays runtime-only (never a top-level import): the
// local-first module transitively imports native modules vitest's
// transform cannot parse, so any test that imports this module unmocked
// needs the catch below to resolve to something vitest CAN load -- a
// stub that returns a clear error response, never reached in the real app
// (the require() always succeeds there).
const unavailableClosetExportService: ClosetExportService = {
  downloadArchive: () =>
    Promise.resolve({ success: false, data: null, error: { code: 'UNAVAILABLE', message: 'Closet export is unavailable in this environment.' } }),
};

function resolveClosetExportService(): ClosetExportService {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/closet-export/local-closet-export-service').localFirstClosetExportService;
  } catch {
    return unavailableClosetExportService;
  }
}

export const closetExportService: ClosetExportService = resolveClosetExportService();

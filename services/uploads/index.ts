import { canUseRealApi } from '@/lib/api/api-client';
import { apiUploadsService } from '@/services/uploads/api-uploads-service';
import { mockUploadsService } from '@/services/uploads/mock-uploads-service';
import type { UploadsService } from '@/services/uploads/uploads-service';

// Local-first migration (full cutover): try to load the local-first
// implementation first. The require() is deliberately runtime-only, never
// a top-level import -- local-first-uploads-service.ts imports
// expo-file-system, which transitively pulls in react-native, whose Flow
// syntax vitest's transform cannot parse (confirmed directly in this
// session, the same failure mode expo-sqlite/expo-constants hit). A
// top-level import would break every test that imports this module
// (several do, unmocked, transitively); a require() inside a try/catch,
// evaluated only once at module load in the real app, does not -- it's
// never reached at all when this module is loaded under vitest instead of
// the real Expo/React Native runtime, and the catch is a safety net for
// any other context where expo-file-system can't initialize.
function resolveUploadsService(): UploadsService {
  if (!canUseRealApi()) return mockUploadsService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/uploads/local-first-uploads-service').localFirstUploadsService;
  } catch {
    return apiUploadsService;
  }
}

export const uploadsService: UploadsService = resolveUploadsService();

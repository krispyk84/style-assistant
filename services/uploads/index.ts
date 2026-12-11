import { canUseRealApi } from '@/lib/api/api-client';
import { mockUploadsService } from '@/services/uploads/mock-uploads-service';
import type { UploadsService } from '@/services/uploads/uploads-service';

// Backend removed (no server-side code) -- local-first is the only real
// implementation now (saves to on-device disk, no network call ever
// involved). The require() stays deliberately runtime-only, never a
// top-level import -- local-first-uploads-service.ts imports
// expo-file-system, which transitively pulls in react-native, whose Flow
// syntax vitest's transform cannot parse (confirmed directly in this
// session, the same failure mode expo-sqlite/expo-constants hit). A
// top-level import would break every test that imports this module
// (several do, unmocked, transitively); a require() inside a try/catch,
// evaluated only once at module load in the real app, does not -- it's
// never reached at all when this module is loaded under vitest instead of
// the real Expo/React Native runtime, and the catch below resolves to the
// mock service, which has no native dependencies.
function resolveUploadsService(): UploadsService {
  if (!canUseRealApi()) return mockUploadsService;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/services/uploads/local-first-uploads-service').localFirstUploadsService;
  } catch {
    return mockUploadsService;
  }
}

export const uploadsService: UploadsService = resolveUploadsService();

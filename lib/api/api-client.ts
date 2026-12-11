import { appConfig } from '@/constants/config';

// Module-level token — set by auth-context on every session change so all
// requests automatically carry the current user's Bearer token.
let _authToken: string | null = null;

export function setApiAuthToken(token: string | null): void {
  _authToken = token;
}

/** Read by lib/api/authenticated-image-source.ts for the (currently always-dormant, no backend to attach it to) sketch-image-auth header. */
export function getApiAuthToken(): string | null {
  return _authToken;
}

// Local-first is the unconditional default — it does NOT depend on a
// backend URL being configured. Previously this also required
// `appConfig.apiBaseUrl`, so removing the backend without this fix would
// have silently fallen every service back to MOCK data (the opposite of
// intended) rather than local-first. Mock mode is now the one explicit,
// independent dev-only toggle (EXPO_PUBLIC_USE_MOCK_SERVICES).
export function canUseRealApi() {
  return !appConfig.useMockServices;
}

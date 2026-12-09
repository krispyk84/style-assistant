import Constants from 'expo-constants';

import { APP_BUILD, APP_VERSION } from '@/lib/app-version';
import { DESIGN_SYSTEM_VERSION } from '@/constants/theme';

// Which generation architecture a build actually resolved to. Defined
// here (not in services/outfits) so this module stays free of the service
// import graph and directly unit-testable; services/outfits imports this
// type and sets the value at load.
export type GenerationArchitecture = 'local-first' | 'backend' | 'mock';

// Project Swiss, Phase 02 — Build Information (Settings).
//
// The single place that answers "which exact build is installed on this
// iPhone": app version/build, the frontend Git revision captured at
// prebuild time (app.config.ts → extra.buildGitRevision), the build date,
// the design-system version, the active generation architecture, the local
// data-schema version, and backend connectivity status.
//
// Pure logic + thin expo-constants reads only — no React Native UI imports
// and no service imports, so this module stays directly unit-testable
// under vitest (see lib/__tests__/build-info.test.ts). The caller (the
// Settings hook) supplies the two values this module cannot read without
// dragging in heavy modules: the generation architecture (resolved by
// services/outfits at load) and Platform.OS.

// ── Types ────────────────────────────────────────────────────────────────────

export type BackendConnectivityStatus = 'not-checked' | 'not-configured' | 'reachable' | 'unreachable';

export type BuildInfo = {
  appVersion: string;
  appBuild: string;
  /** Full 40-hex commit sha, or 'unknown' when prebuild could not run git. */
  gitRevision: string;
  /** First 7 chars of gitRevision, or 'unknown'. */
  gitRevisionShort: string;
  /** ISO-8601 UTC timestamp of the prebuild, or 'unknown'. */
  buildDate: string;
  designSystemVersion: string;
  generationArchitecture: GenerationArchitecture;
  generationArchitectureLabel: string;
  /** Number of applied local SQLite (drizzle) migrations. */
  schemaVersion: number;
  /** 'production' | 'development' | 'unknown'. */
  appVariant: string;
  /** Platform.OS as supplied by the caller ('ios' on a real device). */
  platform: string;
  backendStatus: BackendConnectivityStatus;
};

// ── Constants ────────────────────────────────────────────────────────────────

// Local SQLite schema version. Pinned to the number of drizzle migrations
// in lib/db/migrations (see meta/_journal.json — entries 0000 through
// 0005). useVestureMigrations() is mounted at the app root
// (app/_layout.tsx) and gates first paint, so the migrator runs the
// bundled SQL on launch; the test pins this constant to the journal entry
// count so it cannot drift silently. Bump together with a new migration.
export const DB_SCHEMA_VERSION = 6;

export const BACKEND_STATUS_LABELS: Record<BackendConnectivityStatus, string> = {
  'not-checked': 'Not checked',
  'not-configured': 'Not configured',
  reachable: 'Reachable',
  unreachable: 'Unreachable',
};

export function generationArchitectureLabel(architecture: GenerationArchitecture): string {
  switch (architecture) {
    case 'local-first':
      return 'On-device (local-first)';
    case 'backend':
      return 'Backend fallback';
    case 'mock':
      return 'Mock (no backend configured)';
  }
}

// ── Git revision ─────────────────────────────────────────────────────────────

/** Full 40-hex sha → first 7 chars; short sha passes through; missing → 'unknown'. */
export function formatGitRevision(revision: string | null | undefined): string {
  if (!revision || revision === 'unknown') return 'unknown';
  const trimmed = revision.trim();
  if (!trimmed) return 'unknown';
  if (/^[0-9a-f]{40}$/i.test(trimmed)) return trimmed.slice(0, 7);
  return trimmed;
}

const UTC_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Display form of a buildDate ISO string: 'Dec 7, 2026, 10:00 UTC'.
 * Locale-independent (fixed UTC parts) so the row renders identically
 * everywhere; 'unknown' (or an unparseable value) stays 'Unknown'.
 */
export function formatBuildDate(buildDate: string | null | undefined): string {
  if (!buildDate || buildDate === 'unknown') return 'Unknown';
  const date = new Date(buildDate);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${UTC_MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}, ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`;
}

type BuildExtra = {
  buildGitRevision?: unknown;
  buildDate?: unknown;
  appVariant?: unknown;
};

function readBuildExtra(): BuildExtra {
  return (Constants.expoConfig?.extra as BuildExtra | undefined) ?? {};
}

// ── Assembly ─────────────────────────────────────────────────────────────────

/**
 * Assembles the static build fields — no network access. The caller
 * supplies generationArchitecture (services/outfits) and platform
 * (Platform.OS); backendStatus starts as 'not-checked' until the caller
 * runs probeBackendConnectivity().
 */
export function getBuildInfo(input: {
  generationArchitecture: GenerationArchitecture;
  platform: string;
  backendStatus?: BackendConnectivityStatus;
}): BuildInfo {
  const extra = readBuildExtra();
  const gitRevision =
    typeof extra.buildGitRevision === 'string' && extra.buildGitRevision.length > 0
      ? extra.buildGitRevision
      : 'unknown';
  const buildDate =
    typeof extra.buildDate === 'string' && extra.buildDate.length > 0 ? extra.buildDate : 'unknown';
  const appVariant =
    typeof extra.appVariant === 'string' && extra.appVariant.length > 0 ? extra.appVariant : 'unknown';
  return {
    appVersion: APP_VERSION,
    appBuild: APP_BUILD,
    gitRevision,
    gitRevisionShort: formatGitRevision(gitRevision),
    buildDate,
    designSystemVersion: DESIGN_SYSTEM_VERSION,
    generationArchitecture: input.generationArchitecture,
    generationArchitectureLabel: generationArchitectureLabel(input.generationArchitecture),
    schemaVersion: DB_SCHEMA_VERSION,
    appVariant,
    platform: input.platform,
    backendStatus: input.backendStatus ?? 'not-checked',
  };
}

// ── Backend connectivity probe ───────────────────────────────────────────────

export type ProbeOutcome =
  | { kind: 'no-base-url' }
  | { kind: 'http-response'; status: number }
  | { kind: 'network-error' }
  | { kind: 'timeout' };

/** Pure mapping: any HTTP response means the server answered. Never throws. */
export function mapProbeOutcomeToStatus(outcome: ProbeOutcome): BackendConnectivityStatus {
  switch (outcome.kind) {
    case 'no-base-url':
      return 'not-configured';
    case 'http-response':
      return 'reachable';
    case 'network-error':
    case 'timeout':
      return 'unreachable';
  }
}

export type FetchLike = (
  input: string,
  init?: { signal?: AbortSignal },
) => Promise<{ status: number }>;

/**
 * Probes GET {apiBaseUrl}/health with a short timeout. The backend is
 * currently SUSPENDED (Render), so the honest live result is 'unreachable'
 * — that is a status to report, not an error to fix. Never throws.
 */
export async function probeBackendConnectivity(
  apiBaseUrl: string | undefined | null,
  fetchFn: FetchLike = fetch,
  timeoutMs = 5000,
): Promise<BackendConnectivityStatus> {
  if (!apiBaseUrl) return mapProbeOutcomeToStatus({ kind: 'no-base-url' });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchFn(`${apiBaseUrl.replace(/\/$/, '')}/health`, {
      signal: controller.signal,
    });
    return mapProbeOutcomeToStatus({ kind: 'http-response', status: response.status });
  } catch (error) {
    const aborted =
      (error instanceof Error && error.name === 'AbortError') || controller.signal.aborted;
    return mapProbeOutcomeToStatus(aborted ? { kind: 'timeout' } : { kind: 'network-error' });
  } finally {
    clearTimeout(timer);
  }
}

// ── Diagnostics text (Copy diagnostics) ──────────────────────────────────────

// Defensive second layer: buildDiagnosticsText only ever includes the
// fixed allow-listed fields below (never a URL, token, key, or email), and
// stripSecrets runs over the result anyway so a future field can never
// leak a credential-shaped value into the clipboard.
const SECRET_PATTERNS: Array<{ pattern: RegExp; replacement: string }> = [
  // OpenAI-style keys (sk-... / sk-proj-...) and generic long tokens.
  { pattern: /sk-[A-Za-z0-9_-]{8,}/g, replacement: '[redacted-key]' },
  { pattern: /Bearer\s+[A-Za-z0-9._\-~+/=]{8,}/gi, replacement: 'Bearer [redacted]' },
  // URLs with embedded credentials: scheme://user:pass@host.
  { pattern: /([A-Za-z][A-Za-z0-9+.-]*:\/\/)[^/\s:@]+:[^/\s@]+@/g, replacement: '$1[redacted]@' },
];

export function stripSecrets(text: string): string {
  let redacted = text;
  for (const { pattern, replacement } of SECRET_PATTERNS) {
    redacted = redacted.replace(pattern, replacement);
  }
  return redacted;
}

/**
 * Builds the Copy-diagnostics text from a fixed allow-list of fields.
 * Deliberately excludes: the OpenAI API key, auth tokens, apiBaseUrl and
 * every other URL, and the user's email. Callers must not append secrets
 * to this text — pass only a BuildInfo.
 */
export function buildDiagnosticsText(info: BuildInfo): string {
  const lines = [
    'Vesture diagnostics',
    `App: ${info.appVersion} (build ${info.appBuild})`,
    `Git revision: ${info.gitRevisionShort} (${info.gitRevision})`,
    `Build date: ${info.buildDate}`,
    `Design system: ${info.designSystemVersion}`,
    `Generation: ${info.generationArchitectureLabel}`,
    `Data schema: ${info.schemaVersion}`,
    `Backend: ${BACKEND_STATUS_LABELS[info.backendStatus]}`,
    `Variant: ${info.appVariant}`,
    `Platform: ${info.platform}`,
  ];
  return stripSecrets(lines.join('\n'));
}

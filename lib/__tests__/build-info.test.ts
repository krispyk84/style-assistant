import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import {
  BACKEND_STATUS_LABELS,
  DB_SCHEMA_VERSION,
  buildDiagnosticsText,
  formatBuildDate,
  formatGitRevision,
  generationArchitectureLabel,
  getBuildInfo,
  mapProbeOutcomeToStatus,
  probeBackendConnectivity,
  stripSecrets,
  type BuildInfo,
} from '@/lib/build-info';

// expo-constants' real module drags in react-native internals (Flow
// syntax) that vitest/rolldown can't parse under plain Node — mocked here
// the same way lib/__tests__/app-version.test.ts mocks it. The mocked
// expoConfig carries the prebuild-populated extra fields so getBuildInfo()
// exercises its real read path.
vi.mock('expo-constants', () => ({
  default: {
    expoConfig: {
      version: '0.0.6',
      ios: { buildNumber: '10' },
      extra: {
        buildGitRevision: 'abcdef0123456789abcdef0123456789abcdef01',
        buildDate: '2026-12-07T10:00:00.000Z',
        appVariant: 'production',
      },
    },
  },
}));

const FULL_SHA = 'abcdef0123456789abcdef0123456789abcdef01';

function testInfo(overrides: Partial<BuildInfo> = {}): BuildInfo {
  return {
    appVersion: '0.0.6',
    appBuild: '10',
    gitRevision: FULL_SHA,
    gitRevisionShort: 'abcdef0',
    buildDate: '2026-12-07T10:00:00.000Z',
    designSystemVersion: '1',
    generationArchitecture: 'local-first',
    generationArchitectureLabel: 'On-device (local-first)',
    schemaVersion: 2,
    appVariant: 'production',
    platform: 'ios',
    backendStatus: 'unreachable',
    ...overrides,
  };
}

describe('formatGitRevision', () => {
  it('shortens a full 40-hex sha to 7 chars', () => {
    expect(formatGitRevision(FULL_SHA)).toBe('abcdef0');
  });

  it('passes an already-short sha through unchanged', () => {
    expect(formatGitRevision('abcdef0')).toBe('abcdef0');
  });

  it('returns unknown for unknown, empty, or missing input', () => {
    expect(formatGitRevision('unknown')).toBe('unknown');
    expect(formatGitRevision('')).toBe('unknown');
    expect(formatGitRevision(null)).toBe('unknown');
    expect(formatGitRevision(undefined)).toBe('unknown');
  });
});

describe('getBuildInfo', () => {
  it('reads version, revision, build date, and variant from expoConfig', () => {
    const info = getBuildInfo({ generationArchitecture: 'local-first', platform: 'ios' });
    expect(info.appVersion).toBe('0.0.6');
    expect(info.appBuild).toBe('10');
    expect(info.gitRevision).toBe(FULL_SHA);
    expect(info.gitRevisionShort).toBe('abcdef0');
    expect(info.buildDate).toBe('2026-12-07T10:00:00.000Z');
    expect(info.appVariant).toBe('production');
    expect(info.designSystemVersion).toBe('1');
    expect(info.schemaVersion).toBe(DB_SCHEMA_VERSION);
    expect(info.generationArchitecture).toBe('local-first');
    expect(info.generationArchitectureLabel).toBe('On-device (local-first)');
    expect(info.platform).toBe('ios');
    expect(info.backendStatus).toBe('not-checked');
  });

  it('labels every generation architecture', () => {
    expect(generationArchitectureLabel('local-first')).toBe('On-device (local-first)');
    expect(generationArchitectureLabel('backend')).toBe('Backend fallback');
    expect(generationArchitectureLabel('mock')).toBe('Mock (no backend configured)');
  });
});

describe('formatBuildDate', () => {
  it('formats an ISO build date as UTC', () => {
    expect(formatBuildDate('2026-12-07T10:00:00.000Z')).toBe('Dec 7, 2026, 10:00 UTC');
  });

  it('returns Unknown for unknown, empty, or unparseable input', () => {
    expect(formatBuildDate('unknown')).toBe('Unknown');
    expect(formatBuildDate('')).toBe('Unknown');
    expect(formatBuildDate(null)).toBe('Unknown');
    expect(formatBuildDate('not-a-date')).toBe('Unknown');
  });
});

describe('DB_SCHEMA_VERSION', () => {
  it('equals the number of drizzle migrations in the journal', () => {
    // Vitest runs with the repo root as cwd.
    const journal = JSON.parse(
      readFileSync('lib/db/migrations/meta/_journal.json', 'utf8'),
    ) as { entries: unknown[] };
    expect(DB_SCHEMA_VERSION).toBe(journal.entries.length);
  });
});

describe('mapProbeOutcomeToStatus', () => {
  it('any HTTP response means reachable, even a 500', () => {
    expect(mapProbeOutcomeToStatus({ kind: 'http-response', status: 200 })).toBe('reachable');
    expect(mapProbeOutcomeToStatus({ kind: 'http-response', status: 500 })).toBe('reachable');
  });

  it('no base URL means not-configured', () => {
    expect(mapProbeOutcomeToStatus({ kind: 'no-base-url' })).toBe('not-configured');
  });

  it('network errors and timeouts mean unreachable', () => {
    expect(mapProbeOutcomeToStatus({ kind: 'network-error' })).toBe('unreachable');
    expect(mapProbeOutcomeToStatus({ kind: 'timeout' })).toBe('unreachable');
  });
});

describe('probeBackendConnectivity', () => {
  it('returns not-configured with no apiBaseUrl and never calls fetch', async () => {
    const fetchFn = vi.fn(async () => ({ status: 200 }));
    await expect(probeBackendConnectivity('', fetchFn)).resolves.toBe('not-configured');
    await expect(probeBackendConnectivity(undefined, fetchFn)).resolves.toBe('not-configured');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('returns reachable for any HTTP response', async () => {
    await expect(
      probeBackendConnectivity('https://example.invalid', async () => ({ status: 500 })),
    ).resolves.toBe('reachable');
  });

  it('returns unreachable on a network error', async () => {
    await expect(
      probeBackendConnectivity('https://example.invalid', async () => {
        throw new Error('fetch failed');
      }),
    ).resolves.toBe('unreachable');
  });

  it('returns unreachable when the request times out', async () => {
    const hangingFetch = async (_input: string, init?: { signal?: AbortSignal }) =>
      new Promise<{ status: number }>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        });
      });
    await expect(
      probeBackendConnectivity('https://example.invalid', hangingFetch, 10),
    ).resolves.toBe('unreachable');
  });

  it('hits the /health endpoint', async () => {
    const fetchFn = vi.fn(async () => ({ status: 200 }));
    await probeBackendConnectivity('https://example.invalid/', fetchFn);
    expect(fetchFn).toHaveBeenCalledWith(
      'https://example.invalid/health',
      expect.objectContaining({ signal: expect.anything() }),
    );
  });
});

describe('stripSecrets', () => {
  it('redacts sk-prefixed keys', () => {
    expect(stripSecrets('key sk-abc1234567890xyz done')).not.toContain('sk-abc1234567890xyz');
    expect(stripSecrets('key sk-abc1234567890xyz done')).toContain('[redacted-key]');
  });

  it('redacts Bearer tokens', () => {
    expect(stripSecrets('Authorization: Bearer abcdefgh12345678')).toBe(
      'Authorization: Bearer [redacted]',
    );
  });

  it('redacts credentials embedded in a URL but keeps the host', () => {
    expect(stripSecrets('see https://user:s3cret@example.com/path')).toBe(
      'see https://[redacted]@example.com/path',
    );
  });

  it('leaves ordinary text untouched', () => {
    expect(stripSecrets('Vesture 0.0.6 (build 10)')).toBe('Vesture 0.0.6 (build 10)');
  });
});

describe('buildDiagnosticsText', () => {
  it('contains every build field with its label', () => {
    const text = buildDiagnosticsText(testInfo());
    expect(text).toContain('App: 0.0.6 (build 10)');
    expect(text).toContain(`Git revision: abcdef0 (${FULL_SHA})`);
    expect(text).toContain('Build date: 2026-12-07T10:00:00.000Z');
    expect(text).toContain('Design system: 1');
    expect(text).toContain('Generation: On-device (local-first)');
    expect(text).toContain('Data schema: 2');
    expect(text).toContain(`Backend: ${BACKEND_STATUS_LABELS.unreachable}`);
    expect(text).toContain('Variant: production');
    expect(text).toContain('Platform: ios');
  });

  it('never leaks a secret smuggled into a field', () => {
    const text = buildDiagnosticsText(
      testInfo({
        // Deliberately hostile field values: the allow-listed builder plus
        // the stripSecrets second layer must keep all of these out.
        platform: 'ios key sk-abc1234567890xyz Bearer abcdefgh12345678',
        appVariant: 'production https://user:s3cret@example.com',
      }),
    );
    expect(text).not.toContain('sk-abc1234567890xyz');
    expect(text).not.toContain('abcdefgh12345678');
    expect(text).not.toContain('s3cret');
    expect(text).not.toContain('user:s3cret@');
    // The credential-URL redaction keeps the host (it is not itself a
    // secret) but removes the embedded user:password.
    expect(text).toContain('[redacted]@example.com');
    expect(text).toContain('[redacted-key]');
    expect(text).toContain('Bearer [redacted]');
  });

  it('contains no URL, email, or token in the normal case', () => {
    const text = buildDiagnosticsText(testInfo());
    expect(text).not.toMatch(/https?:\/\//);
    expect(text).not.toMatch(/@/);
    expect(text).not.toMatch(/sk-/);
    expect(text).not.toMatch(/Bearer/);
  });
});

import { describe, expect, it } from 'vitest';
// deploy-preflight.js is a plain CommonJS Node script (same convention as
// bump-patch.js) run directly via `node`, not bundled — imported here only
// for its pure, side-effect-free helpers.
import deployPreflight from '../deploy-preflight.js';

const { readAppConfigIdentity, readLedger, findLedgerConflict } = deployPreflight as unknown as {
  readAppConfigIdentity: (source: string) => { version: string; buildNumber: string };
  readLedger: (raw: string | null) => Array<{ version: string; buildNumber: string; gitRevision: string; deployedAt?: string }>;
  findLedgerConflict: (
    ledger: Array<{ version: string; buildNumber: string; gitRevision: string; deployedAt?: string }>,
    identity: { version: string; buildNumber: string },
    gitRevision: string,
  ) => { version: string; buildNumber: string; gitRevision: string; deployedAt?: string } | null;
};

describe('readAppConfigIdentity', () => {
  it('reads version and ios.buildNumber from app.config.ts source text', () => {
    const source = `
      export default {
        version: '0.0.6',
        ios: {
          buildNumber: '10',
        },
      };
    `;
    expect(readAppConfigIdentity(source)).toEqual({ version: '0.0.6', buildNumber: '10' });
  });

  it('throws when either field is missing', () => {
    expect(() => readAppConfigIdentity('export default { ios: { buildNumber: "10" } };')).toThrow();
    expect(() => readAppConfigIdentity('export default { version: "0.0.6" };')).toThrow();
  });
});

describe('readLedger', () => {
  it('returns an empty array when there is no file yet (null input)', () => {
    expect(readLedger(null)).toEqual([]);
  });

  it('parses a valid JSON array', () => {
    expect(readLedger('[{"version":"0.0.6","buildNumber":"10","gitRevision":"abc"}]')).toEqual([
      { version: '0.0.6', buildNumber: '10', gitRevision: 'abc' },
    ]);
  });

  it('rejects a non-array JSON value', () => {
    expect(() => readLedger('{"not":"an array"}')).toThrow();
  });
});

describe('findLedgerConflict', () => {
  const ledger = [
    { version: '0.0.6', buildNumber: '10', gitRevision: 'abc123', deployedAt: '2026-12-14T00:00:00.000Z' },
    { version: '0.0.5', buildNumber: '9', gitRevision: 'def456', deployedAt: '2026-12-01T00:00:00.000Z' },
  ];

  it('flags the same version+buildNumber deployed from a different revision', () => {
    const conflict = findLedgerConflict(ledger, { version: '0.0.6', buildNumber: '10' }, 'zzz999');
    expect(conflict?.gitRevision).toBe('abc123');
  });

  it('does not flag re-deploying the identical revision', () => {
    expect(findLedgerConflict(ledger, { version: '0.0.6', buildNumber: '10' }, 'abc123')).toBeNull();
  });

  it('does not flag a genuinely new version/buildNumber', () => {
    expect(findLedgerConflict(ledger, { version: '0.0.7', buildNumber: '11' }, 'zzz999')).toBeNull();
  });
});

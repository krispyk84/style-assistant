#!/usr/bin/env node
/**
 * Deployment preflight guard — runs before `npm run deploy` / `deploy:dev`
 * builds and installs anything. Exits non-zero (blocking the `&&` chain in
 * package.json) on any of:
 *
 *   1. A dirty/uncommitted working tree (unless VESTURE_ALLOW_DIRTY=1).
 *   2. A source revision that is not a descendant of the canonical
 *      development branch (VESTURE_CANONICAL_BRANCH, default
 *      "development/local-first") — unless that branch doesn't exist
 *      locally, in which case this check is skipped with a warning rather
 *      than blocking a fresh clone that never fetched it.
 *   3. Reusing a build identifier (app.config.ts's version + iOS
 *      buildNumber) that RELEASE_LEDGER.json already recorded against a
 *      DIFFERENT git revision — the same identifier for the same revision
 *      (re-running a build) is fine.
 *   4. A path listed in VESTURE_PROTECTED_PATHS (colon-separated, opt-in)
 *      that no longer exists — a cheap, local check for a case this repo
 *      has hit before: a preserved recovery binary accidentally deleted.
 *
 * On a clean pass, appends the current (version, buildNumber, gitRevision)
 * to RELEASE_LEDGER.json so the NEXT deploy's check 3 has something to
 * compare against. This script never runs a backup or compatibility check
 * itself — those are real, separate steps (see DEVICE_VERIFICATION_CHECKLIST.md)
 * that need live device access this script doesn't have; it only refuses
 * to let a build through silently skipping past the question.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const REPO_ROOT = path.join(__dirname, '..');
const LEDGER_PATH = path.join(REPO_ROOT, 'RELEASE_LEDGER.json');

function readAppConfigIdentity(appConfigSource) {
  const versionMatch = appConfigSource.match(/(?<!ios\.)(?<!\w)version:\s*['"]([^'"]+)['"]/);
  const buildNumberMatch = appConfigSource.match(/buildNumber:\s*['"]([^'"]+)['"]/);
  if (!versionMatch || !buildNumberMatch) {
    throw new Error('Could not read version/buildNumber from app.config.ts — check it still defines both as string literals.');
  }
  return { version: versionMatch[1], buildNumber: buildNumberMatch[1] };
}

function readLedger(raw) {
  if (raw == null) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('RELEASE_LEDGER.json must be a JSON array.');
  return parsed;
}

/**
 * Pure: given the ledger and the identity/revision about to be deployed,
 * returns a conflicting entry (same version+buildNumber, different
 * gitRevision) or null if there's none — i.e. whether this build identifier
 * was already used for genuinely different code.
 */
function findLedgerConflict(ledger, identity, gitRevision) {
  return (
    ledger.find(
      (entry) =>
        entry.version === identity.version &&
        entry.buildNumber === identity.buildNumber &&
        entry.gitRevision !== gitRevision,
    ) ?? null
  );
}

function isWorkingTreeClean() {
  const status = execSync('git status --porcelain', { cwd: REPO_ROOT, encoding: 'utf8' });
  return status.trim().length === 0;
}

function currentGitRevision() {
  return execSync('git rev-parse HEAD', { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
}

function canonicalBranchExists(branch) {
  try {
    execSync(`git rev-parse --verify --quiet ${branch}`, { cwd: REPO_ROOT, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function isDescendantOf(revision, ancestorBranch) {
  try {
    execSync(`git merge-base --is-ancestor ${ancestorBranch} ${revision}`, { cwd: REPO_ROOT, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function main() {
  const failures = [];

  if (process.env.VESTURE_ALLOW_DIRTY !== '1' && !isWorkingTreeClean()) {
    failures.push(
      'Working tree is dirty (uncommitted changes). Commit or stash before deploying, or set VESTURE_ALLOW_DIRTY=1 to override.',
    );
  }

  const canonicalBranch = process.env.VESTURE_CANONICAL_BRANCH || 'development/local-first';
  const gitRevision = currentGitRevision();
  if (!canonicalBranchExists(canonicalBranch)) {
    console.warn(
      `[deploy-preflight] WARNING: canonical branch "${canonicalBranch}" not found locally — skipping the lineage check. Fetch it to enable this guard.`,
    );
  } else if (!isDescendantOf(gitRevision, canonicalBranch)) {
    failures.push(
      `HEAD (${gitRevision.slice(0, 8)}) is not a descendant of the canonical branch "${canonicalBranch}". Deploying a divergent source lineage is blocked — rebase/merge onto it first, or override VESTURE_CANONICAL_BRANCH if this is intentional.`,
    );
  }

  const appConfigSource = fs.readFileSync(path.join(REPO_ROOT, 'app.config.ts'), 'utf8');
  const identity = readAppConfigIdentity(appConfigSource);
  let ledger = [];
  try {
    ledger = readLedger(fs.existsSync(LEDGER_PATH) ? fs.readFileSync(LEDGER_PATH, 'utf8') : null);
  } catch (err) {
    failures.push(`RELEASE_LEDGER.json is corrupt: ${err.message}`);
  }
  const conflict = findLedgerConflict(ledger, identity, gitRevision);
  if (conflict) {
    failures.push(
      `version ${identity.version} (build ${identity.buildNumber}) was already released from a different revision (${conflict.gitRevision.slice(0, 8)}, ${conflict.deployedAt}). Bump the version/buildNumber before deploying different code under the same identifier.`,
    );
  }

  const protectedPaths = (process.env.VESTURE_PROTECTED_PATHS || '').split(':').filter(Boolean);
  for (const protectedPath of protectedPaths) {
    if (!fs.existsSync(protectedPath)) {
      failures.push(`Protected path is missing: ${protectedPath} (a preserved recovery binary or backup may have been deleted).`);
    }
  }

  if (failures.length > 0) {
    console.error('\n[deploy-preflight] BLOCKED:\n');
    for (const f of failures) console.error(`  - ${f}`);
    console.error(
      '\nThis build was not started. See DEVICE_VERIFICATION_CHECKLIST.md for the backup/compatibility steps a deploy still needs run manually.\n',
    );
    process.exit(1);
  }

  if (!conflict) {
    const nextLedger = [
      ...ledger.filter((entry) => !(entry.version === identity.version && entry.buildNumber === identity.buildNumber)),
      { ...identity, gitRevision, deployedAt: new Date().toISOString() },
    ];
    fs.writeFileSync(LEDGER_PATH, JSON.stringify(nextLedger, null, 2) + '\n');
  }

  console.log(
    `[deploy-preflight] OK — ${identity.version} (build ${identity.buildNumber}) from ${gitRevision.slice(0, 8)}, descendant of ${canonicalBranch}.`,
  );
}

if (require.main === module) {
  main();
}

module.exports = { readAppConfigIdentity, readLedger, findLedgerConflict };

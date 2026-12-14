# Baseline Report — Project Swiss: Product Refinement, Package 00

Written Dec 14, 2026 on the Linux VM checkout at `~/workspace/vesture/style-assistant`.

## 1. Branch

| Item | Value |
|---|---|
| Branch created | `project-swiss/product-refinement` (new; it did **not** exist before this run, locally or on origin) |
| Created from | `local-first/migration` |
| Base commit | `6401236639cc93539b0a8a7eb1043a71d8f1f387`, dated 2026-12-10 04:16:55 +0000, "GEN_CONSOLIDATION Phase 2: one canonical generation experience" |
| HEAD of `local-first/migration` at start | `6401236639cc93539b0a8a7eb1043a71d8f1f387`. It matches the tip stated in the brief and equals `origin/local-first/migration` as last fetched |
| Branch checked out before the run | `project-swiss/phase-00-audit` @ `4ec532b3` (unrelated earlier audit branch; untouched) |
| Package 00 commit | The single commit on this branch that adds `docs/refinement/*`. Its hash is in the final reconciliation report and in `git log` |
| Pushed to origin | **No.** Local commit only |

## 2. Working-tree status

| When | Status |
|---|---|
| Start, on `project-swiss/phase-00-audit` | **Clean** (`git status --short` empty) |
| After branch creation | **Clean** |
| After dependency install and test runs | **Clean**. `node_modules/` and `backend/node_modules/` are gitignored; no tracked file changed; `package-lock.json` files unchanged |
| End, before the commit | Only the five new files under `docs/refinement/` are untracked |
| End, after the commit | **Clean** |

Package 00 changed no application source, test or config file.

## 3. Installed-build provenance (as recorded in the canonical log)

> **This is provenance as the canonical log records it. Package 00 did not re-verify it on a device.** No
> iPhone is attached to this VM.

| Item | Log-recorded value |
|---|---|
| App | **Vesture 0.0.6, build 10** |
| Bundle id | `com.krispyk84.styleassistant` (production variant) |
| Deployed | **Dec 10, 2026**, from the QA branch |
| Source | The QA branch = `local-first/migration` tip **`64012366`** plus **testID hooks only** ("no behaviour/visual change", log Round 1 record) |
| Verification in the log | "Installed build verified by devicectl (no redeploy): Vesture 0.0.6, build 10, `com.krispyk84.styleassistant`" (log session notes, Dec 13) |

The installed build's application code is therefore the same commit this branch is based on, plus
testIDs. Package 00 baselines match the build the review was run against.

Local cross-check (read-only):

- This VM's `project-swiss/device-qa-appium` branch tip is `f6faefd1` ("Device QA: Appium + XCUITest flow
  for the Wardrobe Add-items journey").
- Relative to `local-first/migration` it adds `e2e/device-qa/*`, testID props on `ClosetScreenView`,
  `ClosetGrid`, `WardrobeManagerSheet`, `WardrobePickerSheet`, `WardrobeSelector` and `empty-state`, and
  their tests.
- That is consistent with "testID hooks only".

## 4. Appium harness provenance (from the log)

**Harness commits are not application commits.** They change only `e2e/device-qa/` tooling on the QA
branch and ship nothing to the app.

| Commit | Kind | Branch | What (per log) |
|---|---|---|---|
| `9ba399b4` | **Harness** (hardening) | `project-swiss/device-qa-appium` (Mac mini) | Harness hardening, Dec 10 |
| `b8e38270` | **Harness** (hardening) | `project-swiss/device-qa-appium` (Mac mini) | Harness hardening, Dec 10 |
| `1ae11b08` | **Harness** | `project-swiss/device-qa-appium` (Mac mini) | Revision named in the Round 1 run report. The exploratory driver sits on top of it |
| `85100d66` | **Harness** (exploratory driver) | `project-swiss/device-qa-appium` (Mac mini) | `e2e/device-qa/exploratory/`: driver.js, guardrails.js + tests, round0.js, README.md |
| `64012366` | **Application** | `local-first/migration` | Frontend source of the installed build (plus testID hooks) |

Setup recorded in the log:

- Tooling: Appium 4.1.0, appium-xcuitest-driver 13.9.1, WebdriverIO 9, Mac mini.
- Device: physical iPhone 16 Pro Max (UDID 00008140-000C6D860082201C) over USB.
- WDA team VG4V26U4L3, running with `noReset`.

**Gap:** `9ba399b4`, `b8e38270`, `1ae11b08` and `85100d66` are **not present in this VM's clone**
(`git log` reports unknown revision), and origin has no `device-qa-appium` branch. They exist only on the
Mac mini. Their provenance here rests on the canonical log alone.

## 5. Automated test baseline

Package 00 changes no application code, so **every failure below is a pre-existing baseline failure by
construction**. Tests and config were not modified.

### 5a. Frontend (repo root) — the repo's `test` script

- **Command:** `npm test` → `vitest run` (root `package.json`, config `vitest.config.mts`)
- **Setup:** `npm ci` (lockfile install; postinstall `patch-package` applied `expo-constants@18.0.13`)
- **Environment:** Node v24.22.1, npm 10.9.4, vitest v4.1.11
- **Result:** **200 test files passed (200). 1579 tests passed (1579). 0 failed.**
- **Pre-existing failures:** none

### 5b. Backend (`backend/`) — the backend package's own `test` script

- **Command:** `cd backend && npm test` → `vitest run` (config `backend/vitest.config.ts`, dummy env vars; tests mock network/DB)
- **Setup:**
  - Plain `npm ci` **failed twice**. The `@prisma/engines` postinstall download (`node scripts/postinstall.js`) was refused with `ECONNRESET`: this VM cannot reach Prisma's binary host.
  - Installed with `npm ci --ignore-scripts` instead.
  - `./node_modules/.bin/prisma generate` then failed for the same reason, so the Prisma client was **not generated**.
  - Note: CI (`.github/workflows/deploy.yml`) runs `prisma generate` before typecheck.
  - An earlier stray `npx prisma generate`, run before the local install existed, resolved a Prisma 8 CLI from the registry, which refused to run. Nothing was written to the repo.
- **Environment:** Node v24.22.1 (backend declares `engines.node: 20.x`)
- **Result:**
  - **Test files: 9 failed | 25 passed (34).**
  - **Tests: 2 failed | 185 passed | 1 skipped (188).** The 8 import-failing files collect 0 tests and are not in the test count.

**Pre-existing baseline failures (backend):**

| # | Test | Failure |
|---|---|---|
| 1 | `src/__tests__/app.smoke.test.ts` › createApp (real installed dependencies, no mocks) › constructs the full app without throwing | `Cannot find module '.prisma/client/default'` |
| 2 | `src/__tests__/app.smoke.test.ts` › createApp (real installed dependencies, no mocks) › serves a real HTTP request end-to-end without binding the production port | same |
| 3 | `src/modules/closet-outfit-sync/__tests__/closet-outfit-sync.repository.legacy-ownership.test.ts` (file fails at import) | same |
| 4 | `src/modules/closet-outfit-sync/__tests__/closet-outfit-sync.repository.phase1a.test.ts` (file) | same |
| 5 | `src/modules/closet-outfit-sync/__tests__/closet-outfit-sync.repository.phase3b1-bridge.test.ts` (file) | same |
| 6 | `src/modules/closet-outfit-sync/__tests__/schema-phase0.test.ts` (file) | same |
| 7 | `src/modules/closet/__tests__/closet-sketch-service-reconciliation.test.ts` (file) | same |
| 8 | `src/modules/seasonal-trends/__tests__/seasonal-trends.service.test.ts` (file) | same |
| 9 | `src/modules/trips/__tests__/pick-anchor-for-day.test.ts` (file) | same |
| 10 | `src/modules/wardrobe-score/__tests__/composite-score.test.ts` (file) | same |

All ten share **one root cause: the Prisma client was not generated**, because this VM cannot download the
Prisma engine. They are environmental and pre-existing. Package 00 cannot tell whether they pass on a
machine where `prisma generate` succeeds (CI or the Mac mini). Package 01's baseline should re-run the
backend suite where `prisma generate` works and replace this table with that result.

The "network unreachable" / "Auth token verification request failed" log line printed during the run comes
from a passing test (`src/middleware/__tests__/auth.test.ts`) that simulates the error on purpose. It is
not a failure.

No paid AI calls were made. The backend config injects `OPENAI_API_KEY=test-openai-key`, and outbound calls
are mocked.

## 6. Items from the ChatGPT Package 00 brief not done here (blocked)

- **Baseline device screenshots** of Home, Closet, Item Detail, the three creation workflows, Looks and
  History (plan §3/§10). **Blocked:** no device is attached to this VM. Needs a Mac-mini Appium run
  (read-only, with the standing guardrails) before Package 01 implementation starts, so before/after
  comparison is possible.
- **Preserving the Rounds 1–6 device evidence** (`e2e/device-qa/exploratory/session-2026-12-13/`). It is
  gitignored and lives only on the Mac mini, so it cannot be checked from here. Recommendation: Karim or the
  Mac agent archives that folder read-only (copy, do not move) before any refinement build is installed.

## 7. Package 00 constraint compliance

- Application source, tests and config: **unchanged.** Only `docs/refinement/*.md` were added.
- Live and on-device data: **untouched.** The data register is a proposal.
- Paid AI or image generation: **none.**
- Push to origin: **none.**
- Packages 01–07: **no code, no scaffolding.**

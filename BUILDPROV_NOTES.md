# Build Provenance — branch notes (Phase 02)

Branch: `project-swiss/phase-02-buildprov` (based on `local-first/migration`
incl. the Phase 01B merge, tip `5d0a2ba2`). Do NOT merge into
`local-first/migration` without the orchestrator's decision. Nothing pushed
or deployed.

## Commits

- `d4b986b7` — build-info core module (git revision at prebuild, design-system
  + schema versions, connectivity probe, diagnostics text; expo-clipboard
  installed).
- `85cf3f0e` — Settings Build Information section + Copy diagnostics.
- `95c4b50e` — offline/online contract doc + branch notes. (`docs/offline-online-contract.md`).

## Deliverable 1 — Build Information in Settings

- `app.config.ts`: `extra.buildGitRevision` (`git rev-parse HEAD`, guarded,
  `'unknown'` fallback) + `extra.buildDate` (ISO UTC at prebuild evaluation).
  Verified via `npx expo config --type public --json`: emits the current
  HEAD sha and a fresh build date.
- `constants/theme.ts`: `DESIGN_SYSTEM_VERSION = '1'` (hand-bumped).
- `services/outfits/index.ts`: exports `generationArchitecture`
  (`local-first` | `backend` | `mock`), set by `resolveOutfitsService()`.
- `lib/build-info.ts`: `formatGitRevision`, `formatBuildDate`,
  `DB_SCHEMA_VERSION = 2` (pinned to drizzle journal entry count by test),
  `getBuildInfo()`, `probeBackendConnectivity()` (GET `{apiBaseUrl}/health`,
  5s timeout; any HTTP response = reachable; network error/timeout =
  unreachable; no base URL = not-configured; never throws),
  `stripSecrets()` + `buildDiagnosticsText()` (allow-listed fields only —
  no API key, token, URL, or email).
- `app/(app)/BuildInfoSection.tsx` + `app/(app)/useBuildInfo.ts`: read-only
  PropertyRow section mounted in Settings after the existing App version
  card; probe runs once on open; Check connectivity + Copy diagnostics
  actions (PressableScale, `typography.button` labels).
- `lib/__tests__/build-info.test.ts`: 23 tests (revision/date formatting,
  journal-count pin, probe mapping incl. timeout, secret-leak checks).

## Deliverable 2 — Offline / online contract

- `docs/offline-online-contract.md`: contract table, per-feature degraded
  behaviour, code-reading verification notes, and an explicit
  not-verified list (text-generation failure copy/retry, Home cached
  weather, saved-trips repository internals, backend-only failure modes,
  no on-device offline run).
- Documentation only; no app behaviour changed.

## Verification

- `npx tsc --noEmit`: clean.
- `npm test` (full frontend suite): 77 files / 473 tests pass (baseline
  76 / 450; +23 new build-info tests).
- No native/device verification (no Mac mini access): the section renders
  from existing primitives only; visual check on a physical iPhone is
  still owed before Product acceptance.
- Not done: tracker update (the tracker lives in the main worktree;
  orchestrator to merge).

## Process notes

- Claude Code print runs could not write in this environment (file edits
  refused for approval in non-interactive mode), so both deliverables
  were implemented directly in this session after a Claude read-only
  recon confirmed the design. One earlier Claude run was interrupted by
  a runtime restart with no effect (verified: clean tree, no commit).
- `node_modules` was installed in this worktree via `npm ci` (47s).
- Existing App version card in Settings left untouched; app version now
  appears in both it and Build Information (one duplicated line — the
  section must stand alone as the provenance record).

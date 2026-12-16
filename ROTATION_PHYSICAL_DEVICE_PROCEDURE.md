# Project Rotation — Physical-Device Backup, Installation, Acceptance & Rollback Procedure

**Status: prepared, not executed.** Nothing in this document has been run.
Package 7's authorization permits a simulator build only — physical-device
installation requires Karim's own separate, explicit authorization, exactly
as every prior device-touching step in this incident has required. This
procedure follows the same discipline every earlier device-install round in
this incident used (see `consolidated-release-candidate/PROVENANCE.md` and
this incident's own `CONSOLIDATED-REPORT.md` for precedent).

## Pre-conditions (all must hold before any step below runs)

0. **A newly discovered, pre-existing simulator launch crash must be root-
   caused and fixed first.** Package 7's own simulator verification pass
   found that the Release-configuration build crashes immediately on
   launch (`TypeError: Cannot read property 'ErrorBoundary' of undefined`,
   `SIGABRT`/`EXC_CRASH` in `ObjCTurboModule::performVoidMethodInvocation`)
   on every attempt — the embedded bundle, a fresh Metro bundle, a
   cache-cleared Metro bundle, and a brand-new simulator device all
   reproduced it identically. Critically, **this also reproduces on a
   from-scratch build of the pre-Rotation canonical tip (`da7ad80e`)** —
   it is not something Project Rotation introduced, but it was never
   caught before because no package before this one actually launched the
   app on a simulator or device. Until this is fixed, a physical-device
   install would very likely exhibit the same crash. See the consolidated
   Package 7 report's Phase 7B/7C section for full reproduction evidence.
1. The physical iPhone is reachable via `xcrun devicectl list devices` (it
   has been unreachable for most of this incident — re-verify fresh each
   time, never trust a cached "reachable" status).
2. `git status` on this branch is clean and `tsc`/`vitest` pass (confirmed
   in this pass's final numbers).
3. Build 11's own owner acceptance (the physical Appium pass outstanding
   since the very start of this incident) is EITHER already confirmed
   separately, OR Karim explicitly accepts proceeding without it — this
   procedure does not resolve or substitute for that outstanding item.
4. Karim has explicitly authorized a physical-device install of THIS
   specific candidate, by its exact git revision and build identifier —
   not a standing/blanket authorization from an earlier round.

## Steps

1. **Fresh backup.** `xcrun devicectl device copy from --device <udid> --source /path/to/vesture.db` (or the app's own export, if device-copy is unreachable, as earlier rounds in this incident encountered — device unreachability has blocked every prior attempt at this exact step). Verify the backup's SHA-256 before and confirm it is a different, newer file than any prior backup already preserved in `~/vesture-incident-2026-12-14/`.
2. **Preserve existing binaries.** Confirm `consolidated-release-candidate/built-artifact/Vesture.app` (build 11) and the recovery/G0-G7 artifacts are still present and untouched — this procedure must never overwrite them.
3. **Compile the real device Release build**, following `npm run deploy`'s exact existing pipeline (`deploy-preflight.js` → `expo prebuild --clean -p ios` → `xcodebuild ... -configuration Release -destination 'id=<device udid>' ...`), substituting the real device's current UDID (confirm it hasn't changed since earlier rounds in this incident).
4. **Verify the deploy-preflight guard passes** (source revision descends from canonical, no dirty tree, no reused build identifier against `RELEASE_LEDGER.json`, backup/provenance present) before any install step runs.
5. **Install via `xcrun devicectl device install app`** (wireless, per this incident's established pattern — never a physical USB-dependent step unless Karim specifically asks for one, e.g. to finally unblock the long-outstanding Appium pass).
6. **Verify migration compatibility live**: confirm the on-device `useVestureMigrations()` hook runs the real `0006`-`0011` chain against the real device database without error — this is the one thing Package 7F's own check (real backup, but off-device via `better-sqlite3`) could not itself exercise.
7. **Acceptance**: Karim exercises the 12 Rotation flows personally on the real device, same as every "owner acceptance" step earlier in this incident.
8. **Rollback, if ever needed**: reinstall build 11 (preserved, untouched) onto the SAME device database — per Package 7F's concrete finding, this is safe and loses no pre-Rotation data. Restoring a PRE-migration backup instead is NOT equivalent — it would discard every Rotation wear/care record created after the migration ran. Never present the two as interchangeable to Karim.

## Explicitly not covered here

- Build 11's own separate, still-outstanding full owner acceptance (the
  physical Appium regression pass) — a different, earlier-opened item in
  this incident, not resolved by this procedure or by Rotation's own
  readiness.
- Any push to `origin` or merge into `development/local-first` — those
  remain separate, explicitly gated actions per the authorization.

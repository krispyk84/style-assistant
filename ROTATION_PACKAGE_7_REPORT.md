# Project Rotation Package 7 — Release Verification (Consolidated Report)

**Headline: Phases 7A and 7F are complete and clean. Phase 7B's build step
succeeded, but the resulting app crashes on launch — a pre-existing,
environment-level issue, now conclusively proven NOT to be caused by
Project Rotation, NOT by this worktree's node_modules symlink, and NOT by
Metro-port cross-contamination (a fully clean, isolated rebuild of the
actual owner-accepted build-10 baseline reproduces the identical crash).
Because of that crash, Phases 7C, 7D, and 7E's live/on-device verification
could still not be performed this pass. Phase 7G is complete for
everything that doesn't depend on a working build. The leading remaining
lead — this machine's sole, very new Node v26.13.0 installation — was
identified but not acted on, since changing it is a machine-wide,
shared-environment decision outside this pass's mandate. Physical-device
deployment and build 11's own owner acceptance both remain outstanding and
un-authorized, exactly as before — nothing in this pass changes that.**

## 1. Phase 7A — final functional corrections

All four items from the authorization were implemented and committed
individually, each with its own regression test:

- `4d92c244` — a pinned trip anchor is never silently excluded from a
  trip day when a conflict exists; the user is given an actionable choice
  (replace / remove the pin / explicit override), an override never
  fabricates a completed-care or confirmed-return record, and a single
  day's unresolved conflict never blocks the rest of the trip.
- `140c7bb3` — the previously-deferred availability caption now renders,
  restrained to the specific situations the Package 6 report named, not
  shown unconditionally.
- `66fdca78` — broader test evidence for the generation-enforcement
  backstop (the deterministic availability filter that runs even if a
  provider's prose ignores the constraint).
- `fa762b73` — a tied closet match (two equally-plausible candidates) no
  longer reports false confidence; the checklist fallback triggers
  instead of guessing.

## 2. Phase 7B — native simulator build

**Build itself: succeeded.** `expo run:ios -d <udid> --configuration
Release`, from this worktree's own tip, against a dedicated,
never-before-used simulator ("Rotation-P7-Verify"), produced "Build
Succeeded, 0 error(s)" and installed `com.krispyk84.styleassistant`.
Full log preserved at `/tmp/rotation-p7f/expo-run-ios.log`. All data in
this build is synthetic/mocked (`EXPO_PUBLIC_USE_MOCK_SERVICES` default
`true`, confirmed via `constants/config.ts`) — no paid AI calls were made,
no physical device was touched.

**The installed app does not run.** Every launch attempt — via the
dev-client deep link, via direct icon tap, via `simctl launch` — crashes
within ~1 second with an identical, reproducible signature:

```
TypeError: Cannot read property 'ErrorBoundary' of undefined
  at ContextNavigator (main.jsbundle:129160)
  at ExpoRoot (main.jsbundle:129128)
  at App
SIGABRT / EXC_CRASH (Vesture-2026-12-15-*.ips, six separate occurrences)
```

This crash happens inside `expo-router`'s own root navigator setup,
before any Vesture screen (including `app/index.tsx`) ever renders — it
is not a bug in any particular screen.

## 3. Root cause investigation — this is not a Project Rotation defect

Given this blocks three whole phases, a focused investigation was run
before accepting it as a hard blocker (see the screenshot manifest for
the full evidence table). In order:

1. **Quarantined every new Care-dashboard/batch route file** (the files
   Package 5 added under `app/`) and relaunched. Crash persisted,
   identical. Ruled out.
2. **Neutralized the new Workstream G launch/resume reconciliation call**
   in `contexts/app-session-provider.tsx`. Crash persisted, identical.
   Ruled out.
3. **Built and ran the pre-Rotation canonical tip (`da7ad80e`) from
   scratch**, via a second Metro instance serving that worktree's own
   code (native binary shared, since `package.json`/`package-lock.json`
   are byte-identical across the whole Rotation range — confirmed via
   `git diff --stat da7ad80e..HEAD -- package.json package-lock.json`
   producing no output). **Crash persisted, identical.** This is the
   conclusive result: the bug predates Project Rotation entirely.
4. **Cleared the Metro transform cache (`--clear`) and rebuilt** against
   that same pre-Rotation baseline. Crash persisted, identical. Rules out
   a stale-cache artifact.
5. **Created a brand-new, never-before-used simulator device** and
   installed the same build there. Crash persisted, identical. Rules out
   simulator-instance-specific corruption.
6. **(This pass, following Karim's explicit authorization to root-cause
   and fix the crash.)** Steps 1-5 above all reused this worktree's own
   `node_modules` — which is a **symlink** to a sibling worktree
   (`rotation-r0-worktree-d`) — and, for step 3, reused the already-running
   Metro instance on port 8081 rather than a fully independent one. Both
   of those were real gaps in the proof, so a materially stronger test was
   run: a brand-new git worktree at `/tmp/rotation-crash-diag/build10-clean`
   was created from **`b5f68a556fc2afb65e1c30a551bd55e6033779a4`** — the
   exact commit behind the owner-accepted "G0-G7" build 10, i.e. real
   production history, not merely a pre-Rotation tip — with a genuine
   `npm ci` (no symlink, a completely independent `node_modules`), a fresh
   `expo prebuild --clean`, and a Release build run on its own dedicated
   simulator **on an isolated Metro port (8092, not 8081)** so it could not
   possibly be served JS by any other worktree's Metro instance. Both the
   build and the CocoaPods install completed cleanly (0 errors). **The
   launch still crashed, with the byte-for-byte identical signature**
   (`TypeError: Cannot read property 'ErrorBoundary' of undefined` at
   `ContextNavigator`/`ExpoRoot`, before any screen renders), confirmed
   both by screenshot (bounces straight back to the home screen) and by
   the live Metro log text. `Podfile.lock` for this clean build resolves
   to the identical pod versions as the Rotation worktree's own
   `Podfile.lock` (diffed — only the symlink-vs-real source paths differ).

**Conclusion: this is conclusively a pre-existing, environment-level
defect — not Project Rotation's code, not the node_modules symlink, not
Metro-port cross-contamination, and not anything about this specific
worktree.** It reproduces on a from-scratch, fully-isolated rebuild of the
actual, previously owner-accepted build-10 baseline. It was never caught
earlier because no package before Package 7 ever actually launched the
app on a simulator or device — every prior package's verification was
`tsc` + `vitest` + code review only, which this bug would never surface.

**Leading remaining lead, not yet acted on:** this machine has exactly one
Node version installed — **v26.13.0** (Homebrew, installed 2025-11-08) —
with no `nvm`/`n` available to test an alternative. React Native 0.81.5
only declares `"engines": { "node": ">= 20.19.4" }`, a floor, not a tested
ceiling; Node 26 is far newer than what this exact Expo 54 / React Native
0.81.5 / Metro / Hermes / New-Architecture (`newArchEnabled: true`) stack
has likely ever been validated against, and React Native's own codegen
step (which runs under Node during `pod install` to generate native
bridging code from the JS side) is a plausible place for a Node-version
regression to produce exactly this class of "a context object resolved to
undefined at native-bridge boundary" failure. **This was not tested in
this pass**: installing or switching the Node version is a machine-wide,
shared-environment change (this machine has other concurrent work in
progress, including unrelated uncommitted changes in the primary working
directory), and making that change unilaterally was judged to be its own
decision needing a nod first, not a "smallest reliable correction" to just
apply quietly. Recommended next step: install an LTS Node (e.g. 22.x) via
Homebrew or `nvm`, rebuild in a scratch worktree exactly as in step 6
above, and see if the crash clears — this is a cheap, reversible,
non-destructive test.

Further root-causing beyond this point is new, separate work this report
recommends but does not attempt in this pass, per the judgment above.

No code changes were made to the actual Rotation implementation as part
of this investigation; `git status`/`git diff` in the Rotation worktree
confirm it is byte-identical to its last real commit plus the two Phase 7G
documents (section 7). All diagnostic work happened in the separate,
disposable `/tmp/rotation-crash-diag/build10-clean` worktree, which can be
removed (`git worktree remove`) once this lead is acted on or discarded.

## 4. Phase 7C — screenshot review

**Not completed, for the reason above.** See
`ROTATION_PACKAGE_7_SCREENSHOT_MANIFEST.md` for the full, honest record:
only home-screen/dialog/crash evidence could be captured; none of the 12
approved interaction flows, and none of the conflict/empty/loading/error
states, were reachable. No static or component preview is substituted or
represented as a real device screenshot anywhere in this effort.

## 5. Phase 7D — live end-to-end functional verification

**Not completed, for the same reason.** The full lifecycle (plan →
confirm → counter → care → laundry → pressing → pickup → handoff →
exclusion → future-conditional generation → delay → conflict → returns →
re-entry → correct/undo → reconciliation) could not be driven through the
actual running app, because the app does not reach a running state. This
is a genuine gap, not a silently-skipped formality — it is called out
explicitly rather than inferred from passing unit tests, which is
precisely the distinction the authorization asked this phase to make.

## 6. Phase 7E — pre-Rotation regression verification

**Not completed, for the same reason.** Sketch rendering, photos,
carousel, the Immersive Outfit Viewer, Home, Looks/History, Closet,
Build from closet, Style a piece, Ask a Stylist, outfit variants, and the
B4/F7 sartorial-restraint behavior could not be exercised live. B4/F7's
call sites were, however, independently re-confirmed unchanged at the
source level as part of Package 6's own verification and remain unchanged
through all of Package 7's commits (confirmed again via
`git diff --stat` on `closet-outfit-generation-service.ts` and
`trip-day-generation-service.ts` across 7A/7F — no hits).

## 7. Phase 7F — migration & older-application compatibility

**Complete.** Full detail in `ROTATION_PACKAGE_7F_MIGRATION_COMPATIBILITY.md`
(commit `e732b08f`), summarized: a disposable copy of the real,
production-representative database backup
(`vesture-db-backup-2026-12-14-2004.db`, 294 real closet items, 68 real
saved outfits) was migrated through the real `0006`-`0011` chain via the
real drizzle migrator, then opened and both read from and written to
using build 11's own real schema/client code
(`integration-worktree`, confirmed to be build 11's exact source).
Result: zero errors, zero data loss, the migration is idempotent, and
build 11 neither sees nor clobbers Rotation's new columns when operating
on an already-migrated database. The recommended rollback path
(reinstall an older binary against the same migrated database) is
concretely proven safe; restoring a pre-migration backup is explicitly
documented as NOT equivalent (it would lose every post-migration wear/care
record). This phase is entirely code/data-level and is unaffected by the
Phase 7B launch-crash finding.

## 8. Phase 7G — release candidate checkpoint and preparation

- **Test suite, re-run fresh for this report**: `tsc --noEmit` → 0
  errors. `vitest run` → **268/268 test files, 2271/2271 tests, 0
  failed**. (Package 6's own verification showed 268/268 files, 2259/2259
  tests; the delta of 12 new passing tests comes from Phase 7A's four
  regression tests plus Phase 7F's confirmation that the existing
  migration-integrity suite is unchanged and still green.)
- **Canonical lineage**: confirmed via `git merge-base --is-ancestor
  da7ad80e HEAD` (clean ancestor) and `git merge-base HEAD da7ad80e` ==
  `da7ad80e312c151c18b548e0a5f399c80c50a33c` exactly. 39 commits ahead,
  122 files changed, +34,329/-120 lines, entirely additive. No commit in
  this range touches `development/local-first`, the preserved build-11
  artifacts, or any other recovery artifact — confirmed via `git status`
  showing only the two new Phase 7G documents and the pre-existing
  `node_modules` symlink as untracked.
- **Non-destructive integration plan**: finalized at
  `ROTATION_INTEGRATION_PLAN.md`. Plan only — nothing in it has been
  executed. No push, no merge.
- **Next build identifier**: `RELEASE_LEDGER.json` records only build
  `10` (the owner-accepted G0-G7 baseline). Build `11` exists as a real,
  provenance-recorded artifact
  (`consolidated-release-candidate/PROVENANCE.md`) but was never
  installed or entered in the ledger, and this worktree's own
  `app.config.ts` still carries `buildNumber: '11'` unchanged (inherited
  from the `da7ad80e` base — Rotation never bumped it). **The next unused
  build identifier is 12** — reusing "11" would collide with the
  already-provenanced build-11 candidate's own distinct content. This
  worktree's build number should be bumped to `12` at the point an actual
  release candidate is cut from it (not done in this pass, since the
  underlying launch-crash blocker makes any such binary non-functional
  today).
- **Release binary + provenance manifest**: the Release-configuration
  `.app` compiled in Phase 7B (`/Volumes/MacDrive/Xcode/DerivedData/Build/
  Products/Release-iphonesimulator/Vesture.app`) is already a real,
  from-this-tip artifact mirroring build 11's own provenance precedent —
  it is explicitly NOT presented as a working release candidate, since
  Phase 7B's own finding is that it crashes on launch. A genuine release
  binary + provenance manifest (matching `PROVENANCE.md`'s format) should
  be prepared only once the launch-crash blocker is fixed and an actual
  successful launch has been demonstrated.
- **Physical-device procedure**: finalized at
  `ROTATION_PHYSICAL_DEVICE_PROCEDURE.md`, now explicitly listing the
  launch-crash finding as an unresolved pre-condition (new §0) ahead of
  every other pre-condition. Plan only — nothing executed, no device
  touched.
- **Release-candidate checkpoint**: tagged locally (not pushed) as
  `rotation-r0-package7-verification-pass` at this report's own final
  commit — a record of "code-complete and test-green, functional
  verification blocked by an external, pre-existing defect," not a claim
  of "ready to ship."

## 9. Test / TypeScript results (summary)

| Check | Result |
|---|---|
| `tsc --noEmit` | 0 errors |
| `vitest run` | 268/268 files, 2271/2271 tests passing |
| Migration integrity suite | Green, unchanged (re-confirmed in 7F) |
| B4/F7 call sites | Unchanged (re-confirmed via diff across 7A/7F) |

## 10. Implementation commits (this phase)

```
4d92c244  Package 7A.1 — never silently exclude a pinned trip anchor
140c7bb3  Package 7A.2 — render the deferred availability caption
66fdca78  Package 7A.3 — generation enforcement backstop evidence
fa762b73  Package 7A.4 — tied closet matches never claim false confidence
e732b08f  Package 7F — real-backup, real-build-11 migration compatibility
<new>     Package 7 — consolidated report, screenshot manifest, finalized
          integration plan and physical-device procedure (this commit)
```

## 11. Remaining limitations / deviations

- **Phases 7C, 7D, 7E are not complete**, blocked by a newly discovered,
  pre-existing (not Rotation-caused) simulator launch crash. This is a
  genuine gap in release verification, disclosed plainly rather than
  worked around or inferred-as-fine from passing unit tests.
- **The launch-crash root cause is identified as environment-level and now
  much more rigorously proven (see section 3, step 6) but still not fixed**
  — the leading lead (this machine's sole Node v26.13.0 installation,
  far newer than this RN/Expo/Metro stack's tested range) was identified
  but not acted on, since changing the machine's Node install is a
  shared-environment decision this pass held rather than applying
  unilaterally.
- **No physical-device work was attempted**, per the authorization's own
  boundary.
- **Build 11's own separate owner acceptance remains outstanding**,
  unrelated to and unresolved by this pass.
- Every other limitation previously disclosed in Packages 1 through 6's
  own reports stands unchanged; none of them are affected by this pass.

## 12. Explicit stopping point

Physical-device deployment and build 11's own owner acceptance both
remain separately outstanding and require new, separate, explicit
authorization from Karim — neither was attempted here, and this report's
own finding (a launch-crash blocking live verification) is itself a
reason that authorization should not be sought until the blocker is
understood and fixed. No code was pushed, no branch was merged, no
preserved artifact was modified, and no live data was touched at any
point in this phase.

# Project Rotation Package 7 — Screenshot Manifest

**Status: Phase 7C could not be completed as authorized.** None of the 12
approved interaction flows could be captured, because the app crashes
immediately on every launch attempt before any of its own screens render
(see the consolidated Package 7 report, Phase 7B/7C section, and the root
cause investigation below). This manifest exists to honestly record what
WAS and was NOT captured — no static/component preview is substituted or
presented as a real device screenshot anywhere in this effort.

## What was actually captured (real simulator screenshots, all via
`xcrun simctl io <udid> screenshot`)

All of the below show the iOS Simulator home screen or a system dialog —
none show any Vesture app content, because the app never successfully
reached its own first frame in any of these attempts.

| # | File (under `/tmp/rotation-p7c-screenshots/`, not committed — scratch evidence) | What it shows |
|---|---|---|
| 1 | `00-current-state.png` | Home screen, app not running (fork resumed here) |
| 2 | `01-launch.png` | Home screen after `simctl launch` — app did not foreground |
| 3 | `02-open-deeplink.png` | "Open in Vesture?" system dialog after a dev-client deep link |
| 4 | `03-after-open-tap.png` | Back at home screen after tapping Open — app opened and crashed before this screenshot |
| 5 | `04-tap-icon.png`, `05-tap-icon2.png` | Home screen after tapping the Vesture icon directly — same crash |
| 6 | `06-quarantine-test.png` | Home screen after quarantining the new Care-dashboard route files — crash persisted (rules out those files) |
| 7 | `07-build11-sanity.png` (not reached — install succeeded, launch itself failed for an unrelated reason, see below) | N/A |
| 8 | `09-noop-test.png`, `10-noop-metro-test.png` | Home screen after neutralizing the new Workstream G launch-reconciliation call — crash persisted (rules out that code) |
| 9 | `11-baseline-test.png` | Home screen running the **pre-Rotation canonical tip (`da7ad80e`)** via a side-by-side Metro instance — same crash, proving this is not a Rotation regression |
| 10 | `12-clearcache-test.png` | Home screen after a `--clear` Metro cache rebuild of the same pre-Rotation baseline — same crash, ruling out a stale cache |
| 11 | `13-fresh-sim-test.png` | Home screen on a brand-new, never-before-used simulator device — same crash, ruling out simulator-instance corruption |

Crash reports corroborating every attempt above are preserved at
`~/Library/Logs/DiagnosticReports/Vesture-2026-12-15-*.ips` (nine separate
crashes across all launch attempts in this effort, all with an identical
signature).

## Follow-up investigation (after Karim's crash-remediation authorization)

A materially stronger test was run to close two real gaps in the above
(all of it shared this worktree's symlinked `node_modules` and step 9
reused the same already-running Metro on port 8081): a brand-new worktree
was built from `b5f68a556fc2afb65e1c30a551bd55e6033779a4` (the owner-
accepted build-10 baseline) with a genuine `npm ci`, a fresh prebuild, and
a Release build run on an isolated Metro port (8092). It still crashed,
identically — screenshots at `/tmp/rotation-crash-diag/screenshots/`
(`build10-after-open.png`, `build10-launch2.png`, both showing the app
bouncing straight back to the home screen) and the matching JS error text
in `/tmp/rotation-crash-diag/expo-run-ios-port8092.log`. This is stronger,
not weaker, proof that the defect is environment-level: it is not this
worktree, not the symlink, not Rotation's code, not even specific to this
pre-Rotation tip — it reproduces on the actual previously-accepted
baseline when freshly and independently rebuilt today. See the
consolidated report's section 3 for the leading remaining lead (this
machine's sole Node v26.13.0 install) and why it wasn't acted on in this
pass.

## Why none of the 12 flows could be captured

The app's JS layer throws `TypeError: Cannot read property 'ErrorBoundary'
of undefined` inside `expo-router`'s own `ContextNavigator`/`ExpoRoot`
mount — i.e. before any Vesture screen, including `app/index.tsx`, ever
renders. This is an unhandled JS exception that native code (via
Crashlytics' terminate handler) converts into a `SIGABRT`. It reproduces
identically across every variable this investigation could control:
Release-embedded bundle vs. a live Metro connection, warm vs.
`--clear`ed Metro cache, the existing "Rotation-P7-Verify" simulator vs.
a brand-new one, and — most importantly — **the current Rotation tip vs.
a from-scratch build of the pre-Rotation canonical tip (`da7ad80e`)**.
That last test is conclusive: this is a pre-existing environment/toolchain
issue, not something Project Rotation introduced, and not something any
package before this one could have caught, because none of them actually
launched the app on a simulator or device before now.

This finding does not call into question any of Rotation's own code —
all of it continues to type-check and pass its full test suite (see the
consolidated report) — but it does mean Phases 7C, 7D, and 7E's
live/on-device verification could not be performed, and that a
physical-device install (an explicitly separate, not-yet-authorized step)
would very likely hit the same crash today.

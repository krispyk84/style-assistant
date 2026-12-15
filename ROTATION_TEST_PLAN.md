# Project Rotation — Workstream D: Test Plan

Status: **fixtures + plan only**. No wear-tracking/care production code was
implemented in this pass. 16 scenarios from the spec, mapped below to real
fixture files already written in this worktree.

## How to read "pending" vs. "passing"

Two different kinds of file live in this worktree's test trees:

- **Genuinely passing today**: `lib/db/__tests__/rotation-r0-migration-integrity.test.ts`
  (4 tests, covers scenarios 15–16). Confirmed via `npx vitest run` — part
  of this worktree's 247-file / 2075-test green run.
- **Forward-looking, self-skipping**: the other 6 files (29 `it` blocks
  across them) target modules that don't exist yet (Package 1–4 of
  ROTATION_DATA_MODEL.md §7). Each one dynamically probes for its target
  module and reports itself as **SKIPPED with a console warning** — never
  FAILED — when the module is missing, via the shared
  `lib/__tests__/rotation-r0-pending-module.ts` helper (or, for
  `care-schedule.rotation-r0.test.ts`, a direct check for the two specific
  new exports on the real, already-existing `lib/week-days.ts`). Running
  `npx vitest run` on this worktree right now reports `247 passed | 6
  skipped (253)` files — not a single failure. Once a package from A's
  dependency order lands, the matching file(s) start exercising real
  assertions immediately, with no changes needed to the test file itself.

## Scenario → fixture map

| # | Scenario | Fixture file | Target module (not yet built, except #15/16) |
|---|---|---|---|
| 1 | Logging an unchanged outfit | `lib/wear-tracking/__tests__/wear-service.rotation-r0.test.ts` | `lib/wear-tracking/wear-service.ts` |
| 2 | Logging a modified outfit | same file | same |
| 3 | Duplicate submission prevention | same file | same |
| 4 | Multiple outfits worn same day | same file | same |
| 5 | Wear-record correction and undo | same file | same |
| 6 | Care threshold calculations | `lib/garment-care/__tests__/care-service.rotation-r0.test.ts` | `lib/garment-care/care-service.ts` |
| 7 | Home laundry → professional pressing | same file | same |
| 8 | Steam care without resetting counter | same file | same |
| 9 | Alternating Monday pickup calculations | `lib/__tests__/care-schedule.rotation-r0.test.ts` | 2 new exports on the real `lib/week-days.ts` |
| 10 | Friday expected returns | same file | same |
| 11 | Partial, early, delayed returns | `lib/garment-care/__tests__/care-service.rotation-r0.test.ts` (3 sub-cases) | `lib/garment-care/care-service.ts` |
| 12 | Offline / cold-launch date reconciliation | `domain/care/__tests__/reconcile-care-batches.rotation-r0.test.ts` | `domain/care/reconcile-care-batches.ts` |
| 13 | Availability-aware recommendations | `domain/closet/__tests__/garment-availability.rotation-r0.test.ts` | `domain/closet/garment-availability.ts` |
| 14 | Future planner conflicts | `lib/availability/__tests__/week-plan-conflicts.rotation-r0.test.ts` | `lib/availability/week-plan-conflicts.ts` |
| 15 | SQLite migration integrity | `lib/db/__tests__/rotation-r0-migration-integrity.test.ts` | — (passes today) |
| 16 | Rollback compatibility | same file | — (passes today) |

## Notes on fixture design choices

- **Scenario 3/4** are the one pair that most directly encodes
  ROTATION_DATA_MODEL.md §4's idempotency rule: a second `logWearEvent`
  call for the SAME planned day must return the same row id (upsert), while
  two ad-hoc calls on the same day must produce two genuinely separate
  rows. Getting this distinction wrong in either direction is the most
  likely real implementation bug, so both directions are asserted directly
  against row counts, not just return values.
- **Scenario 5**'s undo/correction fixture also asserts the garment wear
  counter is reversed and reapplied, not just that the row is
  deleted/edited — ROTATION_DATA_MODEL.md §4 calls this out explicitly as
  "the one place the service layer needs real care," so the fixture holds
  the implementation to that, not just to CRUD correctness.
- **Scenario 8** is the one the spec names most specifically ("steam care
  without resetting cleaning counters") — the fixture asserts the counter
  explicitly stays unchanged after a steam task and explicitly resets after
  a dry-clean task, rather than only checking one side.
- **Scenario 11** is split into 4 sub-cases (full return, partial return,
  early return, delayed return) rather than one combined test, because
  ROTATION_AVAILABILITY_CONTRACT.md and ROTATION_DATA_MODEL.md both treat
  batch-status rollup as service-computed, not UI-set — each sub-case
  pins one rollup transition independently.
- **Scenario 12**'s idempotent-rerun check (running the reconciliation
  twice on the same cold-launch date) directly targets
  ROTATION_DATA_MODEL.md §4's "safe to run more than once per day" claim —
  this is the kind of property that's easy to state and easy to silently
  violate (e.g. by re-stamping `returnNote` with a new timestamp on every
  run), so the fixture checks for exact equality across two runs, not just
  "no error."
- **Scenario 14**'s read-only assertion (`structuredClone` the input plan,
  call the function, assert deep-equality against the clone) directly
  encodes ROTATION_AVAILABILITY_CONTRACT.md's explicit requirement that
  this check "never auto-removes or auto-swaps a planned day on its own" —
  a mutation of the input would be the most likely way an implementation
  accidentally violates that.

## What this plan deliberately does not cover

- **B4 / F7 variant re-validation** — already shipped on
  `development/local-first` (see ROTATION_AVAILABILITY_CONTRACT.md's
  correction); out of scope for new Rotation fixtures since it isn't
  Rotation work.
- **UI-level interaction tests** for Workstream B's 12 screens — those
  belong with Workstream B's own deliverable, not this one; this plan
  covers domain/service-layer behavior only.
- **Generation-pipeline wiring tests** (Package 6, deliberately last in
  A's dependency order) — not fixtured here since ROTATION_AVAILABILITY_
  CONTRACT.md's own 5 enforcement points are themselves the acceptance
  criteria for that package; duplicating them here would just be the same
  list twice.

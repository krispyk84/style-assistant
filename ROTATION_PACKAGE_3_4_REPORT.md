# Project Rotation — Packages 3 & 4 Implementation Report

Branch `feature/project-rotation-r0-implementation`, worktree
`rotation-r0-implementation-worktree`. Built directly on top of the
accepted Packages 1-2 tip (`48296d00`) — those three commits are
untouched. Two new commits: `d349ff25` (Package 3) and `a8f24a16`
(Package 4). No push, no device/simulator touch, no paid AI call, no
modification to any real database, no production UI or
generation-pipeline wiring.

## 1. Care-service architecture and interfaces

**`domain/closet/garment-care-defaults.ts`** (new, pure, no RN/DB
dependency) — per-garment-group `GarmentCareProfile` (an ordered list of
`{ taskType, mandatory, resetsWearCounter }` steps plus a
`defaultWearsBeforeClean` threshold), keyed off the existing
`CATEGORY_TO_GROUP` taxonomy. An unmapped category gets
`DEFAULT_CARE_PROFILE` — no automatic care, no threshold — never a
blanket washable/steamable assumption. `ACCESSORY_GARMENT_GROUPS`
(watch/bag/belt/tie/scarf/hat/sunglasses) are explicitly excluded from
automatic care by default; a manual `queueCareTask` call still always
works for any garment. `resolveEffectiveCareMethod` lets an individual
garment's `careMethodOverride` (including `'none'`) replace the category
default entirely.

**`lib/garment-care/care-service.ts`**
```ts
recordWear(closetItemId, db, now?)                          // connects to Package 2's logWearEvent
getWearsSinceClean(closetItemId, db)
needsCare(closetItemId, db)                                  // false if careMethodOverride === 'none', or no threshold
setCareOverride(closetItemId, { careMethodOverride?, wearsBeforeCleanOverride? }, db)
setManualAvailabilityOverride(closetItemId, 'unavailable' | null, db)
queueCareTask(closetItemId, taskType, db, { batchId?, now? })  // duplicate-active-task-safe
completeCareTask(taskId, db, { completedOn?, now? })
cancelCareTask(taskId, db, now?)
postponeCareTask(taskId, db)                                  // in-progress -> queued, never cancelled
skipOptionalCareStep(taskId, db, now?)                        // refuses a mandatory step
getCareTaskHistory(closetItemId, db)
createProfessionalCareBatch({ pickupDate, returnOffsetDays?, expectedReturnDate?, expectedReturnTime? }, db)
getBatch(batchId, db)                                         // lazy 'returned' rollup — see §2
getBatchesNeedingRollup(db) / getBatchesNeedingLaunchReconciliation(asOfDateKey, db)
reconcilePastDueBatches(asOfDateKey, db)                      // the only producer of 'partially-returned'/'delayed'
correctAssumedReturn(batchId, { confirmedReturnDate } | { stillOutstanding: true }, db)
```

**`domain/care/reconcile-care-batches.ts`**
```ts
reconcileCareBatchesOnLaunch(asOfDateKey, db, { autoAssumeReturn?, now? })
getBatchStatus(batchId, db)
seedBatchForTest(...)   // test-only scaffolding
```

**`lib/week-days.ts`** gained `isScheduledPickupDate(dateKey, schedule)`
and `computeExpectedReturnDate(pickupDateKey, returnOffsetDays)` — pure
calendar math, no DB/AsyncStorage dependency (verified DST-correct, §4).

**`lib/app-settings-storage.ts`** gained `careServiceSchedule` (undefined
until Karim actually configures one — never an invented anchor date),
`careServiceReturnOffsetDays` (default 4), `careServiceReturnTime`
(default `"18:00"`), `careServiceAutoAssumeReturn` (default `true`).
`care-service.ts` and `reconcile-care-batches.ts` have **no** dependency
on this file or AsyncStorage at all — a future caller (Package 5) reads
these preferences and passes them in explicitly.

## 2. Wear-to-care reconciliation behavior

Connected to Package 2's wear service through the seam it left:
`recomputeGarmentProjection` is now exported from `wear-service.ts`
specifically for `completeCareTask` to call after writing a new
`lastCleanedAt`. `recordWear` connects the care-service's own tests to
the real `logWearEvent` entry point rather than a second counter
mechanism.

Duplicate-active-task prevention: a second `queueCareTask` call for the
same garment + task type while one is still queued/in-progress returns
the existing row unchanged. A completed task never blocks a fresh queue
of the same type.

**Backdated wear vs. already-completed care** (the named trickiest
property): `wearsSinceClean` is always recomputed from live
`wear_events`/`wear_event_items` history filtered by the garment's
`lastCleanedAt` (Package 2's own design) — a wear dated before the last
cleaning never counts, whether it was logged before OR after the fact,
and correcting an old wear event re-derives the same correct answer.
Verified end to end with controlled dates in
`lib/garment-care/__tests__/care-wear-reconciliation.test.ts`: a wear on
2026-12-01, a cleaning completed 2026-12-10, a correction to the 12-01
event, and a newly-logged backdated 12-05 wear all correctly stay
excluded from the counter, while a 12-12 wear (after cleaning) counts.

Accessories never get an automatically-created task (tested); a manual
`queueCareTask` call always succeeds regardless of category.

## 3. Multi-step care modeling

Each category profile is an ORDERED list of independent `care_tasks`
rows (not one row with sub-steps, confirming Workstream A's §5.4
default). The named example — dress shirt: mandatory `home-laundry` then
optional `professional-press` — is `GARMENT_CARE_PROFILES.shirt`.
Completing the laundry task never completes the press task (they're
separate rows). `skipOptionalCareStep` lets a garment be marked wearable
without completing an OPTIONAL step (cancels it rather than completing
it, so it's never silently counted as done) and explicitly **refuses** to
skip a mandatory step, throwing rather than silently no-opping.

## 4. Professional-care scheduling and batch behavior

`isScheduledPickupDate`/`computeExpectedReturnDate` implement the
fortnightly-cadence math exactly against the pre-written acceptance
fixture (a real Monday anchor, every-other-week "on", Monday pickup →
Friday (+4 day) return) — **no hardcoded anchor date** anywhere; the
anchor is always caller-supplied. Verified DST-correct with two new
tests spanning both the 2026 US spring-forward (2026-03-08) and
fall-back (2026-11-01) transitions, via UTC-noon-anchored week-counting
and local-component date arithmetic — neither loses or gains a day
across the lost/repeated hour.

A garment becomes "sent out" only when its care task is queued with a
batch id (`queueCareTask(..., { batchId })`) — never implicitly. Batch
status is **always** a rollup: `getBatch` lazily promotes to `'returned'`
the instant every one of a batch's CURRENT (non-cancelled) tasks is
done, and `reconcilePastDueBatches` is the only place `'partially-
returned'` or `'delayed'` get produced, since those need an "as of"
date `getBatch` doesn't take. Partial returns, early returns (before the
expected date, not flagged delayed), and delayed returns (past due,
nothing done) are all covered by the pre-written fixture (§7).

**A real bug was caught and fixed here** — see §9.1.

## 5. Availability resolver and future-date semantics

`domain/closet/garment-availability.ts` carries two contracts (module
comment explains the split in full):
- `resolveAvailability`/`scopeClosetItemsToAvailability` — the minimal,
  pure, synchronous pair matching the pre-written fixture exactly
  (reads only `availabilityStatus`/`expectedAvailableAt`, now also
  checking the new `manualAvailabilityOverride` first). This is the
  literal Package 6 pool-filter interface.
- `resolveDetailedAvailability` — the full ten named states (available,
  available-future, optional-care-due, mandatory-care-outstanding,
  awaiting-professional-care, sent-out, expected-return, delayed-return,
  manually-unavailable, unknown-historical-care), date-aware via an
  optional `forWearDateKey` distinct from `asOfDateKey` — asking about a
  genuinely future date resolves `available-future` for a garment
  currently out but due back in time; asking about "right now" (the
  default) never auto-promotes a stale status, that's
  `reconcileCareBatchesOnLaunch`'s job.

"Unknown historical care" (no availabilityStatus, no wear/care history
at all) resolves `isAvailableNow: true` — confirmed by direct test — so
migrated-but-never-touched garments are never made unavailable.
`InsufficientAvailableInventoryError` mirrors `wardrobe-scope.ts`'s
`CollectionCannotSupportError` as the stable Package 6 interface.

## 6. Planned-outfit conflict detection

`lib/availability/week-plan-conflicts.ts`'s
`findWeekPlanAvailabilityConflicts(plan, asOfDateKey, db)` — read-only
(verified: the input plan is never mutated, nothing is written to the
database), flags a planned day whose garment is currently unavailable
and not expected back before that day (or has no known return date at
all). Matches the pre-written fixture exactly. Not wired into Week or
any other screen in this pass.

## 7. Test results and skipped-test reconciliation

Independently re-run by me just now:

- **`tsc --noEmit`: 0 errors.**
- **`vitest run`: 260 test files passed (260), 2180 tests passed (2180), 0 skipped, 0 failed.**

Before this pass (Packages 1-2 tip): 251 passed/5 skipped files (256),
2104 passed/24 skipped tests (2128).

All 6 previously-skipped Rotation files are now fully active with real
assertions and zero remaining skips:

| File | Before | After |
|---|---|---|
| `lib/garment-care/__tests__/care-service.rotation-r0.test.ts` | 8 skipped | 8 passing |
| `lib/__tests__/care-schedule.rotation-r0.test.ts` | 6 skipped | 6 passing |
| `domain/care/__tests__/reconcile-care-batches.rotation-r0.test.ts` | 3 skipped | 3 passing |
| `domain/closet/__tests__/garment-availability.rotation-r0.test.ts` | 4 skipped | 4 passing |
| `lib/availability/__tests__/week-plan-conflicts.rotation-r0.test.ts` | 3 skipped | 3 passing |

(The 6th row from the prior register, `wear-service.rotation-r0.test.ts`,
was already activated in Package 2.)

**New real coverage added this pass** (beyond the pre-written fixtures):
`domain/closet/__tests__/garment-care-defaults.test.ts` (12 tests),
`lib/garment-care/__tests__/care-service.test.ts` (14 tests — duplicate-
task prevention, accessory exclusion, optional/mandatory skip behavior,
postpone, the caught batch-rollup-ordering bug's regression test,
`correctAssumedReturn` both directions, manual availability override,
the `careMethodOverride: 'none'` individual override),
`lib/garment-care/__tests__/care-wear-reconciliation.test.ts` (1 test,
the backdated-wear-vs-completed-care property end to end),
`domain/closet/__tests__/garment-availability.test.ts` (16 tests — the
full ten-state contract individually, manual override, the error class),
plus DST tests added to `lib/__tests__/week-days.test.ts` and new
coverage in `lib/__tests__/app-settings-storage.test.ts` for the new
preferences, and two new assertions in `lib/db/__tests__/rotation-r0-
migration-integrity.test.ts` for migration 0009's columns.

No generation-pipeline-wiring tests were added (Package 6, out of scope
per the R0 test plan's own stated exclusion — nothing to activate there).

**No existing test was suppressed, weakened, or deleted.**

**B4/F7 independent re-verification** (direct code read, this branch,
this pass — neither file was touched): `closet-outfit-generation-
service.ts`'s `generateOutfitVariationsLocally` still calls
`resolveChoiceOutfits({ ..., fixedItemIds: keepItemIds })`; `trip-day-
generation-service.ts` still builds `itemIds = [...validKeepIds,
...swapIds]` before `enforceTorsoLayerCompatibility(bySlot, ...,
new Set(validKeepIds))`, with the `F7` comment intact. Unchanged, no
disagreement with the Packages 1-2 report.

## 8. TypeScript verification

`tsc --noEmit` → **0 errors**, run directly by me (`env -u NODE_OPTIONS
npx tsc --noEmit`) against the tip of this pass's second commit
(`a8f24a16`). The 5/8 module-not-found errors present at earlier
checkpoints are gone — every module the active project imports now
exists.

## 9. Deviations and unresolved product decisions

1. **A real ordering bug, caught and fixed.** An earlier version of
   `completeCareTask` auto-rolled a professional-care batch to
   `'returned'` the instant every CURRENTLY-EXISTING task in it was
   done. Workstream D's own scenario 11b (two garments in one batch,
   queued at different times) caught this directly: completing the
   first garment's task closed out the whole batch before the second
   garment was even queued. Fixed by moving ALL batch-status promotion
   out of `completeCareTask` entirely — it now only ever happens via
   `getBatch`'s lazy, read-time rollup or the explicit
   `reconcilePastDueBatches` pass.
2. **A known, disclosed limitation of that fix, not itself a bug**:
   because the rollup is read-time-lazy, a batch legitimately reads as
   `'returned'` if `getBatch` is queried while only some of its
   eventually-intended garments have been queued into it (this is
   exactly what the single-task scenarios 11a/11c require). There is no
   way to distinguish "this is genuinely the only garment in this
   batch" from "more garments are coming" without the schema tracking
   an upfront intended-item list or count, which nothing in the R0 spec
   calls for. Flagging as an open product question for Package 5: should
   a batch's garment membership be finalized explicitly at creation
   (e.g. `createProfessionalCareBatch({ pickupDate, itemIds })`) rather
   than grown incrementally via separate `queueCareTask` calls, to
   remove this ambiguity for real multi-garment drop-offs?
3. **Migration 0009 bundles Package 4's `manual_availability_override`
   column together with Package 3's `professional_care_batches` columns**
   in one additive migration, rather than two separate files — both
   were designed and generated together in this pass; splitting them
   would add paperwork without changing behavior.
4. **`careMethodOverride` is now actually consulted** (§1) — Package 1's
   schema defined this column but nothing read it until this pass wired
   it into `needsCare` via `resolveEffectiveCareMethod`. Not a deviation
   from the spec, just noting the column went from inert to load-bearing
   in this pass.
5. **No unresolved product decisions remain outstanding from Package
   3/4's own scope** — every open question Workstream A/C originally
   flagged was already resolved by Karim's Package-1/2 and Package-3/4
   approval documents.

## 10. Readiness for Package 5 (User Interface)

**Ready**: every domain/service-layer primitive Package 5's screens need
already exists and is tested — wear confirmation (Package 2), care-task
lifecycle and professional-care batches (this pass), the full
availability-state contract and planned-outfit conflict detection (this
pass). `app-settings-storage.ts`'s new preferences are ready for a
settings screen to read/write. The Closet tools-hierarchy navigation
entry point, the actual UI screens (ROTATION_INTERACTION_SPEC.md's 12
screens), and wiring `findWeekPlanAvailabilityConflicts` into Week's own
data hook are Package 5's own work — nothing in this pass reaches any
screen.

**Not ready / explicitly out of scope here**: the generation-pipeline
wiring (Package 6) that would actually call
`scopeClosetItemsToAvailability`/`InsufficientAvailableInventoryError`
from the three real generation choke points; a background/scheduled
trigger for `reconcileCareBatchesOnLaunch` (it's written and tested but
not called from `app/_layout.tsx`'s startup sequence yet — that single
call-site wiring is a one-line Package 5 task, deliberately left undone
since this pass has no UI/startup package to land it in).

---

Stopping here, at the Package 5 approval gate, per the authorization
document. Nothing has been wired into any screen, the Closet tools menu,
or any generation pipeline. No migration has touched a real device
database. No paid AI call was made. Awaiting review of §9's deviations
and approval to begin Package 5 (User Interface).

# Project Rotation — Packages 1 & 2 Implementation Report

Branch: `feature/project-rotation-r0-implementation`, worktree
`rotation-r0-implementation-worktree`, created off `43c03950` (the R0
planning tip, merge-base-verified against `origin/development/local-first`
@ `da7ad80e`). Three commits: `33f1aafd` (Package 1), `7e9afa92` (Package
2), and this report. No push, no device/simulator touch, no paid AI call,
no modification to any real database.

## 1. Final schema and migration changes

Three additive migrations, generated via `drizzle-kit generate` (not
hand-written) so they match this repo's real tooling exactly — confirmed
byte-equivalent in substance to Workstream D's dry-run drafts:

- **`0006_garment_care_columns.sql`** — 7 new nullable columns on
  `closet_items`: `wears_since_clean` (default 0), `last_worn_at`,
  `last_cleaned_at`, `availability_status`, `expected_available_at`,
  `care_method_override`, `wears_before_clean_override`.
- **`0007_wear_tracking.sql`** — `wear_events` (`id`, `worn_date`,
  `source_type`, `source_week_plan_item_id` FK → `week_plan_items.id`
  `ON DELETE SET NULL`, `outfit_label`, `was_modified`, `notes`,
  timestamps, `deleted_at`) and `wear_event_items` (`id`,
  `wear_event_id` FK → `wear_events.id` `ON DELETE CASCADE`,
  `closet_item_id` FK → `closet_items.id` `ON DELETE SET NULL`,
  `item_label_snapshot`, `role`, `was_planned`, `created_at`), plus their
  indexes. No unique index on `(source_week_plan_item_id, worn_date)` —
  deliberately, per ROTATION_DATA_MODEL.md §2 (SQLite/Drizzle has no
  partial-index syntax here, and a blanket constraint would wrongly block
  legitimate multiple ad-hoc wears on one day); enforced in the
  repository's upsert instead.
- **`0008_garment_care_tasks.sql`** — `professional_care_batches` and
  `care_tasks` (FK → `closet_items.id` `ON DELETE CASCADE`, FK →
  `professional_care_batches.id` `ON DELETE SET NULL`), plus indexes.

`DB_SCHEMA_VERSION` bumped `6` → `9` (`lib/build-info.ts`), matching the
real journal entry count — `lib/__tests__/build-info.test.ts`'s existing
`DB_SCHEMA_VERSION` assertion passes against this directly, not a special
case.

**Deviation from the R0 doc's rollback guidance**: none — the
recommended rollback stays "install an older binary; it never reads the
new columns/tables," confirmed concretely (§5 below), and no destructive
`DROP COLUMN` path was added to production code.

## 2. Repository and wear-service interfaces

**`lib/db/repositories/wear-events.repository.ts`**
```ts
getWearEventById(id, db): Promise<WearEventRow | null>
getWearEventItems(wearEventId, db): Promise<WearEventItemRow[]>
getWearEventWithItems(id, db): Promise<WearEventWithItems | null>
getWearEventsByDate(wornDate, db): Promise<WearEventWithItems[]>
getPlannedWearEventForDay(sourceWeekPlanItemId, wornDate, db): Promise<WearEventRow | null>
upsertPlannedWearEvent(row, items, db): Promise<WearEventWithItems>   // true in-place upsert — stable id (see §3)
createAdHocWearEvent(row, items, db): Promise<WearEventWithItems>      // always a fresh row
softDeleteWearEvent(id, db): Promise<void>
replaceWearEventItems(wearEventId, items, wasModified, db): Promise<WearEventItemRow[]>
getActiveWearEventItemsForClosetItem(closetItemId, db): Promise<Array<{item, event}>>
```

**`lib/db/repositories/care-tasks.repository.ts`** /
**`professional-care-batches.repository.ts`** — plain CRUD + the
completed/started/cancelled-timestamp idempotency guard (`completeCareTask`
etc.), per ROTATION_DATA_MODEL.md §4. Deliberately no task-creation
defaults, batch-status rollup, or scheduling logic — that is Package 3.

**`lib/wear-tracking/wear-service.ts`**
```ts
logWearEvent(input: LogWearEventInput, db, now?: Date): Promise<WearEventWithItems>
listWearEventsForDate(wornDate, db): Promise<WearEventWithItems[]>
getGarmentWearCounter(closetItemId, db): Promise<number>
undoWearEvent(wearEventId, db): Promise<void>
correctWearEvent(wearEventId, { items }, db): Promise<WearEventWithItems>
// UnresolvedGarmentIdentityError, FutureWearDateError
```
One entry point (`logWearEvent`) serves both the fast (unchanged-outfit)
and exception (checklist) confirmation paths — they differ only in which
items/`wasPlanned` flags they pass, never in which function is called.

## 3. Deviations from the R0 specification

1. **`upsertPlannedWearEvent` is a true in-place upsert (stable event
   id), not delete-then-insert.** ROTATION_DATA_MODEL.md §4 only
   specified the upsert *key*, not literally mirroring
   `upsertWeekPlanItemForDay`'s delete-then-insert mechanics. I built it
   delete-then-insert first (matching that precedent, and wrote a
   repository test asserting the fresh-id behavior) — then, activating
   Workstream D's own pre-written `wear-service.rotation-r0.test.ts`
   fixture (scenario 3) surfaced that it requires a STABLE id across
   re-confirmation. Fixed the repository to update-in-place instead,
   and corrected the repository test to match. A revived (previously
   soft-deleted) row keeps its id too.
2. **Projection reconciliation is recompute-based, not incremental
   reverse-and-reapply.** §4 describes correction/undo as needing to
   "reverse and reapply" `wears_since_clean`/`last_worn_at`. The actual
   implementation recomputes both values from the live
   `wear_events`/`wear_event_items` history every time a garment's
   active rows could have changed — correctness-equivalent, and
   structurally immune to the exact drift bug §4 flags as the risk,
   rather than a mechanism that could itself drift if written wrong.
3. **Fixed a real, previously-undetected bug in shared Rotation test
   infrastructure.** `lib/__tests__/rotation-r0-pending-module.ts`'s
   `tryImportPendingModule` took a bare relative path string and ran the
   dynamic `import()` INSIDE itself — so the path resolved relative to
   `lib/__tests__/`, never the calling fixture's own directory. Every
   forward-looking fixture using the old form (all 6 of them,
   including wear-service's) would have kept reporting "skipped" forever
   even once its target module existed — confirmed directly: activating
   `wear-service.rotation-r0.test.ts` against the finished
   `wear-service.ts` still reported 5 skipped until this was fixed.
   Changed the helper to take a thunk (`() => import('../x')`) so the
   specifier resolves lexically in the caller; updated all 5 call sites
   (the 4 still-pending ones too, so they're ready the moment Packages
   3-4 land). This is infra, not product behavior — flagged here rather
   than folded silently into "implementation."
4. **One pre-written fixture's hardcoded date needed correcting, not the
   validation relaxing.** `wear-service.rotation-r0.test.ts`'s
   `seedPlannedDay` used a hardcoded `2026-12-21` — in the future by the
   time this package was actually implemented (today: 2026-12-15), which
   `logWearEvent`'s new future-date validation (approved decision #5)
   correctly rejected. Changed the fixture's date to a safely past one
   rather than weakening the validation.
5. **`logWearEvent`/`correctWearEvent` reject any item without a
   resolved `closetItemId`**, uniformly — not a separate "ambiguous
   identity" branch. This single rule is what the approval doc's "one-tap
   only when every garment has a confident match" and "never count
   suggested-but-unowned garments" both reduce to at the service layer:
   every wear_event_items row, from either path, always carries a real
   closet reference at submission time.

No other deviations. Garment-deletion behavior (decision #3), multi-step
care as independent rows (decision #4), and the professional-care-batch
rollup-as-service-computed convention (decision #1) are all represented
exactly as specified in the schema/repositories — none of that logic
itself is implemented yet (Package 3), by design.

## 4. Test results

**Before this pass** (R0 planning tip, `43c03950`): 247 passed / 6
skipped files (253), 2075 passed / 29 skipped tests (2104), 5 tsc
module-not-found errors (one per pending Package 1-4 module).

**After Package 1** (`33f1aafd`): 249 passed / 6 skipped files (255),
2090 passed / 29 skipped tests (2104) — net +2 files / +15 tests, all in
new migration-integrity and repository coverage; skip count unchanged
(wear-service itself not built yet).

**After Package 2** (`7e9afa92`, final — independently re-run by me just
now): **251 passed / 5 skipped files (256)**, **2104 passed / 24 skipped
tests (2128)**, **zero failures**. `tsc --noEmit`: **8 errors across
exactly 4 files** — `reconcile-care-batches.rotation-r0.test.ts`,
`garment-availability.rotation-r0.test.ts`,
`week-plan-conflicts.rotation-r0.test.ts`,
`care-service.rotation-r0.test.ts` (2 errors each: the `typeof import(...)`
type alias and the dynamic `import()` call, both now statically visible
since the pending-module helper fix made them lexical) — all Package 3/4
scaffolding, zero errors anywhere in the active Package 1/2 code.

One flaky, unrelated failure (a pre-existing analytics/usage-tracker test
referencing `requestId: 'req-primary'`) was observed on exactly one of
four full `vitest run` passes during this work and did not reproduce on
immediate re-run; it touches no Rotation file and was not investigated or
changed, per scope.

**Skipped-test register** (24 remaining, down from 29 — the 5 activated
are wear-service's):

| File | Skipped | Scenario(s) | Package |
|---|---|---|---|
| `lib/wear-tracking/__tests__/wear-service.rotation-r0.test.ts` | **0** (was 5 — ACTIVATED) | 1-5 | 2 (this pass) |
| `lib/garment-care/__tests__/care-service.rotation-r0.test.ts` | 8 | 6, 7, 8, 11 (4 sub-cases) | 3 |
| `lib/__tests__/care-schedule.rotation-r0.test.ts` | 6 | 9, 10 | 3 |
| `domain/care/__tests__/reconcile-care-batches.rotation-r0.test.ts` | 3 | 12 | 3 |
| `domain/closet/__tests__/garment-availability.rotation-r0.test.ts` | 4 | 13 | 4 |
| `lib/availability/__tests__/week-plan-conflicts.rotation-r0.test.ts` | 3 | 14 | 4 |

(Scenarios 15-16, SQLite migration integrity/rollback, were already real,
passing coverage before this pass and remain so — now against the real
shipped migrations rather than a dry-run copy, see §5.)

**New real coverage added this pass**: `lib/db/__tests__/wear-events.repository.test.ts`
(9 tests), `lib/db/__tests__/care-tasks.repository.test.ts` (5 tests),
`lib/wear-tracking/__tests__/wear-service.test.ts` (8 tests — the
acceptance gates the pre-written fixture didn't itself cover: future-date
rejection, unresolved-identity rejection, empty-item-list rejection,
accidental-duplicate-submission idempotency, multiple-outfits-per-day,
and planned-outfit/illustration non-mutation across both a confirm and a
correction).

**B4/F7 independent re-verification** (required by the authorization,
done by direct code read on this branch, not by trusting the prior
report): confirmed unchanged. `closet-outfit-generation-service.ts:531`'s
`generateOutfitVariationsLocally` still calls `resolveChoiceOutfits({...,
fixedItemIds: keepItemIds})`, which (`closet-outfit-resolution.ts:378-81`)
builds `fixedTorsoPieces` from the kept items and calls
`reconcileOutfitCompatibility` on the FULL combined set. Trip-day variants
(`trip-day-generation-service.ts:538-554`) still build `itemIds =
[...validKeepIds, ...swapIds]` (the full composition) before calling
`enforceTorsoLayerCompatibility(bySlot, requiredSlots, new
Set(validKeepIds))`, with the `F7` comment intact. No disagreement with
ROTATION_AVAILABILITY_CONTRACT.md's finding.

## 5. Migration and backward-compatibility evidence

Rewrote `lib/db/__tests__/rotation-r0-migration-integrity.test.ts` to
exercise the REAL shipped migration files in `lib/db/migrations/`
(previously it applied a now-superseded dry-run copy under
`docs/refinement/rotation-r0-proposed-migrations/`, which would now
double-apply against `createTestDb()`'s already-complete chain). Concretely
verified, all passing:

- **Forward migration**: a database built from only the real pre-Rotation
  SQL files (`0000`-`0005`) accepts the real `0006`-`0008` cleanly; all 4
  new tables and 7 new columns exist afterward.
- **Pre-existing-row preservation**: a `closet_items` row seeded before
  the migration is byte-identical afterward, with its new columns in
  their documented unknown-state defaults (`wears_since_clean: 0`,
  `last_worn_at`/`availability_status`: null) — never backfilled.
- **FK cascade/set-null shapes**: deleting a `wear_event` cascades its
  `wear_event_items`; deleting a `closet_item` cascades its `care_tasks`.
- **Rollback** (nice-to-have, not the recommended path): dropping all 4
  new tables + 7 new columns is clean with zero data loss on pre-existing
  rows.
- **The real on-device migrator** (`drizzle-orm`'s `migrate()`, exactly
  as `useVestureMigrations()` calls it): `createTestDb()`'s full
  `0000`-`0008` chain via the real migrator (not manual SQL application)
  produces a working `closetItems` repository round-trip with correct
  projection defaults.
- **Forward compatibility** (new test, not present in the earlier
  dry-run pass): a minimal inline `drizzle` table definition mimicking
  build 11's pre-Rotation `closet_items` schema (only `id`/`title`/
  `category`) reads a POST-migration database without error and without
  ever seeing the 7 new columns — the concrete mechanism behind "an older
  binary simply never reads the new columns," not just an assertion of
  it.

This directly answers the authorization's "verify whether the existing
build 11 code can safely open and use a migrated database" — yes,
confirmed mechanically, not claimed solely because the migration is
additive.

**Known, already-flagged gap** (inherited from the R0 dry-run, unchanged):
the destructive `DROP COLUMN` rollback path is verified only under
`better-sqlite3`'s bundled SQLite (3.53.2), not under on-device
`expo-sqlite@~16.0.10`'s bundled engine. Non-blocking since the
recommended production rollback is the non-destructive "older binary
ignores new columns" property, confirmed above — not the destructive path.

## 6. Implementation commits

| Commit | Description |
|---|---|
| `33f1aafd` | Package 1: migrations 0006-0008, 4 new-table repositories, migration-integrity test rewrite + forward-compat test |
| `7e9afa92` | Package 2: wear-service.ts, upsert-stability fix, pending-module helper fix (all 5 call sites), new gate tests |
| (this commit) | `ROTATION_PACKAGE_1_2_REPORT.md` |

## 7. Remaining risks

- **`expo-sqlite` destructive-rollback SQLite-version gap** (§5) —
  unverified on-device; irrelevant unless a future package deliberately
  chooses the destructive rollback path over the recommended
  non-destructive one.
- **The pending-module helper fix (§3.3) touches shared test
  infrastructure for Packages 3-4 too** — low risk (it's a strict
  correctness fix with the same call shape, and this pass confirmed all 4
  remaining fixtures still correctly report "skipped" with the fix in
  place), but worth Package 3's implementer being aware the fixtures will
  now genuinely activate rather than silently staying green-but-inert.
- **`item_label_snapshot` currently always equals the closet item's
  current `title` at logging time** (no richer "title + size + brand"
  composition) — matches ROTATION_DATA_MODEL.md's spec literally, but if
  a future screen wants a richer snapshot, that's a wear-service change,
  not a schema change (the column is a plain `text`).
- **No UI, no generation-pipeline wiring, no care-service exists yet** —
  by design (Packages 3-6), but worth restating plainly: nothing built in
  this pass is reachable from any screen or from any outfit-generation
  call site today.

## 8. Readiness for Package 3 (Care Service)

**Ready**: `care_tasks`/`professional_care_batches` schema and
repositories exist and are tested (creation, the three idempotent
timestamp-guarded transitions, batch membership query). The
`resetsWearCounter`-captured-at-creation-time convention (steam vs.
dry-clean) is in place at the data layer, waiting for Package 3's
task-creation logic to actually set it per task type.
`recomputeGarmentProjection`'s `lastCleanedAt`-aware filtering in
`wear-service.ts` already anticipates Package 3 writing `lastCleanedAt` —
no change needed there when that lands.

**Not ready / explicitly Package 3's own work**: task-type → default
resets-counter mapping (`domain/closet/garment-care-defaults.ts`, not yet
written), the fortnightly-schedule preference
(`app-settings-storage.ts`'s `careServiceSchedule`, not yet written), batch
status-rollup computation, and `domain/care/reconcile-care-batches.ts`'s
cold-launch reconciliation routine (fixture already written and waiting,
per §4's register).

---

Stopping here, at the Package 3 approval gate, per the authorization
document. Nothing has been wired into any screen, the Closet tools menu,
or any generation pipeline. No migration has touched a real device
database. No paid AI call was made. Awaiting review of §3's deviations
and approval to begin Package 3 (Care Service).

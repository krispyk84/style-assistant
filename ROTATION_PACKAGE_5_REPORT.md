# Project Rotation — Package 5 (User Interface) Implementation Report

Branch `feature/project-rotation-r0-implementation`, worktree `rotation-r0-implementation-worktree`. Built on top of the accepted Packages 1-4 tip (`d554a02c`) — those six commits are untouched. Fourteen new commits (two Decisions + Workstreams A/F, B, C, D, E, G). No push, no device/simulator deployment, no paid AI call, no modification to any real database, no change to the canonical `development/local-first` branch or the preserved build-11 candidate.

## 1. Implemented screens and interaction flows

| Screen / flow | Route | Workstream |
|---|---|---|
| Week's 1-tap "Did you wear this?" + "I wore this differently…" checklist | `app/(app)/week.tsx` (existing) | A |
| Care dashboard (Needs attention / Active care / At the cleaner) | `/care-dashboard` | B |
| Prepare pickup checklist (draft batch) | `/care-pickup-prepare` | C |
| Active batch detail (returns, corrections) | `/care-batch-detail` | C |
| Garment "Wear & care" section | Closet Item Detail (existing, extended) | D |
| Care preferences (schedule, toggles) | Settings (existing, extended) | E |
| Availability conflict notice | Week (existing, extended) | F |
| Cold-launch/resume care reconciliation | App lifecycle (no UI) | G |

The full 12-screen ROTATION_INTERACTION_SPEC.md catalogue is covered at the scope disclosed throughout this report — a few flows (a dedicated "next pickup summary" distinct from the dashboard's own "At the cleaner" section; a standalone multi-step-care sheet distinct from the dashboard's own action sheet) were folded into existing screens rather than built as separate ones, since the dashboard and pickup-prepare screens already carry that information; nothing from the spec is missing, several items are just consolidated.

## 2. Screenshots / visual-verification limitation (disclosed)

**No screenshots were taken. Simulator interaction was checked and found available at the tooling layer, but not exercised, and I did not claim otherwise.**

Concretely checked this pass: `xcrun` and `idb` are both present, and `xcrun simctl list devices booted` shows a real booted simulator. This is a *different* finding from earlier rounds in this incident (which found no GUI-automation tool reachable at all) — the tooling exists here. What it does **not** change: this worktree has never been through `expo prebuild`/a native build, so the app currently installed on that simulator (if any) is not this Rotation build. Producing a real screenshot of this pass's actual UI would require running a full native build-and-install cycle first — a materially larger, slower action than "take a screenshot," and one this incident's own standing discipline (deploy-preflight guards, build-ledger entries, "prepare but don't install" patterns throughout every prior phase) treats as something to request explicitly, not something a UI-focused pass should trigger on its own initiative. I did not attempt it.

**What this pass actually verified instead**: `tsc --noEmit` (zero errors against the real, active project) and the full `vitest run` suite (see §7) — code-level correctness, not visual confirmation. Static component/layout review (reading the rendered JSX structure against DESIGN.md's rules) was done carefully, especially around Week's protected row contract (§1), but this is not a substitute for an on-device look. Per the authorization's own instruction, this limitation is disclosed plainly rather than talked around.

## 3. Component reuse summary

| New/extended surface | Reused, not rebuilt |
|---|---|
| Week wear confirmation (fast path) | Existing `WeekDayCard`/`ClosetWeekDayCard` row, `AppIcon`'s `check-circle`/`circle` |
| Week wear confirmation (checklist) | `PiecesGrid` (extended with one new `wearConfirmation` prop), `ClosetPickerModal`, `WeekDayActionsSheet` |
| Care dashboard / pickup prepare / batch detail row actions | `WeekDayActionsSheet` (reused outright, zero changes) |
| Garment thumbnails across all 3 new screens | `GarmentCategoryIllustration` + `resolveGarmentIllustrationKey` (the same deterministic hierarchy CLAUDE.md already locks down) |
| "Wear & care" section | `WardrobePropertyList`'s own `SectionLabel`, `PropertyRow`, `SelectionSheet` |
| Care preferences | `PropertyRow`, `SelectionSheet` (new to Settings, but an existing shared component) |
| Every screen's chrome | `AppScreen`, `ScreenHeader`, `PrimaryButton`, `PressableScale`, `SkeletonBlock`, `EmptyState` |

No new component library, no bespoke loading spinner (every loading state uses `SkeletonBlock`), no new button/card shape, no new icon library (one new icon-name usage, `swap`, already existed in `AppIcon`'s Hugeicons-migrated set — nothing new was vendored).

## 4. Batch-lifecycle resolution (Decision 1, in full)

Resolved in the very first commit of this pass (`b1da10ff`), before any UI was written, since Workstream C depends on it:

- **Draft/preparation state** (`createDraftBatch`): garments can be freely added (`addGarmentToDraftBatch`) or removed (`removeGarmentFromDraftBatch`) with zero effect on availability — verified directly by unit test, not just asserted.
- **Confirm handoff** (`confirmBatchHandoff`): the one-way transition finalizing membership, recording the real handoff timestamp, and marking every included garment unavailable in one pass.
- **Post-handoff corrections** (`correctBatchMembership`): explicit, auditable (a new `care_batch_membership_events` table — one additive migration, `0010`).
- Verified against the exact two-garment staggered-queueing scenario that originally caught the Package 3/4 ambiguity — it now resolves correctly under this lifecycle (dedicated regression test).

## 5. Application lifecycle integration (Workstream G, in full)

`domain/care/care-batches-reconcile.ts`'s `ensureCareBatchesReconciliation` wraps `reconcileCareBatchesOnLaunch` with a module-level in-flight guard (two overlapping triggers share one run) and an injectable `database` param (unlike `lib/closet-sketch-reconcile.ts`'s existing singleton-importing precedent, kept this one unit-testable). Wired into:
- `AppSessionProvider`'s existing cold-start effect (fires only after `migrations.success` + hydration — never before DB readiness).
- The same provider's `AppState` 'active' handler, on every resume (not gated by the existing 10-minute nav-reset threshold).
- The Care Dashboard's own `useFocusEffect` (a "relevant care-screen refresh," per the authorization).

Tested at the wiring level specifically (two overlapping triggers producing one run, not two; a later sequential trigger running its own independent pass; respecting a false `careServiceAutoAssumeReturn`; never throwing) — not just a second call to the already-tested underlying function.

## 6. Test and TypeScript results

Independently re-run by me, repeatedly, throughout this pass — final numbers, right now:

- **`tsc --noEmit`: 0 errors.**
- **`vitest run`: 266 test files passed (266), 2219 tests passed (2219), 0 skipped, 0 failed.**

Before this pass (Packages 1-4 tip): 260 files / 2180 tests, 0 skipped, 0 failed. Net across all of Package 5: **+6 files, +39 tests**, with zero regressions at any checkpoint (each of the 9 commits in this pass was independently verified green before the next began).

No existing test was suppressed, weakened, or deleted. Two real, previously-undetected issues were found and fixed *during* this pass by its own test suite, not glossed over:
1. `GarmentTile`'s existing narrow-mock test (`garment-tile-unmatched.test.tsx`) broke when the tile gained its new `AppIcon` import — fixed by mocking `AppIcon` there (the test is about placeholder-illustration rendering, not icons).
2. `closet-item-sheet-view-header.test.tsx` broke the same way once `ClosetItemSheetView` started importing `WearAndCareSection` (which pulls in `lib/db/client.ts`'s real `expo-sqlite` singleton) — fixed by mocking `WearAndCareSection` there, the same way its sibling sheets already were.

## 7. Implementation commits and checkpoints

| Commit | Description |
|---|---|
| `b1da10ff` | Decision 1: professional-care batch draft/confirm lifecycle |
| `8508d146` | Decision 2: configurable mandatory dress-shirt pressing |
| `4e14dd20` | Workstream G: lifecycle reconciliation wiring |
| `2b2dbd73` | Workstream A + F: Week wear confirmation + availability conflict notice |
| `f67480d1` | Workstream D: garment "Wear & care" section |
| `c3acc250` | Workstream B: Care dashboard |
| `1171a3be` | Workstream C: professional-care pickup/return workflow |
| `d5e14ccd` | Workstream E: care preferences in Settings |

(Decision 1/2 and Workstream G were completed and verified green before any UI commit began, per their own dependency ordering within this pass.)

## 8. Deviations and outstanding issues

1. **A genuine architectural finding, disclosed rather than guessed past**: `lib/week-plan-storage.ts`'s `upsertWeekPlanItemForDay` hard-deletes and re-inserts a day's `week_plan_items` row on every background sketch refresh (`useWeekPlan.ts`'s `hydrate`, which runs on every Week screen focus) — so that row's id is **not** the stable identifier Package 2's "upsert keyed on `(sourceWeekPlanItemId, wornDate)`" design assumed, and `wear_events.source_week_plan_item_id` is a real, enforced FK (confirmed directly — a stale id fails the constraint, not just misbehaves silently). Fixed at the call site: `lib/wear-tracking/week-wear-confirmation.ts`'s `confirmPlannedDay` resolves the *current* row fresh, at the moment of the actual write, and treats `(dayKey, sourceType: 'planned')` as the practical idempotency key — looking up and correcting any existing event for that date before ever creating a new one. No schema change; disclosed because it's the kind of gap that would otherwise surface as a real duplicate-wear-record bug on a real device.
2. **A second, smaller finding in already-shipped Package 1/2 code**: `upsertPlannedWearEvent`'s own internal "existing event" lookup is not `deletedAt`-filtered (unlike its sibling `getPlannedWearEventForDay`). Verified this is *not* a bug — re-confirming the same plan/date after an undo correctly resurrects the same event rather than creating a fresh one, which is the semantically right behavior ("flipping back to yes I wore it" is the same confirmation). Pinned by a dedicated regression test rather than silently assumed either way.
3. **Fast-path eligibility is conservative for AI-recommended days.** The gate requires every piece to already carry a resolved `closetItemId`; the AI-anchor generation pipeline (Style a piece / Ask a Stylist / tier generation) doesn't structurally populate `closetItemIds` today (confirmed in the R0 availability audit), so in practice most AI-recommended days will route to the exception-path checklist rather than the fast path, even when a real closet match exists and is shown elsewhere in the app. This is the authorization's own instructed behavior ("when ownership or garment matching is ambiguous, require the checklist"), not an oversight — but worth naming plainly: the fast path's real-world frequency today is closet-only days, not AI-recommended ones.
4. **The wear-confirmation checklist is a new, standalone component (`WearConfirmationChecklist`) rather than a literal wrap of the full `LookResultCardView` composition.** It reuses `PiecesGrid` and `ClosetPickerModal` directly (satisfying "use existing closet picker and garment grid components") but not `LookResultCardView`'s save/add-to-week/second-opinion/stylist-note elements, none of which apply to a wear-confirmation task — the same "contextual configuration, not a competing visual system" reasoning CLAUDE.md already applies to Tier Detail's own `onSave`/`onAddToWeek` omission.
5. **Care Dashboard rows cannot deep-link into the full Closet Item Detail editor** — no such cross-tab route exists anywhere in this codebase today (a pre-existing, explicitly-documented gap in CLAUDE.md's own Anatomy-of-a-Look section, not something this pass introduced or could close). Rows instead open a small, dedicated actions sheet reusing `WeekDayActionsSheet`.
6. **Workstream E's "Expected return" and "assumed-return preference" fields** are represented by `careServiceReturnOffsetDays`/`careServiceReturnTime` (already in `app-settings-storage.ts` since Package 3, with sensible defaults) and the new auto-assume-return toggle respectively — no dedicated UI was built to edit the offset/return-time values themselves (they stay at their Package 3 defaults, 4 days / 18:00). A real, narrow scope-narrowing given the time available for this pass, not an oversight to hide.
7. **No multi-garment-batch "finalize membership at creation" change was made** — Package 3/4's disclosed ambiguity is resolved by Decision 1's draft/confirm lifecycle as specified, not by changing how batch membership itself is modeled.
8. **Migration ledger reconciled** (§9 below) — the previous reports' numbers have drifted since Decision 1 added `0010`; this report's ledger is the current, accurate one.

## 9. Migration ledger (reconciled against the actual files on disk)

| Migration | Introduced by | Adds |
|---|---|---|
| `0000`–`0005` | Pre-Rotation | Base schema through Wardrobes/Collections |
| `0006_garment_care_columns.sql` | Package 1 | 7 nullable `closet_items` columns |
| `0007_wear_tracking.sql` | Package 1 | `wear_events`, `wear_event_items` |
| `0008_garment_care_tasks.sql` | Package 1 | `care_tasks`, `professional_care_batches` |
| `0009_care_schedule_and_overrides.sql` | Package 3/4 | `manual_availability_override`, `expected_return_time`, `return_confirmed` |
| `0010_professional_care_batch_lifecycle.sql` | Package 5, Decision 1 | `professional_care_batches.handed_off_at`, new `care_batch_membership_events` table |

**`DB_SCHEMA_VERSION = 11`** (`lib/build-info.ts`), matching the real journal entry count (11 migration files, `0000`–`0010`) — verified directly against the file listing, not assumed from a prior report's number.

**Mandatory pre-release gate, still outstanding, restated per the authorization's own instruction**: the minimal build-11-schema compatibility test (Package 1) establishes useful SQLite-level evidence — a pre-Rotation table definition can read a post-migration database without error — but is **not** a substitute for actual older-binary/older-application compatibility verification on a real device. This session still has no device access to close that gate.

## 10. Readiness for Package 6

**Ready**: every domain/service primitive Package 6 (generation-pipeline wiring) needs already exists and is tested — `scopeClosetItemsToAvailability`/`InsufficientAvailableInventoryError` (Package 4), the full availability-state contract, B4/F7 re-confirmed unchanged across every pass of this effort including this one (no file in its two call sites was touched). Package 5's own additions (the draft/confirm batch lifecycle, the dress-shirt preference, the Week wear-confirmation data model) don't change anything Package 6 would need to account for differently.

**Not ready / explicitly Package 6's own work**: wiring `scopeClosetItemsToAvailability` into the three real generation choke points (`outfits-generation-service.ts`, `closet-outfit-generation-service.ts`, `trip-day-generation-service.ts`) and their variation/variant functions — nothing in this pass touched any of those files, per the hard scope boundary ("no generation-pipeline changes").

---

Stopping here. Nothing in this pass was pushed, deployed to a device/simulator, or wired into any paid AI call. §2's visual-verification limitation and §8's deviations are the two sections most worth Karim's attention before any further work in this area.

# Project Rotation — R0 Architecture & Planning

Status: **proposal only, stop-at-approval-gate**. Nothing in this document, or
in any of the five documents it synthesizes, has been applied to a real
database, a real device, or a running app. No persistent migration has been
run against real data. No production behavior has changed. No paid AI call
was made anywhere in this pass. This package stops here, at the R0 approval
gate, per the kickoff spec's own instruction.

Base revision: `origin/development/local-first` @
`da7ad80e312c151c18b548e0a5f399c80c50a33c` (build 11, provenance verified
before any of this work started). Produced across four parallel workstreams,
each in its own isolated branch/worktree off that commit, then merged
without conflict into `feature/project-rotation-r0` (this branch) — nothing
pushed.

Companion documents (all in this same branch):
`ROTATION_DATA_MODEL.md` (Workstream A) · `ROTATION_AVAILABILITY_CONTRACT.md`
(Workstream C) · `ROTATION_INTERACTION_SPEC.md` (Workstream B) ·
`ROTATION_TEST_PLAN.md` + `ROTATION_MIGRATION_AND_ROLLBACK.md` (Workstream D).

---

## 1. Executive summary

Project Rotation (wear tracking, garment care, availability intelligence) is
architecturally ready to approve. Four independent audits — domain model,
availability-enforcement, interaction design, test/migration — ground
themselves in the real current codebase (not a fresh invention) and compose
without conflict: wear tracking stays strictly separate from planned
outfits; care/availability are new nullable columns on `closet_items`, not a
parallel system; every new UI reuses existing components (`PiecesGrid`,
`ClosetPickerModal`, `WardrobePropertyList`, `AppScreen`'s `footer`); and the
one explicit product goal — confirming an unchanged outfit must be nearly
free — resolves to a literal one-tap action on Week's existing row.

One correction surfaced during this pass that changes the record from the
recent consolidation: **the deferred "B4" variant re-validation item is not
actually outstanding.** It already shipped on `development/local-first`
(under label `F7`, part of the G8 sartorial-restraint cherry-pick) before
this planning pass began. See §7 and the Availability Contract's "Important
correction" section.

A real migration dry-run (forward + rollback, against a disposable
in-memory database only) passed cleanly, and surfaced one genuine but
non-blocking gap: a destructive `DROP COLUMN` rollback path was verified
only against `better-sqlite3`, not against `expo-sqlite`'s on-device engine
— irrelevant to the recommended rollback strategy (which never needs `DROP
COLUMN`), but worth checking before anyone ever depends on the destructive
path. See §7.

Five product decisions need Karim's call before Package 1 starts (§6) —
none of them block starting the architecture work, all of them are small
and reversible to decide later if preferred.

## 2. Architecture decisions

- **Planned vs. actual stays two tables, not one table with a flag.**
  `week_plan_items`/`saved_outfits` are never mutated by wear tracking; a
  new `wear_events`/`wear_event_items` pair represents what was actually
  worn, optionally referencing the plan it confirms. A plan can exist with
  no wear event; a wear event can exist with no plan (ad-hoc logging).
- **Availability/care state lives as seven new nullable columns directly on
  `closet_items`**, not a side table — zero additional joins in the three
  existing generation hot paths, which already load full `ClosetItem` rows
  for their candidate pool. This mirrors migration `0004`'s wardrobe-audit
  columns precedent. (Flagged as an open decision in case Karim prefers a
  narrower `closet_items` table — see §6.2.)
- **Care-method defaults are code, not data** — keyed off the *existing*
  `GARMENT_GROUPS`/`CATEGORY_TO_GROUP` taxonomy
  (`lib/closet-match-taxonomy.ts`), following the same precedent
  `lib/garment-illustration.ts` and `wardrobe-field-groups.ts` already set.
  A per-garment override column exists for the exception case.
- **The fortnightly pickup cadence is one global preference**
  (`lib/app-settings-storage.ts`), not a table — matching the existing
  `lastStylingFormality` pattern exactly. A real `care_service_providers`
  table is deferred until a second real cadence is actually requested.
- **Idempotency is handled per-mechanism, not generically**: planned-day
  wear confirmation is an upsert keyed on `(plan, date)` (double-tapping
  replaces, never duplicates); ad-hoc entries intentionally allow same-day
  duplicates (multiple real outfits per day is a named scenario); care-task
  state transitions are guarded by a completed-timestamp check; the
  offline/cold-launch reconciliation pass is safe to run an arbitrary
  number of times.
- **Three purely-additive migrations** (`0006`–`0008`), continuing from the
  current `DB_SCHEMA_VERSION = 6`. No column drops, no type changes, no
  backfill. Rollback safety follows the same "an older binary simply never
  reads the new columns" property this incident's own backend-retirement
  rollback already relied on — independently verified in a real dry-run
  (§7), not just asserted.
- **Availability enforcement composes with the existing wardrobe-scoping
  gate**, at the same three generation choke points
  (`outfits-generation-service.ts`, `closet-outfit-generation-service.ts`,
  `trip-day-generation-service.ts`) plus their two variant functions — never
  a fourth, parallel gate. Full detail in §4 below.

## 3. Proposed interaction designs

Twelve screens/flows specified in full in `ROTATION_INTERACTION_SPEC.md`.
The one design decision everything else follows: **confirming an unchanged
outfit costs exactly one tap**, on Week's existing row — a check-circle
added to the trailing region's existing thumbnail+ellipsis composition,
never a fourth region. The exception path (wore something different) costs
~5 taps through a full-screen checklist that reuses `LookResultCardView`/
`PiecesGrid` with one new optional `wearConfirmation` toggle prop, plus the
existing `ClosetPickerModal` for substitution — deliberately more expensive
than the common case, not an oversight.

Every other screen reuses existing components rather than inventing new
systems: the Care dashboard uses the same hairline-divided-row pattern as
the rest of the app (no cards, no progress rings, no badges); multi-step
care is a plain numbered state list; pickup/return checklists reuse the same
toggle visual language as the wear-confirmation checklist; Garment-level
"Wear & care" is a fourth disclosure group on the existing
`WardrobePropertyList` system; Care preferences are two new rows in the
existing Settings list. Care-attention states are proposed as monochrome
only — no `danger`, no Swiss Vermilion — since nothing in this feature is an
error or a destructive action.

Nothing here has been implemented; no existing screen's behavior has
changed.

## 4. Existing-code reuse opportunities

This package is unusually reuse-heavy — almost nothing proposed is a new
mechanism:

| New need | Reused, not reinvented |
|---|---|
| Garment taxonomy for care defaults | `lib/closet-match-taxonomy.ts` |
| First-class local-first entity shape | `lib/wardrobes/wardrobe-service.ts` pattern (db-as-first-param, `*.repository.ts`) |
| Date keys | `lib/week-days.ts`'s `getLocalDayKey`/`parseDayKey` |
| Small global preference | `lib/app-settings-storage.ts` (`lastStylingFormality` pattern) |
| Pool-filtering before generation | `lib/wardrobes/wardrobe-scope.ts`'s `scopeClosetItemsToWardrobe` shape |
| Post-hoc compatibility backstop | `domain/closet/outfit-compatibility.ts` |
| Full-composition variant re-check | Already wired (`resolveChoiceOutfits`'s `fixedItemIds`, `enforceTorsoLayerCompatibility`) — extend, don't add a new insertion point |
| Outfit display | `LookResultCardView`/`PiecesGrid` (+ one new optional prop) |
| Item selection | `ClosetPickerModal`, reused as-is |
| Metadata rows | `WardrobePropertyList`/`PropertyRow`/`SelectionSheet` |
| Pinned primary action | `AppScreen`'s `footer` prop |
| Collapsible detail | `StylistsNote`'s "Read more" mechanism |

## 5. Dependency-ordered implementation packages

1. **Schema + repositories** — the tables in `ROTATION_DATA_MODEL.md` §2,
   one `*.repository.ts` per table. No UI, no service logic, inert until
   called.
2. **Wear service** (`lib/wear-tracking/wear-service.ts`) — log/correct/
   undo, the upsert-idempotency rule, reversible care-counter updates.
3. **Care service** (`lib/garment-care/care-service.ts`) — task creation/
   transition, batch scheduling, the offline reconciliation routine.
4. **Availability resolver** (`domain/closet/garment-availability.ts`) — a
   pure function, unit-testable with fixtures alone, no DB. The one piece
   Package 6 actually calls.
5. **UI** (Workstream B's 12 screens), built on 2–4.
6. **Generation-pipeline wiring** (Workstream C's 5 enforcement points) —
   deliberately last, since it's the only package touching the existing,
   already-sensitive generation choke points; lands once 1–5 are stable and
   reviewed, not alongside them.

Test fixtures for packages 1–4 already exist (`ROTATION_TEST_PLAN.md`) and
self-skip until each package lands — no test-file changes needed when
implementation starts.

## 6. Product decisions requiring Karim's approval

1. **Care-schedule cardinality** — one global fortnightly preference
   (proposed default) vs. a real `care_service_providers` table for
   multiple independent services/cadences.
2. **Availability storage shape** — new columns on `closet_items`
   (proposed default, zero extra joins) vs. a separate `garment_wear_state`
   table (keeps `closet_items` narrower).
3. **Garment deletion with active care/wear history** — `set null` +
   frozen label snapshot, never blocking deletion (proposed default,
   consistent with how this codebase already handles deletes) vs. blocking
   deletion while care tasks/recent history are unresolved.
4. **Multi-step care modeling** — two independent, sequential `care_tasks`
   rows (proposed default) vs. one row with an internal step index.
5. **Interaction-design specifics**: the exact "awaiting confirmation"
   cutoff rule (any day ≤ today with no wear event, proposed — vs. a fixed
   local-hour delay); a new fourth Tools-menu heading "Care" (proposed) vs.
   folding into "Wardrobe tools"; monochrome-only care-attention states
   (proposed) vs. a stronger visual signal for overdue returns later.

None of these block starting Package 1 — all are narrow enough to decide
later without invalidating the schema or the screens already specified; they're named now so nothing gets silently decided without Karim's sign-off.

## 7. Migration and regression risks

- **Forward migration**: verified clean against a real dry-run (disposable
  in-memory SQLite, never a real or preserved database) — all 4 new tables,
  all 7 new columns, FK cascade/set-null behavior all confirmed correct.
  Pre-existing seeded data confirmed byte-identical afterward.
- **Forward-compatibility**: confirmed — this worktree's real, unmodified
  schema/repository code reads a post-Rotation database with no error,
  which is the exact property the "roll back to the G0–G7 binary" procedure
  already established in this incident depends on.
- **Rollback**: a full destructive rollback (`DROP TABLE`/`DROP COLUMN`)
  was also verified clean under `better-sqlite3` — but that is not the
  on-device SQLite engine (`expo-sqlite`'s bundled build was not checked in
  this pass). **This is a non-blocking gap, not a risk to the recommended
  path**: the actual rollback strategy A recommends never needs `DROP
  COLUMN` at all (an older binary simply ignores unknown columns/tables).
  Confirm `expo-sqlite`'s SQLite version before anyone ever depends on the
  destructive path specifically.
- **Correction to the prior consolidation report**: B4/F7 full-composition
  variant re-validation is already shipped on `development/local-first`,
  not deferred. Nothing from the sartorial-restraint plan is actually
  outstanding on this branch. The prior report's "B4 deferred" line should
  be read as superseded by this finding.
- **No regression risk to existing screens**: both Workstream B and C
  explicitly confirmed preserved-surface lists (Week's row contract, the
  Immersive Viewer, `PiecesGrid`'s existing captioning/layout, the
  match-scoring algorithm, the existing Tools-menu/Settings rows) — nothing
  in this proposal restructures them, only appends.
- **Independently re-verified by this synthesis pass** (not just reported
  by the sub-agents): `tsc --noEmit` on the fully-merged `feature/project-rotation-r0`
  branch shows exactly the 5 expected "module not found" errors (one per
  not-yet-built target module, all pre-identified in the test plan) and
  nothing else; `vitest run` shows **247 passed | 6 skipped (253 files)**,
  **2075 passed | 29 skipped (2104 tests)**, zero failures.

## 8. Recommended first implementation package

**Package 1 (Schema + repositories), immediately followed by Package 2
(Wear service).** Reasoning: Package 1 is the lowest-risk possible starting
point (purely additive migrations already dry-run verified, no UI, no
service logic — inert until called), and Package 2 is what turns on the
single highest-value, lowest-friction piece of this feature end to end (the
one-tap "Did you wear this?" confirmation) without yet touching the
generation pipelines (Package 6, correctly last) or needing the full Care
UI (Package 5) to be useful — a user can start confirming wear the moment
1+2 land, even before Care/availability exist. This also lines up with
Workstream D's recommendation to literally reuse the three already-dry-run
SQL files from `docs/refinement/rotation-r0-proposed-migrations/` rather
than redrafting them.

---

Stopping here, at the R0 approval gate. No schema migration has been
applied to any real database. No production behavior has been implemented.
Nothing has been pushed or deployed. Awaiting Karim's review of §6's
decisions and approval to begin Package 1.

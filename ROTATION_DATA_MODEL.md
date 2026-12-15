# Project Rotation — Workstream A: Domain Model, Schema, Migration Strategy

Status: **proposal only**. Nothing in this document has been applied to any
database, device, or running app. No migration has been generated or run.
This grounds every proposal in the actual current codebase (`lib/db/schema.ts`,
`lib/db/migrations/`, `lib/wardrobes/wardrobe-service.ts`, `lib/closet-match-taxonomy.ts`,
`lib/week-days.ts`, `lib/app-settings-storage.ts`) rather than inventing a parallel
convention.

## 0. What already exists that this builds on

- **`DB_SCHEMA_VERSION` is currently `6`** (`lib/build-info.ts:59`), six migration
  files deep (`0000`–`0005`), most recently `0005_wardrobe_collections.sql` (the
  Wardrobes/Collections feature — C01). That feature is the closest precedent for
  "add a first-class local-first entity" and this proposal follows its shape
  deliberately: plain tables, FK `onDelete: 'cascade'` on ownership edges, a
  unique composite index where a pairing must be unique, a service module that
  takes `database: AnyVestureDb` as its first param (testable against
  `lib/db/__tests__/test-db.ts`'s real better-sqlite3 instance), and a
  `*.repository.ts` per table following `closet-items.repository.ts`'s header
  comment pattern.
- **Garments already carry a real taxonomy** — `lib/closet-match-taxonomy.ts`'s
  `GARMENT_GROUPS`/`CATEGORY_TO_GROUP`. Care defaults below are keyed off this
  same taxonomy, not a second classification system — matching the precedent
  `lib/garment-illustration.ts` and `wardrobe-field-groups.ts` already set (both
  called out explicitly in `CLAUDE.md`).
- **`ClosetItem` has no availability/care-status field today** — `CLAUDE.md`'s
  "Anatomy of a Look" section says this explicitly and warns not to invent one
  without a real schema change. This proposal *is* that schema change.
- **Outfit pieces already carry an optional direct `closetItemId`**
  (`types/look-request.ts`'s `OutfitPieceMeta.closetItemId`, `LookRecommendation.closetItemIds`)
  when a piece was synthesized from a resolved real garment (closet-only
  generation, Build from closet). Free-text AI pieces have none and are
  fuzzy-matched at display time via `lib/closet-match.ts`. Wear confirmation
  (Workstream B) is exactly the moment this fuzzy state gets resolved into a
  concrete `closetItemId` — see §2.
- **Day keys are `"YYYY-MM-DD"` strings parsed via explicit local components**
  (`lib/week-days.ts`'s `getLocalDayKey`/`parseDayKey` — never `new Date(dayKey)`,
  which parses as UTC and reads back a day off in negative-UTC-offset zones).
  Every new date column below reuses this exact convention, not a timestamp.
- **`weekPlanItems`** already separates "what's planned" from everything else,
  has a real UNIQUE-per-day slot, and uses a hard delete-then-insert for
  replacement rather than soft-delete (`week-plan-items.repository.ts`'s own
  header comment explains why: no undo was ever a real feature of week-plan).
  Wear tracking is different — undo/correction is an explicit, named
  requirement — so wear events use the `deletedAt` soft-delete convention
  (`closetItems`/`savedOutfits`) instead.
- **No AsyncStorage-table confusion**: small, single-value app preferences
  (e.g. `lastStylingFormality`) live in `lib/app-settings-storage.ts`, not a DB
  table — relevant below for the fortnightly-cadence preference.

## 1. Planned vs. actual — the one rule everything else follows

`week_plan_items` / `saved_outfits` already represent **what was recommended or
planned**. They are never mutated by wear tracking. A new, separate table,
**`wear_events`**, represents **what was actually worn**, on a specific date,
optionally referencing the plan it confirms. This is the direct schema
expression of the spec's "planned versus actual outfit separation" requirement
— two tables, not one table with a "confirmed" flag, because a plan can exist
with no wear event (never got worn), and a wear event can exist with no plan
(ad-hoc logging of an unplanned outfit).

## 2. New tables

### `wear_events`

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | |
| `worn_date` | text | `"YYYY-MM-DD"`, `getLocalDayKey` convention |
| `source_type` | text | `'planned' \| 'ad-hoc'` |
| `source_week_plan_item_id` | text, nullable FK → `week_plan_items.id`, `onDelete: 'set null'` | the plan this confirms; null for ad-hoc |
| `outfit_label` | text | denormalized short display title (e.g. from `buildEditorialOutfitTitle`) — the plan/saved-outfit row may later be deleted; the wear event's own history should still read sensibly |
| `was_modified` | integer (boolean) | true if what was actually worn differs from the plan (substitution/addition) — stored, not recomputed, so a later edit to the source plan can't silently change history. See open decision §5.1 |
| `notes` | text, nullable | |
| `created_at` / `updated_at` | timestamp | |
| `deleted_at` | timestamp, nullable | soft-delete/undo, same convention as `closetItems` |

Indexes: `index(worn_date)`; `uniqueIndex(source_week_plan_item_id, worn_date)` **filtered to `source_type = 'planned'`** conceptually — SQLite/Drizzle here has no partial-index syntax in this codebase's existing migrations, so enforce this in the repository's upsert function instead (see §4), not as a DB constraint. This is deliberate: multiple ad-hoc wear events on the same day are explicitly required (D test scenario "multiple outfits worn on the same day"), so a blanket unique-per-day constraint would be wrong.

### `wear_event_items`

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | |
| `wear_event_id` | text, FK → `wear_events.id`, `onDelete: 'cascade'` | |
| `closet_item_id` | text, nullable FK → `closet_items.id`, `onDelete: 'set null'` | nullable so history survives a later garment deletion — see §5.3 |
| `item_label_snapshot` | text | denormalized title/category at the time of logging, so the row still reads correctly after `closet_item_id` goes null |
| `role` | text, nullable | reuses the existing piece-role vocabulary (`anchor` / `key-piece` / `shoes` / `accessory`) — no second taxonomy |
| `was_planned` | integer (boolean) | true if this garment was already in the source plan's resolved piece list; false if substituted or added at confirmation time |
| `created_at` | timestamp | |

Indexes: `index(wear_event_id)`, `index(closet_item_id)`.

### New nullable columns on `closet_items` (not a separate `garment_wear_state` table — see §5.2 for the alternative and why this is the primary recommendation)

| Column | Type | Notes |
|---|---|---|
| `wears_since_clean` | integer, default `0` | |
| `last_worn_at` | timestamp, nullable | |
| `last_cleaned_at` | timestamp, nullable | |
| `availability_status` | text, nullable | `'available' \| 'in-care' \| 'awaiting-pickup' \| 'at-cleaner' \| 'overdue-return'`; null = never entered care, treat as available |
| `expected_available_at` | text, nullable | `"YYYY-MM-DD"`, forward-looking — lets a future-dated plan (Week, a trip) know a garment now at the cleaner is expected back before it's needed |
| `care_method_override` | text, nullable | overrides the category default (see §3) for this one garment |
| `wears_before_clean_override` | integer, nullable | overrides the category default threshold for this one garment |

Rationale for columns-on-`closet_items` over a join table: every one of Workstream C's three generation choke points already loads full `ClosetItem` rows for the candidate pool — adding availability as columns on that same row means zero additional joins in the hot generation path, exactly mirroring how migration `0004`'s wardrobe-audit fields (`length`, `structuredSubtype`, `layeringRole`, `closure`, `collar`) were added directly rather than as a side table. The cost is a wider `closet_items` row; flagged as an open decision (§5.2) in case Karim prefers to keep that table lean.

### `care_tasks`

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | |
| `closet_item_id` | text, FK → `closet_items.id`, `onDelete: 'cascade'` | a care task is meaningless without its garment — cascade is correct here, unlike `wear_event_items` |
| `task_type` | text | `'home-laundry' \| 'home-steam' \| 'professional-press' \| 'professional-dry-clean'` |
| `status` | text | `'queued' \| 'in-progress' \| 'done' \| 'cancelled'` |
| `resets_wear_counter` | integer (boolean) | captured from the task-type default **at creation time**, not recomputed later — "steam care without resetting cleaning counters" (home-steam defaults `false`; every other type defaults `true`). Storing it (not deriving it from `task_type` at read time) means a later change to that default doesn't silently rewrite already-closed history. |
| `professional_care_batch_id` | text, nullable FK → `professional_care_batches.id`, `onDelete: 'set null'` | null for home tasks |
| `queued_at` | timestamp | |
| `started_at` | timestamp, nullable | |
| `completed_at` | timestamp, nullable | idempotency anchor — see §4 |
| `cancelled_at` | timestamp, nullable | |
| `created_at` / `updated_at` | timestamp | |

Indexes: `index(closet_item_id)`, `index(professional_care_batch_id)`, `index(status)`.

### `professional_care_batches`

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | |
| `pickup_date` | text | `"YYYY-MM-DD"` — the Monday |
| `expected_return_date` | text | `"YYYY-MM-DD"` — computed once at creation (`pickup_date + 4 days`) and stored, not re-derived, so a later change to the cadence rule can't rewrite a past batch's expectation |
| `status` | text | `'scheduled' \| 'picked-up' \| 'returned' \| 'partially-returned' \| 'delayed'` — a rollup, recomputed from its `care_tasks` by the service layer (see §4), not hand-set by the UI |
| `actual_return_date` | text, nullable | |
| `return_note` | text, nullable | e.g. `"2 of 3 items returned — 1 delayed"`, filled by the reconciliation routine |
| `created_at` / `updated_at` | timestamp | |

No separate `professional_care_batch_items` join table — a batch's membership is just "the `care_tasks` whose `professional_care_batch_id` equals this id," and partial return is just "some of those tasks are `done`, others aren't yet." Adding a second join table here would duplicate what `care_tasks.professional_care_batch_id` + `status` already expresses, the same reasoning this schema already applies when it consolidated `ClosetOutfitFavourite`+`SavedOutfitSync` into one table (module comment #3 in `schema.ts`).

### Care defaults — code, not a table

`domain/closet/garment-care-defaults.ts` (new, pure, no RN/DB deps — same spirit
as `lib/garment-illustration.ts`): a `Record<garmentGroupKey, { defaultCareMethod, defaultWearsBeforeClean }>`
keyed by the *existing* `GARMENT_GROUPS`/`CATEGORY_TO_GROUP` keys from
`lib/closet-match-taxonomy.ts` — e.g. `suit` → dry-clean / 3 wears,
`tee` → home-laundry / 1 wear, `knitwear` → home-laundry or steam / 4 wears.
This is config, not user data — it does not belong in SQLite, exactly the
reasoning `CATEGORY_TO_GROUP` itself already follows. A garment's *effective*
care method/threshold = its `closet_items.care_method_override`/`wears_before_clean_override`
if set, else the category default resolved through this table.

## 3. Fortnightly pickup/return scheduling — preference, not a table

The "every other Monday" cadence is one small global preference, not
per-garment or per-task state: `lib/app-settings-storage.ts` gains
`careServiceSchedule: { cadence: 'weekly' | 'fortnightly'; pickupWeekday: 0-6; anchorDate: "YYYY-MM-DD" }`,
following the exact pattern `lastStylingFormality`/`lastStylingClosetOnly`
already established. `anchorDate` is the first real pickup date, used to
compute which Mondays are "on" in the fortnight — pure date math, belongs in
`lib/week-days.ts` alongside `getNextSevenDays`/`getLocalDayKey` (no DB import,
directly unit-testable), not duplicated into `lib/week-plan-storage.ts`.

Flagged as an open decision (§5.1) in case more than one care-service schedule
is ever needed (e.g. a dry cleaner on one cadence and a tailor on another) —
today's spec describes exactly one.

## 4. Idempotency and correction — the state-machine rules

- **Wear-event submission**: the repository's write function is an **upsert
  keyed on `(source_week_plan_item_id, worn_date)`** when `source_type = 'planned'`
  — delete-then-insert, exactly `upsertWeekPlanItemForDay`'s own already-established
  pattern — so double-tapping "confirm" replaces, never duplicates. Ad-hoc
  wear events get a fresh id every time (duplicates there are legitimate: two
  different outfits really can be worn the same day).
- **Care-task transitions are idempotent by completed-timestamp guard**: moving
  a task to `'done'` is a no-op if `completed_at` is already set (return the
  existing row unchanged) rather than erroring or double-applying a wear-counter
  reset. Same pattern for `started_at`/`cancelled_at`.
- **Undo/correction**: `wear_events.deleted_at` soft-delete for "I didn't
  actually wear that" (full event); editing `wear_event_items` rows in place
  (with `wear_events.updated_at` bumped) for "I wore different pieces than I
  first logged." A correction that changes which garments were worn must also
  reverse and reapply the `wears_since_clean`/`last_worn_at` effects on the
  affected `closet_items` rows — this is the one place the service layer needs
  real care, flagged explicitly so it isn't glossed over during implementation.
- **Offline / cold-launch reconciliation**: a single idempotent function
  (`domain/care/reconcile-care-batches.ts`, called once from the app's existing
  startup hydration sequence in `app/_layout.tsx`) scans
  `professional_care_batches` where `status = 'picked-up'` and
  `expected_return_date` is in the past, and transitions them to `'returned'`
  (assumed) with `return_note = 'Auto-assumed returned'`, or `'partially-returned'`
  if some of the batch's `care_tasks` are still `'queued'`/`'in-progress'`. Safe
  to run after being offline for an arbitrary number of days, and safe to run
  more than once per day — it only ever touches batches still in `'picked-up'`,
  so a second run same-day is a no-op by construction.

## 5. Open product decisions (Karim's call, not decided here)

1. **Care-schedule cardinality**: one global fortnightly preference (proposed,
   §3) vs. a real `care_service_providers` table if multiple independent
   services/cadences are wanted later. Proposed default: start with the single
   preference; add the table only if a second service is actually requested.
2. **Availability storage shape**: new columns directly on `closet_items`
   (proposed, §2 — zero extra joins in the generation hot path, matches the
   migration-0004 precedent) vs. a separate `garment_wear_state` table (keeps
   `closet_items` narrower, slightly more migration-safe since it never touches
   the existing, largest table). Proposed default: columns on `closet_items`.
3. **Garment deletion with active history**: proposed behavior is `onDelete: 'set null'`
   on `wear_event_items.closet_item_id` plus the denormalized `item_label_snapshot`
   — deleting a garment never blocks, history just shows a frozen label.
   Alternative: block deletion of a garment with unresolved care tasks or recent
   wear history. Nothing in this codebase currently blocks deletes for
   historical-integrity reasons (closet items soft-delete; wardrobes cascade on
   delete), so "never block" is the precedent-consistent default — flagged
   because care is a genuinely new kind of "in-flight" state nothing else has.
4. **Multi-step care sequences** (e.g. home-laundry *then* professional press
   for the same garment): modeled as two independent, sequential `care_tasks`
   rows rather than one row with sub-steps. Simpler, and each task stays a
   single closed unit — flagged only because the spec's "multi-step garment
   care workflows" phrasing could also be read as wanting one row that tracks
   an internal step index; proposed default is the two-independent-rows model.
5. **`was_modified`/`was_planned` stored vs. computed**: proposed as stored,
   written once at confirmation time (§2) for resilience against the source
   plan row later being deleted/edited. Alternative: compute at read time by
   diffing against the live plan JSON, saving two boolean columns at the cost
   of that resilience. Proposed default: stored.

## 6. Migration plan

Continuing from `DB_SCHEMA_VERSION = 6` / migration `0005`:

- **`0006_garment_care_columns.sql`** — `ALTER TABLE closet_items ADD COLUMN` for
  all seven new nullable columns in §2. Purely additive, every column nullable
  with a safe default where relevant (`wears_since_clean` defaults `0`) — same
  risk profile as `0004_wardrobe_audit.sql`. Bump `DB_SCHEMA_VERSION` to `7`.
- **`0007_wear_tracking.sql`** — `CREATE TABLE wear_events`, `CREATE TABLE wear_event_items`,
  plus their indexes. Bump `DB_SCHEMA_VERSION` to `8`.
- **`0008_garment_care_tasks.sql`** — `CREATE TABLE care_tasks`, `CREATE TABLE professional_care_batches`,
  plus their indexes. Bump `DB_SCHEMA_VERSION` to `9`.

Each step is independently additive — no column drops, no type changes, no
data backfill required (every new column/table starts empty or null). Per the
rollback procedure already established earlier in this incident: rolling back
to a pre-Rotation binary is always safe, because older app code simply never
reads the new columns/tables — it does not need to know they exist. This
mirrors the same additive/subtractive safety property this incident's own
backend-retirement rollback already relied on.

Each migration should ship with its own `vitest` coverage in
`lib/db/__tests__/` (mirroring `collections.repository.test.ts`) proving: the
migration applies cleanly against a snapshot of the real `vesture.db` already
verified earlier in this incident (SHA-256 `877eb9fa...`), and that an app
built from the pre-Rotation schema can still open a post-Rotation database file
without erroring (forward-compatibility smoke test, not just the reverse).

## 7. Dependency-ordered implementation packages

1. **Schema + repositories** (this document's tables, `*.repository.ts` per
   table, following `closet-items.repository.ts`'s pattern). No UI, no service
   logic. Entirely inert until something calls it.
2. **Wear service** (`lib/wear-tracking/wear-service.ts`) — log/correct/undo,
   the upsert-idempotency rule, the care-counter update-and-reversible-correction
   logic from §4.
3. **Care service** (`lib/garment-care/care-service.ts`) — task creation/transition,
   batch scheduling off the §3 preference, the §4 reconciliation routine.
4. **Availability resolver** (`domain/closet/garment-availability.ts`) — a pure
   function reading the §2 `closet_items` columns, returning an availability
   verdict for a given date. This is the one piece Workstream C's integration
   actually calls; keeping it pure and separate from the service layer means
   it can be unit-tested with fixtures alone, no DB.
5. **UI** (Workstream B's screens), built on top of 2–4.
6. **Generation-pipeline wiring** (Workstream C), deliberately last — it's the
   only package that touches the existing, already-sensitive generation choke
   points, so it should land once 1–5 are stable and reviewed, not alongside them.

Nothing above has been implemented in this pass — proposal only, per the R0
approval gate.

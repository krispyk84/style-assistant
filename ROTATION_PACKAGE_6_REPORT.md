# Project Rotation — Package 6 (Styling Engine Integration) Implementation Report

Branch `feature/project-rotation-r0-implementation`, worktree
`rotation-r0-implementation-worktree`. Built directly on top of the
accepted Packages 1-5 tip (`912c0594`) — those fourteen commits are
untouched. Ten new commits (checkpoints 1-10 below). No push, no
device/simulator touch, no paid AI call, no modification to any real
database, no change to the canonical `development/local-first` branch,
build-11 candidate, or any other worktree. This is the first package in
the whole effort that touches the real generation pipelines, and was
treated with the corresponding care — every change checkpointed and
independently re-verified before the next began.

## 1. Generation entry points audited and integrated

| Entry point | File | Structurally slotted? | Change |
|---|---|---|---|
| Build from closet (initial) | `lib/closet-ai/closet-outfit-generation-service.ts`, `generateOutfitsLocally` | Yes | Pool filtered at the source (point 1) |
| Build from closet (variations) | same file, `generateOutfitVariationsLocally` | Yes | Swap-candidate pool filtered (point 1); post-resolution backstop (point 3) |
| Style a piece / Ask a Stylist / tier generation, closet-only | `lib/outfits-ai/outfits-generation-service.ts`, `generateOutfitsLocallyInner` | Yes (when `closetOnly`) | Pool filtered at the source (point 1) |
| Style a piece / Ask a Stylist, tier regeneration, closet-only | same file, `regenerateTierLocallyInner` | Yes (when `closetOnly`) | Pool filtered at the source (point 1) |
| Style a piece / Ask a Stylist / tier generation, free-text | same file, non-`closetConstrained` branch | No — no candidate pool at all | Not touched here; availability is a captioning concern (point 2), see §3 |
| Trip planning, full-closet generation | `lib/trips-ai/trip-day-generation-service.ts`, `generateFullClosetTripOutfits` | Yes | Pool filtered PER DAY (point 1), pinned-anchor pool filtered too |
| Trip planning, full-closet regenerate-day | same file, `regenerateFullClosetDay` | Yes | Pool filtered for that day's date (point 1) |
| Trip planning, full-closet day variants | same file, `generateTripDayVariantsLocally` | Yes | Swap-candidate pool filtered for that day's date (point 1) |
| Trip planning, free-text (AI-anchor) days | same file, `generateTripOutfitsLocally`/`regenerateTripDayLocally` | No — `closetItemIds: undefined` explicitly | Not touched; same captioning-only treatment |
| Home recommendations | `app/(app)/useHomeData.ts`, `HomeScreen.tsx` | — | **Confirmed NOT a generation entry point** — grepped for any generation-service import; none exists. Home only displays an already-generated outfit's context (`buildHomeOutfitContextLine`), matching ROTATION_AVAILABILITY_CONTRACT.md's own earlier finding. No change. |
| Week planning | `app/(app)/useWeekPlan.ts` | — | Not a generation entry point either — reads already-generated outfits. Its own availability-conflict notice (point 5) was already built in Package 5 and needed no change here. |
| Closet/trip accessory toggle (hat/bag) | `updateOutfitAccessoriesLocally`, `updateTripDayAccessoriesLocally` | N/A | **Deliberately not treated as a choke point** — neither function applies wardrobe scoping today either (pre-existing, consistent design across both domains: a single-accessory toggle on an already-resolved outfit draws from the full closet). Not named in the brief's choke-point list; extending availability filtering there would be a new, unreviewed behavior change outside this pass's scope. Flagged here rather than silently left unexamined. |

## 2. Availability-enforcement boundaries

All three boundaries from the authorization, concretely:

**Boundary 1 — before the candidate pool reaches the AI.** New shared module `lib/availability/generation-availability-scope.ts`: `scopeGenerationItemsToAvailability(items, asOfDateKey, forWearDateKey?, preferences?)`. Composes the FULL ten-state `resolveDetailedAvailability` (not the minimal two-state pair, which cannot see a wear-threshold-driven "mandatory care outstanding" state that never wrote `availabilityStatus` at all). Eligibility is `isAvailableNow || state === 'available-future'` — the one place a pool filter legitimately differs from "available right now," letting a currently-sent-out garment back into a sufficiently-future Week/trip day. Composed **after** `scopeClosetItemsToWardrobe`, same C04 order as wardrobe-then-formality. Filtered once at the source everywhere, so every downstream shortlist/fallback/required-slot-fill (`ensureFootwearPresent`, `fillMissingRequiredSlots`) draws from the same filtered pool — no second, wider pool anywhere downstream, the same property wardrobe-scope.ts's own comments warn about.
- On-demand pipelines (Build from closet, tier generation/regeneration) always use `asOfDateKey === forWearDateKey` ("right now" — neither request type carries a date field).
- Trip planning evaluates PER DAY, inside the day loop, using that day's own `date`/`shape.date` as `forWearDateKey` — a garment sent out today may legitimately be back well before a later day in the same trip.
- A new, differentiated error (`InsufficientAvailableInventoryError`, reused from Package 4, never redefined) is thrown distinctly from the existing `CollectionCannotSupportError` whenever the wardrobe itself could support the tier but too much of it is currently unavailable — verified by rebuilding shortlists against the unfiltered pool only in the rare error branch, never guessing which cause applies.

**Boundary 2 — during closet matching / recommendation construction.** New `resolveDisplayAvailabilityState` (same module) plus a new, additive `LabeledPiece.matchedItemAvailabilityState` field, computed in `buildLabeledPieces` (every `LookResultCardView` caller) and `buildTripDayLabeledPieces`/`resolveClosetConstrainedPieces` (trip days), read-only, AFTER a match is found — never excludes an unavailable item from matching. **Deliberately data-layer only in this pass** — see §8 for why the rendering half (`GarmentTile.tsx`'s `provenanceCaption`) was not touched.

**Boundary 3 — after generation/variant construction, before recommendations are accepted.** For Build-from-closet's primary generation, this is redundant by construction (no separate backstop needed): `itemsById` itself is already the filtered pool, so there is no second pool for `ensureFootwearPresent`'s fallback to escape into. For Build-from-closet's **variations**, a real backstop was added: kept pieces (`keepItemIds`) are deliberately NOT availability-filtered (see §3), so a defense-in-depth filter runs on `resolveChoiceOutfits`'s output, dropping any outfit whose non-kept items aren't in the filtered set — the same insertion-point philosophy B4/F7 already established (the full resolved composition, not a third parallel pass). Verified directly with a mocked-provider test (a "hallucinated" pick of an excluded item is rejected, the valid sibling outfit still delivered) — see §6.

## 3. Garment identity improvements

Traced the full chain (closet inventory → AI output parsing → closet matching → outfit persistence → Week plan persistence → variant construction → wear confirmation) before changing anything. Two real findings, both fixed with the minimum necessary change:

1. **The real gap was a confidence THRESHOLD, not a missing persisted field.** Week's wear-confirmation fast path already re-derives `LabeledPiece[]` live, at confirmation time, via the exact same `buildLabeledPieces`/`findBestClosetMatch` machinery every other screen uses — this is structurally sound (more robust than any persisted generation-time snapshot, since it reflects the closet's current state). The actual bug: `isFastPathEligible` treated ANY non-null `matchedClosetItem` as "confidently established," including a weak `'alternative'`-tier fuzzy guess from the free-text pipeline — a real candidate but explicitly not exact (a pair can score ~92% and still be the wrong garment, per `lib/closet-match.ts`'s own `MatchTier` contract). Fixed by requiring `matchTier === null` (a direct/certain reference) or `matchTier === 'exact'`; `'close'`/`'alternative'` now correctly fall through to the exception-path checklist. No new persisted field, no AI-output-parsing change.
2. The anchor-identity mechanism (`anchorClosetItemIds`) in the free-text tier-generation pipeline was investigated and confirmed NOT structurally force-included anywhere — it only computes the `anchorOutsideCollection` provenance flag. There is therefore no "silent substitution of an explicitly selected unavailable anchor" risk in that file specifically; that risk is real only for trip planning's pinned "definitely bring" anchor (fixed, §2/§8) and, for the free-text pipeline itself, is a UI-layer concern (only the Create Look form knows whether an uploaded anchor image is a closet reference) outside this pass's "no UI integration" boundary for the generation workstreams — recorded, not silently worked around.

## 4. Wear-event identity correction and regression evidence

Investigated Package 5's disclosed `(dayKey, sourceType: 'planned')` fix carefully rather than assuming it was sufficient. Traced the real mechanism: `useWeekPlan.ts`'s `hydrate()` calls `replaceWeekPlan()` on **every** screen focus, which calls `upsertWeekPlanItemForDay()` with a brand-new `randomUuid()` id for every day, every time (hard delete — cascading `wear_events.source_week_plan_item_id` to `NULL` via its own FK — then insert), regardless of whether anything actually changed.

Confirmed the literal scenario already works: a mere sketch refresh (same `requestId`, new row id) correctly corrects the existing event in place — pinned by a direct test.

Found a **second, more serious bug** the first fix didn't address, exactly as the authorization anticipated: nothing distinguished a mere refresh from a genuine "Change outfit" plan replacement. Reproduced with a failing test BEFORE writing any fix: confirming Outfit A, then legitimately replacing the day's plan with Outfit B, left Outfit A's stale confirmation findable by date alone — `hasLoggedWearForDate` wrongly reported the day as "already confirmed" for an outfit the user never actually confirmed wearing, with no UI path prompting re-confirmation.

**Fix**: new additive migration `0011_wear_event_source_request_id.sql` (`wear_events.source_request_id`, nullable) stamps the week_plan_items row's own `requestId` — stable across a refresh, genuinely different after a real replacement — onto each `'planned'` confirmation. `confirmPlannedDay` now fetches the CURRENT plan row first and compares: a match (or a legacy `null`, never retroactively judged) corrects in place as before; a genuine mismatch soft-deletes the stale event (preserving its own historical record intact, never overwriting it) and logs a fresh one for the outfit actually being confirmed. `hasLoggedWearForDate` takes the current `requestId` too, so the UI never shows a stale confirmation as current. Closet-only days use their `outfit.id` as the equivalent stable identity (exactly what `assignClosetOutfitToWeekDay` already writes as `requestId`).

**The exact 5-step scenario**, verified by one consolidated test: plan an outfit → confirm wear → a sketch refresh recreates the planner row (same `requestId`, new row id) → reopen the plan → confirm/correct again — exactly one `wear_events` row throughout, stable id, never duplicated — with a separately-logged ad hoc wear event on the same date present from the start and confirmed completely untouched at every step (multiple legitimate wear events per day preserved).

## 5. Completed schedule-preference controls

Closed Package 5's disclosed gap. `careServiceReturnOffsetDays`/`careServiceReturnTime` had sensible defaults in `app-settings-storage.ts` since Package 3 but no Settings UI. Added two rows ("Return window" / "Return time") to the existing Care preferences card, using the exact same restrained fixed-option SelectionSheet pattern the pickup-day/cadence/anchor-date rows already use.

Found and fixed a real inconsistency: `createDraftBatch` already read the configured offset for a draft's provisional placeholder, but `confirmBatchHandoff` — the call establishing the REAL committed return date — was called with no options at all, silently falling back to `care-service.ts`'s own hardcoded 4-day/18:00 default regardless of configuration. `useCarePickupPrepare.ts`'s `confirmPickup` now threads the same settings through.

Added the manual per-handoff return-date override: a new "Expected return" row on the Prepare Pickup screen (a restrained 10-day SelectionSheet), explicit and reversible, scoped to that one handoff only — never a new standing preference. Existing DST-safe calendar math (`lib/week-days.ts`) untouched; only the configuration UI changed.

## 6. Test results and TypeScript verification

Independently re-run by me, repeatedly, throughout this pass:

- **`tsc --noEmit`: 0 errors**, at every checkpoint.
- **`vitest run` (final): 268 test files passed (268), 2259 tests passed (2259), 0 skipped, 0 failed.**

Before this pass (Packages 1-5 tip): 266 files / 2219 tests, 0 skipped, 0 failed. Net across all of Package 6: **+2 files, +40 tests**, zero regressions at any of the 10 checkpoints (each independently verified green before the next began).

No existing test was suppressed, weakened, or deleted. The same pre-existing, unrelated flake Package 1's own report first disclosed (`requestId: 'req-primary'`, an analytics/usage-tracker test, touching no Rotation file) was observed on one of several full `vitest run` passes during this work and did not reproduce on immediate re-run — inherited, not introduced by anything in this pass.

New coverage by checkpoint: `lib/availability/__tests__/generation-availability-scope.test.ts` (12 tests, the shared module); `isFastPathEligible` confidence-tier tests; 5 new availability tests in `closet-outfit-generation-wardrobe.test.ts` + 1 provider-hallucination backstop test; 2 new tests in `outfits-generation-service.test.ts`; 6 new per-day tests in `trip-day-generation-wardrobe.test.ts`; 5 new matched-item-availability tests across `outfit-piece-display.test.ts`/`look-result-card-helpers.test.ts`; the wear-event identity reproduction + fix + 5-step scenario tests in `week-wear-confirmation.test.ts`; a `source_request_id` column assertion in `rotation-r0-migration-integrity.test.ts`; 5 new tests for the schedule-preference helpers/hook.

**B4/F7**: re-confirmed unchanged by direct code read at the end of this pass (both call sites grepped one final time) — neither file was touched by anything in Package 6.

## 7. Implementation commits and checkpoints

| Commit | Checkpoint |
|---|---|
| `21aa591f` | 1 — shared availability pool-filter module |
| `86a61785` | 2 — Workstream C: confident-match-tier fix |
| `20367228` | 3 — Build-from-closet availability enforcement |
| `037bc626` | 4 — tier-generation (closet-only) availability enforcement |
| `942a9ae6` | 5 — trip-planning availability enforcement, per-day + pinned-anchor fix |
| `55adb273` | 6 — enforcement point 2 data layer (matched-item availability) |
| `3f102b6a` | 7 — Workstream D: wear-event identity regression fix (migration 0011) |
| `da53686b` | 8 — Workstream D: explicit 5-step scenario test |
| `2ec057b3` | 9 — Workstream E: schedule-preference controls |
| `3dde9db5` | 10 — Workstream F: provider-hallucination backstop test |

## 8. Remaining limitations and deviations

1. **Enforcement point 2 is data-layer only** — `matchedItemAvailabilityState` is computed and tested but not yet rendered anywhere. `GarmentTile.tsx`'s `provenanceCaption` was deliberately not touched: CLAUDE.md requires a 4th caption state to stay textually distinct, never collapsed into the existing ownership/match-source badge, and deciding exactly how to present that is a UI-design decision this pass's "no production UI integration" boundary (for the generation workstreams specifically) defers to a future package.
2. **The captioning helper omits the Decision 2 dress-shirt-mandatory-pressing preference** (unlike the hard generation-pool-filter functions) — folding an async `loadAppSettings()` read into a synchronous, render-time function shared by every `LookResultCardView` caller would be a much larger change for a display-only hint. Flagged in the function's own doc comment.
3. **The free-text (non-closet-only) AI-anchor pipeline has no pool to filter at all** — availability for Style a piece / Ask a Stylist without the closet-only toggle remains a captioning-only concern (point 2), matching the original ROTATION_AVAILABILITY_CONTRACT.md design; this is not a gap introduced by this pass.
4. **Trip planning's pinned anchor**: an unavailable "definitely bring" anchor is excluded from pinning for that day rather than blocking the day's generation entirely or surfacing an explicit, user-facing conflict — a deliberate, disclosed scoping decision (a hard block on a whole multi-day trip over one temporarily-unavailable pinned piece seemed like a worse regression than the gap being closed; a true actionable-conflict surface would need Travel Planner UI changes, out of scope here). **Open product question for Karim**: should this instead hard-block that day's generation with an explicit conflict message?
5. **Accessory-toggle entry points** (`updateOutfitAccessoriesLocally`, `updateTripDayAccessoriesLocally`) were not given availability filtering — consistent with their pre-existing, equally-unscoped wardrobe behavior; not named in the authorization's choke-point list.
6. **No `renderHook` test for `confirmPickup`'s own offset/time/override wiring** — covered by `tsc` + direct code review, not by a dedicated test (would require mocking a large multi-repository `load()` pipeline for one wiring assertion); disclosed rather than silently skipped.
7. Everything built in Packages 1-6 remains reachable only from the screens/pipelines Package 5 already wired — no new screen or route was added in this pass, only existing generation files and the existing Care preferences/Prepare Pickup screens.

## 9. Package 7 release-verification plan (description only — not executed)

Per the authorization, this section lays out what Package 7 will need; nothing below was attempted in this pass.

1. **Native simulator build + install**, using isolated synthetic data (never live wardrobe data) — a full `expo prebuild`/native build cycle, which this pass deliberately did not trigger on its own initiative.
2. **Actual screenshots** of the 12 Rotation interaction flows from ROTATION_INTERACTION_SPEC.md, taken from that real build.
3. **Hands-on visual/interaction review** of the new Care dashboard, pickup/batch screens, Week's wear confirmation, and the two new Settings rows.
4. **End-to-end generation integration with mocked providers on the real build** — this pass's Workstream F tests are the foundation (unit-level, mocked-provider), not a substitute for exercising the actual wired pipeline on-device.
5. **Full older-application compatibility testing** against a disposable migrated database — the existing build-11-schema test remains SQLite-level evidence only, not full older-binary verification; still an outstanding, device-dependent gate.
6. **Migration integrity + non-destructive-rollback re-verification** for the full `0000`-`0011` chain on a real or representative device-like environment.
7. **Existing sketch/carousel/immersive-viewer regression checks** — confirm none of Package 6's generation-pipeline changes visibly affect sketch generation or the viewer (code-level reasoning says they shouldn't — no sketch/image code was touched — but this needs a real look).
8. **Physical-device acceptance** of the full Rotation feature set end to end.
9. **Canonical-branch integration and a uniquely-identified release candidate**, following this incident's own established preflight-guard/provenance discipline.

---

Stopping here, at the Package 7 approval gate, per the authorization document. Nothing in this pass was pushed, deployed, or wired into any paid AI call. §8's deviations (especially item 4, the pinned-anchor open question) and §9's plan are the two sections most worth Karim's attention before Package 7 begins.

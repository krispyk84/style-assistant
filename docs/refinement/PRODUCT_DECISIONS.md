# Product Decisions — Project Swiss: Product Refinement

Package 00 deliverable. Written Dec 14, 2026.

The options are taken from §5 of the ChatGPT consolidated plan. Finding references are checked against
the canonical log (`EXPLORATORY_REVIEW_PLAN.md` / REVIEW_LOG.md). The canonical log records Karim's
resolution on Dec 14 at about 08:18 ("all six accepted as recommended").

---

## Part A — Approved decisions (D01–D06)

These six are closed. Packages 01–07 apply them and do not re-open them.

### D01 — Generation commitment

- **Resolves:** #47 (P1). Applied by Package 02 (2.3) and to every creation mode by Package 03.
- **Options considered (plan §5):**
  - A. Inline summary plus a single Generate button. Fastest, but risks inadvertent high-usage requests.
  - B. A confirmation sheet every time. Maximum visibility, but repetitive friction.
  - C. Inline summary with conditional confirmation. Balances protection and convenience, but needs a defined confirmation policy.
- **Approved:** **C — Inline summary with conditional confirmation.**
- **Status:** APPROVED by Karim, Dec 14, 2026 — all six recommendations accepted as recommended.
- **Constraint carried with it (plan §5, not a new decision):** Karim must approve what counts as a request
  needing additional confirmation. Do not invent token thresholds or dollar values. That policy is now
  **resolved** (Dec 14, 2026): see **O-1** in Part C.

### D02 — Default number of looks

- **Resolves:** #49 (P2) and #51 (P1). Applied by Package 03.
- **Options considered:** One (lowest cost, limited choice) / **Three** (meaningful variety without overload) /
  Five (broadest choice, but the most cost, latency and overload).
- **Approved:** **Three.** Keep 1/3/5 as structured-generation choices where supported. The conversational
  workflow need not generate several looks automatically.
- **Status:** APPROVED by Karim, Dec 14, 2026 — all six recommendations accepted as recommended.

### D03 — Closet-only defaults

- **Resolves:** #52 (P1). Applied by Package 03.
- **Options considered:**
  - Closet-only in every mode. Predictable, but restricts inspirational styling.
  - **Intent-specific defaults.**
  - Remember the last-used preference. Convenient, but a stale setting can silently mislead.
- **Approved:** **Intent-specific defaults per creation mode.**
  - Build from closet uses owned pieces by its nature.
  - Style a piece prioritizes owned pieces and makes permission to suggest unowned items explicit.
  - Ask a stylist may be more exploratory once the user understands the distinction.
  - Principle: the user always knows whether Vesture is dressing them from their wardrobe or recommending additional pieces.
- **Status:** APPROVED by Karim, Dec 14, 2026 — all six recommendations accepted as recommended.
- The concrete toggle default for Ask a stylist ("may be more exploratory") is an implementation detail
  that still needs confirming: see **O-12**.

### D04 — Saved-look detail

- **Resolves:** #60 (P2). Applied by Package 07.
- **Options considered:**
  - Viewing surface only. Minimal; actions live elsewhere.
  - Full operational home. Maximum function, but risks crowding and duplication.
  - **Context-sensitive operational surface.**
- **Approved:** **Context-sensitive operational surface.** One meaningful primary action plus a few
  secondary actions appropriate to the look's state. Planner-related actions remain subject to Round 7.
- **Status:** APPROVED by Karim, Dec 14, 2026 — all six recommendations accepted as recommended.
- The log records #60 as "an undecided product model; decide before adding any toolbar". D04 settles that
  model. The planner-related action set is still open: see **O-2**.

### D05 — Membership commitment

- **Resolves:** #35 (P1, covered by #42) and #42 (P1). Applied by Package 02 (2.1).
- **Options considered:** Immediate toggle with Undo (fast, but needs reliable undo and accidents still
  happen) / **Temporary checkmarks with Done** (clear commitment, supports multiple wardrobes, one extra tap).
- **Approved:** **Temporary checkmarks with a single Done action.** Dismissing or cancelling discards
  uncommitted changes. This matches the reviewer's preferred interaction in log #42 ("explicit membership
  indicators, temporary selection, single Done confirmation").
- **Status:** APPROVED by Karim, Dec 14, 2026 — all six recommendations accepted as recommended.

### D06 — Default gallery density

- **Resolves:** no numbered finding. **The canonical log has no finding number for this decision.** Its
  source is the Round 4 record: "Density: all three options retained, 3-column is the reviewer's preferred
  default." It is related to #26 (truncation at 4-column) and bounded by the R3 do-not-touch entry
  "adjustable 2/3/4-column density (all three retained)". Applied by Package 05 (5.1).
- **Options considered:** Keep the current default / **Three columns for new installations only.**
- **Approved:** **Three columns for new installations only.** Every existing user's selected preference is
  kept.
- **Status:** APPROVED by Karim, Dec 14, 2026 — all six recommendations accepted as recommended.
- **Package 00 observation (no action taken):** at the base commit `64012366`,
  `app/(app)/closet-grid-utils.ts` already sets `DEFAULT_CLOSET_DENSITY = 3`, and an unknown or invalid
  persisted value falls back to it. The 4-column grid seen on Karim's device in Round 3 is therefore most
  likely his stored preference. D06 may need **no behaviour change**, only verification and a test that a
  stored 4 survives. Package 05 must confirm this before changing anything.
- **Package 05 verification (Dec 14, 2026): VERIFIED — no code change.** Traced end to end: the Closet's
  density state starts at `DEFAULT_CLOSET_DENSITY` (3) and is replaced only by the coerced stored value
  (`coerceClosetDensity`; an absent or invalid value gives 3 and is **not** written back). The only
  density writer is the user's own change in View options (`saveAppSettings({ closetDensity })`); every
  other `app-settings` writer merges (patch or load-then-spread), so none resets a stored 4. The narrow-
  viewport / large-text clamp (`resolveEffectiveDensity`) changes only what renders, never the stored
  preference. Pinned by `app/(app)/__tests__/closet-density-d06.test.tsx` (real `closet.tsx`, in-memory
  storage: fresh install → 3 with no write; stored 4 renders 4 and is never rewritten on mount/unmount;
  clamped render keeps the stored 4; 2/3/4 switching persists and survives a remount) and
  `lib/__tests__/app-settings-closet-density.test.ts` (a stored 4 survives every other settings writer).
  Not changed, noted: signing out runs `clearAllLocalUserData`, which wipes app settings (density
  included) as part of the deliberate per-user local-data wipe; the next sign-in starts at 3.

---

## Part B — Decisions and questions still open (NOT covered by D01–D06)

These are clearly separate from the approved six. Package 00 does not resolve any of them. Each one lists
the log or plan text that leaves it open.

| ID | Open item | Source | Blocks |
|---|---|---|---|
| O-2 | **Planner-related actions on saved-look detail** (e.g. Add to week) | Plan §5 D04 / Package 07; log #60 nuance | Package 07 planner actions (rest of 07 can proceed) |
| O-3 | **Home action semantics:** what "Wear this" actually does vs "Add to planner"; what counts as a planned look; how outfit identity is preserved | Log #3; log direction change ("decisions … stay Karim's"); plan 6.1/6.4 and Round 7 brief | Package 06 planner-dependent behaviour (6.1, 6.4) |
| O-4 | **Wardrobe Intelligence placement** | Log #31: "its experience to be reviewed before deciding placement"; plan Round 10 | Any move of Wardrobe Intelligence (excluded from Package 05) |
| O-5 | **#34 source image:** an intentional source reference, or a web-import extraction defect? And is a clean crop or replacement asset wanted? | Log R4 observations ("Product/data question"); plan §6 | DCR-02 approval; whether to look at a web-import code fix |
| O-6 | **#16 root cause:** closet-matching false negative, or the garment is genuinely absent? Is it routine (→ potential P0)? | Log #16 ("unverified which. Potentially P0 if routine") | Package 06 (6.2) severity and scope. This is an evidence question as much as a decision |
| O-7 | **Closet count 274 vs 267 baseline:** confirm this is closet growth since Dec 10 | Log R3 observations ("flagged for Karim to confirm; not treated as a bug") | Nothing directly; fixture/baseline accuracy |
| O-9 | **#45 semantics:** does the "Help me choose" stylist entry launch the same Ask-a-stylist conversation or a different capability? | Plan 03 #45 ("clarify"); log #45 | Package 03 naming for #45/#46. Needs read-only investigation, then Karim's naming confirmation |
| O-10 | **Persisted outfit renames (#13/#14/#59) and #61 stored value**, one record at a time | Plan §6; plan 4.1 ("illustrative directions only, NOT authorized renames") | DCR-03 / DCR-04 |
| O-11 | **Per-item legacy artwork regeneration** (paid) | Log #40 ("existing pieces updated selectively"); plan §6 | DCR-05. No items proposed |
| O-12 | **Ask a stylist closet-only default** under D03 ("may be more exploratory when the user understands the distinction") | Plan §5 D03 | Package 03 default for that one mode |

O-1, O-8 and O-12 have moved to Part C (resolved). The remaining IDs keep their numbers.

---

## Part C — Resolved open items

### O-1 — D01 confirmation policy (RESOLVED)

- **Resolved:** Dec 14, 2026, by Karim (Package 02 authorization). Originally opened under D01 (plan §5:
  "Karim must approve what qualifies"; log #47).
- **Policy:** every generation-ready screen shows an inline summary of what the primary action will do —
  what will be generated and how many looks. A usage/cost implication appears only where the app can
  substantiate it from real data; no token counts, dollar values or other invented precision. An
  additional confirmation sheet appears **only** when at least one of Karim's three triggers applies:
  - **T1** — the requested look count is **above the default of 3**;
  - **T2** — **closet-only is OFF** (the request may suggest pieces the user does not own);
  - **T3** — the request **regenerates over an existing saved look**.

  With no trigger, the inline summary plus the primary action is the whole commitment boundary.
- **Binding regardless of triggers:** configuring never auto-initiates generation; opening or dismissing a
  selector never initiates AI activity; disabled submission controls name the missing prerequisite;
  repeated taps on the primary action submit one logical request only.
- **Implemented by:** Package 02 (`lib/generation-commitment.ts` — the T1 threshold is the single named
  constant `GENERATION_DEFAULT_LOOK_COUNT`; `components/generation/GenerationConfirmSheet.tsx`). Package 03
  aligns the creation flows' actual look-count defaults (D02) to that constant and applies the same
  contract to every creation mode.

### O-8 — Reviewer copy/IA proposals (RESOLVED — two applied, one declined with reason)

- **Resolved:** Dec 14, 2026, under Karim's Package 05 authorization. Originally: log #31, #41, #43; log
  Final deliverables ("Karim decides what becomes work").
- **#31 tool titles — IMPLEMENTED.** "Does this work in my closet?" → **"Evaluate a piece"**; "Pair two
  items" → **"Create a set"**; "Add to wardrobe…" → **"Add to wardrobe"**
  (`components/closet/ClosetToolsMenu.tsx`). Titles only; every action is unchanged. Wardrobe Intelligence
  was not moved (O-4 stays open).
- **#43 menu order — IMPLEMENTED.** Build around this / Wardrobes / Edit details / Pair with another item
  (`components/closet/ClosetGrid.tsx`). "View details" removed (a tap already opens the item); no
  destructive row; Build around this opens Style a piece's configuration, never a generation.
- **#41 "Essentials" → "The details." — NOT APPLIED, deliberately.** The label sits beside "Styling
  details" and "Personal details" in the same shared property list: "The details." would be redundant
  with both and break their parallel naming (which details?). The period-ended editorial titles ("The
  pieces.", "The stylist's note.") are a sectionHeading-level device for outfit sections, not small group
  labels. The list is also shared with Add to Closet's review and edit mode, so the rename would reach
  surfaces the reviewer did not assess. The rest of #41 (no bare "—", no "One size" on accessories, Color
  merged into color family only when identical, "Textured", more prominent membership) **is** implemented.
  Karim can still ask for the rename; it is a one-line label change in `WardrobePropertyList.tsx`.

### O-12 — Ask a stylist closet-only default (CONFIRMED)

- **Confirmed:** Dec 14, 2026, by Karim. Originally opened under D03 (plan §5: Ask a stylist "may be more
  exploratory when the user understands the distinction").
- **Decision:** Ask a stylist starts with closet-only **OFF**, per D03's intent-specific defaults. The
  section is never silent: the user always sees whether Vesture is dressing them from their wardrobe or
  may suggest pieces they don't own.
- **Implemented by:** Package 03 (`components/forms/ClosetSourcingSection.tsx` /
  `lib/generation-commitment.ts`'s `resolveClosetSourcing`; pinned by
  `components/forms/__tests__/useStylistOutfitForm.test.ts`). Karim's confirmation needs no code change.

### Style a piece look count — 1 / 3 stands (CONFIRMED)

- **Confirmed:** Dec 14, 2026, by Karim. Follows from D02 (Package 03, #49/#51).
- **Decision:** Style a piece keeps the look-count choices **1 / 3** (default 3). The "2 looks" option
  removed under D02's reading of the shared 1/3/5 vocabulary is **not** restored. 5 is not offered
  because Style a piece's variant fan-out is capped at 3 end to end (`STYLE_A_PIECE_MAX_LOOKS`).
- **Implemented by:** Package 03 (`components/forms/useCreateLookRequestForm.ts`,
  `lib/generation-commitment.ts`'s `GENERATION_LOOK_COUNT_OPTIONS`). No code change.

### #61 — Placeholder anchor description removed at the source (APPROVED, COMPLETED)

- **Approved:** Dec 14, 2026, by Karim. Completed in the follow-up commit that records this entry.
- **Problem:** the outfit prompt builders (`domain/ai-prompts/outfits.prompts.ts`) substituted the literal
  sentence "No text description provided." for an anchor with no text description. The model echoed it
  back as the anchor wording, and it was saved into records as if it were a description.
- **Fix (source only):** a photo-only anchor is now listed without any description
  (`- anchorItem N | hasImage: true`), and the legacy `anchorItemDescription:` line in the regenerate-tier
  prompt is omitted when empty (`hasAnchorImage:` is kept). The model can still tell a photo was supplied.
  Covered by `domain/ai-prompts/__tests__/outfits.prompts.test.ts`.
- **Not covered:** already-stored values. Correcting them is **DCR-04**, a separate data operation that
  remains **unauthorized** (see O-10). Display-time suppression from Package 04 (`isInternalPlaceholderText`)
  stays in place for that legacy data.

---

Housekeeping, not a product decision: the log asks that Karim be reminded he can restore his usual
Auto-Lock setting once no more device rounds are planned.

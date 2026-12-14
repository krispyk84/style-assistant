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
| O-8 | **Reviewer copy/IA proposals not yet confirmed as work:** #31 tool titles ("Evaluate a piece", "Create a set", "Add to wardrobe"); #41 "Essentials" → "The details."; #43 menu order (Build around this / Wardrobes / Edit details / Pair with another item) | Log #31, #41, #43; log Final deliverables ("Karim decides what becomes work") | The exact copy in Package 05. Confirm at Package 05 scope approval |
| O-9 | **#45 semantics:** does the "Help me choose" stylist entry launch the same Ask-a-stylist conversation or a different capability? | Plan 03 #45 ("clarify"); log #45 | Package 03 naming for #45/#46. Needs read-only investigation, then Karim's naming confirmation |
| O-10 | **Persisted outfit renames (#13/#14/#59) and #61 stored value**, one record at a time | Plan §6; plan 4.1 ("illustrative directions only, NOT authorized renames") | DCR-03 / DCR-04 |
| O-11 | **Per-item legacy artwork regeneration** (paid) | Log #40 ("existing pieces updated selectively"); plan §6 | DCR-05. No items proposed |
| O-12 | **Ask a stylist closet-only default** under D03 ("may be more exploratory when the user understands the distinction") | Plan §5 D03 | Package 03 default for that one mode |

O-1 has moved to Part C (resolved). The remaining IDs keep their numbers.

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

---

Housekeeping, not a product decision: the log asks that Karim be reminded he can restore his usual
Auto-Lock setting once no more device rounds are planned.

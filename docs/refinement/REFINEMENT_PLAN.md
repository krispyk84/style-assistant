# Refinement Plan — Project Swiss: Product Refinement (reconciled)

Package 00 deliverable. Written Dec 14, 2026 on branch `project-swiss/product-refinement` (base
`local-first/migration` @ `6401236639cc93539b0a8a7eb1043a71d8f1f387`).

This is the ChatGPT consolidated plan (`~/workspace/vesture/REFINEMENT_PLAN_CHATGPT.md`) reconciled against
the **canonical findings log** (`~/workspace/vesture/EXPLORATORY_REVIEW_PLAN.md`, called REVIEW_LOG.md on
the Mac mini). **Where they disagree, the canonical log governs.** Each disagreement is listed in
§ Discrepancies.

Companion documents:

- `FINDING_DISPOSITION_REGISTER.md`: one primary disposition for each of #1–#61.
- `PRODUCT_DECISIONS.md`: D01–D06 approved, plus the open items O-1…O-12.
- `DATA_CORRECTION_REGISTER.md`: dry-run-only data proposals DCR-01…05.
- `BASELINE_REPORT.md`: branch, provenance and test baseline.

> **Authorization status.** Package 00 only. **Package 01 is NOT authorized.** It stays gated on Karim
> approving this reconciled output. This document plans Packages 01–07. It does not start them.

---

## 1. Canonical do-not-touch registers (verbatim from the log)

These are copied exactly from the canonical log. Each package section below names the entries that bind
it, by register ID, and quotes them. Entries are not paraphrased into weaker language.

**DNT-R1 — Round 1 register (ChatGPT, explicit):**
> wordmark size/positioning; Vermilion punctuation as brand signature; full-width editorial hero concept;
> profile avatar placement; five-tab navigation structure; prominent central Create button; restrained
> monochromatic interface; date & weather integration.

Also from the Round 1 record: "do NOT do another wholesale Home redesign."

**DNT-R2 — Round 2 register:**
> immersive viewer composition; two-column Anatomy grid; ownership/match indicators; stylist's note
> structure; progressive "Read more" disclosure; whole-outfit review concept; Love it / Not for me
> feedback; garment imagery style.

Also from the Round 2 record, on the immersive viewer: "Explicit instruction: do not redesign this screen."

**DNT-R3 — Round 3 register:**
> image-led gallery; adjustable 2/3/4-column density (all three retained); virtual All my closet; wardrobe
> membership without garment duplication; grouped category browsing; consolidated Closet tools sheet.

**DNT-R4 — Round 4 register:**
> the separation between navigation controls and garment title; the metadata layout itself; property rows;
> editorial realism as the standard for new illustrations; legacy images retained (no bulk regeneration).

Round 4 binding instructions recorded in findings:

- #40: "Explicit reviewer instruction: do NOT bulk-regenerate legacy images for consistency; new work
  follows editorial realism, existing pieces updated selectively".
- #43: "Preserve the sheet pattern; keep destructive actions out of this menu".

Round 4 record positives:

- "search retaining the Mason Duffel query after Item Detail is a POSITIVE"
- "'12 of 274 · Blazer' filter reporting is clear"
- "category grouping is useful structure"
- "Density: all three options retained, 3-column is the reviewer's preferred default."

**DNT-R5 — Round 5 register:**
> the Create sheet's three-option structure, restrained icons, concise descriptions; formality rows with
> visible selected state; progressive Preferences disclosure; wardrobe counts in selectors; multiple
> starting-piece sources; the temporary anchor model; conversational framing, stylist portraits and
> descriptions; disabled primary actions when required input is missing.

Also #45: "do not remove the entry point".

**DNT-R6 — Round 6 record (no single register line; these are the preserve statements):**

- #58 "POSITIVE / preserve: 'Sketch unavailable' broken-image fallback is legible and well designed" (graded Preserve).
- "the Looks Filter sheet's restrained selection rows are evidence the simple-row pattern is the right house direction … — preserve."
- "History's 50-look retention notice is good transparency; 'All looks loaded' is a good end state."
- "The Brown corduroy detail continues the protected strengths (The pieces., match indicators, stylist note, feedback)".
- #57 direction: "preserve both image types; add lightweight provenance metadata … not a large badge."
- #60: "decide before adding any toolbar" (now decided by D04).

**DNT-G — Standing guardrails and direction (log):**

- "No paid AI generation, no purchases, no sign-out, no permission changes, no settings changes without
  Karim's explicit authorization for that specific action."
- #35: the membership sheet is "a standing automation hazard". No automation taps membership rows on live data.
- Direction change, Dec 14: "Builds land on a fix branch off local-first/migration with tests; deployment
  and device verification wait for the phone."
- Round 6 record: the header behaviour is "To be fixed as ONE cross-screen refinement, not per-screen."

**Plan-level constraints with no canonical source** (kept as governance constraints, labelled
non-canonical, see Discrepancy X-11): Switzer typography; Vermilion `#C83B32` (hex); Hugeicons;
local-first direction; existing AI-provider arrangements; deprecation of the legacy Render backend; "Fifty-look
retention policy: no change"; "existing pairing capability".

---

## 2. Dependency map (plan §3/§4, reconciled)

```
            ┌──────────────┐
            │ 00 Reconcile │  (this package — gate: Karim approves)
            └──┬────┬────┬─┘
               │    │    │
        ┌──────┘    │    └───────────┐
        ▼           ▼                ▼
  01 Navigation  02 Trust &       04 Editorial identity
  continuity     selection        & provenance
     │  │         │   │              │      │
     │  └───┐ ┌───┘   │              │      │
     │      ▼ ▼       │              ▼      │
     │   03 Unified   │        06 Home intelligence
     │   creation     │        (planner parts gated on Round 7 / O-3)
     │                │                     │
     ├──────┐  ┌──────┘                     │
     │      ▼  ▼                            │
     │   05 Closet & Item Detail            │
     │                                      │
     └───────────► 07 Looks lifecycle ◄─────┘(04)
                   (needs 01, 04, D04; planner actions gated on O-2)
```

| Package | Priority (plan table) | Effort | Depends on | Extra gates from reconciliation |
|---|---|---|---|---|
| 00 | Mandatory | Small | — | Karim approves this output |
| 01 | High | Medium | 00 | #37 fix needs a native-touch reproduction first |
| 02 | High | Medium | 00, product decisions (D01, D05 now approved) | 2.3 final design needs O-1 (confirmation policy) |
| 03 | High | Large | 01, 02 | O-9 (#45 semantics) and O-12 (Ask a stylist closet-only default) before final copy/defaults |
| 04 | High | Medium | 00 | Persisted title/data changes only via DCR items |
| 05 | Medium (plan text says "Medium–High"; see X-13) | Medium | 01, 02 | O-8 copy confirmation; Wardrobe Intelligence relocation excluded (O-4) |
| 06 | High | Medium | 04 | Planner-dependent logic (6.1, 6.4) gated on Round 7 (O-3); #16 severity on O-6 |
| 07 | Medium | Small–Medium | 01, 04, D04 (#60) | Planner-related actions gated on O-2 / Round 7 |

Waves (plan §4): Foundation 00 + 01 → Interaction 02 + 03 → Editorial 04 → Catalogue 05 → Daily experience
06 + 07. Package 04 may run in parallel with 01/02. Each package gets its own branch and review, and is
independently reversible. Do not merge everything into one giant branch.

Per-package lifecycle (plan §9): Reconcile → Implement → Verify (automated) → Inspect (physical device) →
Review (against the original evidence and the do-not-touch entries) → Approve (Karim authorizes release).
**Implementation authorization is not release authorization.**

Definition of done for every package (plan §9, all required):

- Canonical finding references reconciled.
- Approved decisions documented.
- Do-not-touch entries verified.
- Automated tests pass, or baseline exceptions documented (see `BASELINE_REPORT.md`).
- Physical iPhone acceptance evidence: screenshots, action logs, installed-build provenance, and
  skipped/blocked criteria reported.
- Before/after screenshots compared.
- No unauthorized saved-data mutations or paid AI requests.
- No regressions on reviewed surfaces and no unintended changes to unreviewed surfaces.
- Rollback path documented.
- Karim's explicit release approval received.

---

## 3. Shared components used by unreviewed surfaces (plan §10 task 8)

A read-only scan of imports at the base commit found these. A change to a shared primitive reaches
surfaces that Rounds 7–12 have not reviewed yet: Week, Trips, Outfit Chat, Wardrobe Intelligence,
Fragrances, Profile/Settings. Plan §8 rule: **preserve existing behaviour on unreviewed surfaces, or adopt
the change only on reviewed surfaces, until further authorization.**

| Component | Reviewed consumers | **Unreviewed consumers** | Packages that would touch it |
|---|---|---|---|
| `components/closet/WardrobeSelector`, `WardrobePickerSheet`, `WardrobeManagerSheet` | Closet, GenerateOutfitsModal, CreateLookRequestFormView | **`TripModeScreen` (Trips)** | 02 (#48 removes management actions from the scope selector), 05 (#30) |
| `components/closet/closet-picker-modal` | Style a piece (`StartingPiecesSection`), Ask a stylist (`StylistOutfitFormView`) | **`TravelPlannerNewTripScreen`, `TripAnchorsScreen` (Trips)** | 03 (#54 category strip) |
| `components/ui/bottom-sheet-modal` | Closet sheets, Create sheet, Looks filter, generation modal, stylist chooser | **`week-day-actions-sheet`, `week-picker-modal`, `SwapOutfitChooserSheet`, `weather-forecast-modal`, `profile-menu-sheet`, `ProfileFormView`, `FragranceItemSheetView`, `SourcePickerSheet` (Trips), `fashion-trend-report-modal`** | 01 (#37 / 1.3 sheet scroll-vs-dismiss) |
| `components/ui/screen-header` | Item Detail (`ClosetItemSheetView`), results/tier, create form | **`OutfitChatScreen`, `OutfitChatDetailsScreen`, `TripDayVariantsScreen`, `SelfieReviewScreen`, `ClosetFitCheckScreen`, `CompareScreen`** | 01 (1.1 compact header) |
| `components/ui/segmented-control` | Closet, Looks, create form | **`TravelPlannerNewTripScreen`, `ProfileFormView`, `OnboardingStepMeasurements`** | 01 (Looks header), 03 |
| `components/generated/GeneratedSketchPanel` | Looks grid, results card, compare | **`WeekDayCard`, `ClosetWeekDayCard`, `trip-day-card`** | 04 (provenance; #58 fallback must not regress) |
| `components/ui/immersive-outfit-viewer` | Home, results, tier, compare | — | **Do not touch** (DNT-R2) |
| `components/ui/floating-back-button` | — | **Trips screens, packing list** | 01, if adopted as the compact-nav pattern |

Recommendation for Packages 01–05: change shared primitives **opt-in**, through a prop or variant, so
unreviewed consumers keep their current behaviour. Add a regression test per unreviewed consumer where the
primitive's default changes.

---

## 4. Packages

Findings are listed as **Primary** (the register's primary disposition) and **Touches** (cross-referenced
here, owned elsewhere).

### Package 01 — Navigation continuity

**Scope.**

- 1.1 Compact persistent navigation on scroll for Closet, Looks/History and Item Detail. Fixed **once**,
  across screens (log R6 record). Do not pin oversized headers.
- 1.2 Keep scroll position when a sheet is opened and dismissed without changes, and when returning from
  an item or outfit.
- 1.3 Standardize sheet scroll-vs-dismiss behaviour.

**Findings.** Primary: #25, #33, #37, #38, #56. Touches: #23 (header competition, 05).

**Binding do-not-touch (verbatim):**

- DNT-R1: "five-tab navigation structure; prominent central Create button"; "wordmark size/positioning".
- DNT-R2: "immersive viewer composition"; "do not redesign this screen".
- DNT-R3: "image-led gallery; adjustable 2/3/4-column density (all three retained); grouped category browsing; consolidated Closet tools sheet".
- DNT-R4: "the separation between navigation controls and garment title"; "search retaining the Mason Duffel query after Item Detail is a POSITIVE".
- DNT-R6: "the Looks Filter sheet's restrained selection rows … — preserve"; "'All looks loaded' is a good end state".
- DNT-G: "To be fixed as ONE cross-screen refinement, not per-screen."

**Acceptance criteria (device, plan + log):**

1. Deep-scrolled Closet keeps search, category/filter access, current wardrobe and view options reachable.
2. Dismissing View options with no changes leaves the same visible garment and a substantially identical offset (log #33, D16 before/after pair).
3. Opening a garment several categories down and closing it returns to the original location.
4. Opening and closing a search result keeps the query and results intact (R4 positive).
5. Looks/History keeps collection switching and Filter available while scrolled (#56).
6. **Owed from the log:** opening a look from a **deep** scroll position and returning keeps the position. Round 6 left this inconclusive and folded it into Round 7.
7. Item Detail close/back stays reachable at the bottom of a long record (#38).
8. **#37 precondition:** native-touch reproduction first. The long category sheet then scrolls both ways without unintended dismissal, and "All Items" stays reachable.
9. No overlap in small-screen and large-text states.
10. Compact-header transition judged with real interaction or video, not settled stills.
11. Unreviewed consumers of `screen-header` / `bottom-sheet-modal` (§3) are unchanged.

**Later-round impact.** The patterns become references for Week, Trips, Wardrobe Intelligence and Profile.
**Do not migrate those surfaces yet.**

### Package 02 — Trust, selection and confirmation boundaries

**Scope.**

- Three interaction classes: Browse, Configure, Commit.
- 2.1 Membership uses temporary checkmarks and a single Done (**D05**). Cancel or dismiss discards changes.
  Fix the "Not in any wardrobe" closet-vs-wardrobes wording (#42; the plan omits this).
- 2.2 Remove "New wardrobe" / "Manage wardrobes" from the generation scope selector (#48). Management stays
  reachable from Closet.
- 2.3 Generation commitment uses an inline summary with conditional confirmation (**D01**). Which requests
  qualify is **O-1, RESOLVED Dec 14, 2026** (Karim approved three
  triggers: look count above the default 3; closet-only off;
  regenerating over an existing saved look — see
  PRODUCT_DECISIONS.md Part C).
- Always: configuring never auto-generates; disabled submit explains what is missing; double tap → one
  request; selectors start no AI activity; usage/cost copy never implies precision the app can't back up.

**Findings.** Primary: #42, #47, #48. Touches: #35 (D05, implemented here), #53 (prerequisite
explanations; primary 03), #3 (Home action ambiguity; primary 06).

**Binding do-not-touch (verbatim):**

- DNT-R3: "virtual All my closet; wardrobe membership without garment duplication".
- DNT-R5: "wardrobe counts in selectors; multiple starting-piece sources; the temporary anchor model; disabled primary actions when required input is missing".
- DNT-G: "No paid AI generation … without Karim's explicit authorization for that specific action"; #35 "a standing automation hazard".

**Acceptance criteria:**

1. The membership sheet shows current state before any interaction.
2. Toggle on a **fixture** garment then cancel → unchanged. Toggle and Done → exactly one intended change.
3. The scope selector shows only sourcing options. **Trips' `TripModeScreen` behaviour is preserved or explicitly approved** (§3).
4. Opening every creation entry point starts no paid AI operation (network-intercepted).
5. Incomplete configuration names the missing requirement.
6. A double-tap submission in a mocked environment → one logical request.
7. Every confirmation threshold matches the policy Karim approves under O-1. No invented token or dollar thresholds.
8. **Mutation tests use disposable fixture inventory or isolated test data, never Karim's live wardrobe.**

**Later-round impact.** Round 7 (Week add semantics) and Round 8 (Trips) are not redesigned here.

### Package 03 — Unified creation experience

**Scope.**

- One shared configuration contract across Build from closet / Style a piece / Ask a stylist: starting
  point, anchor, wardrobe scope, occasion/formality, preferences, number of looks, commitment.
- The variation between modes is intentional, but **each retained difference must be justified**. The log
  does not grade the current differences as intentional (#44).
- Apply **D02** (default three looks, 1/3/5 where supported) and **D03** (intent-specific closet-only
  defaults; the Ask a stylist default is **O-12**).
- Fix naming drift (#46).
- Clarify #45 semantics (**O-9**) **without removing the entry point**.
- Fix anchor-title truncation (#50).
- Fix the Ask-a-stylist starting-piece ambiguity, prerequisite messaging, the "he" pronoun, and missing
  structured guidance (#53).
- Picker category strip: no clipping, row-style consistency (#54).

**Findings.** Primary: #45, #46, #50, #51, #52, #53, #54, #55. Touches: #44 (EXCLUDE; consequences via
#55), #47 (boundary from 02), #48 (from 02), #49 (D02), #24 (extended by #54).

**Binding do-not-touch (verbatim):**

- DNT-R5 in full: "the Create sheet's three-option structure, restrained icons, concise descriptions; formality rows with visible selected state; progressive Preferences disclosure; wardrobe counts in selectors; multiple starting-piece sources; the temporary anchor model; conversational framing, stylist portraits and descriptions; disabled primary actions when required input is missing."
- #45: "do not remove the entry point".
- DNT-R3: "virtual All my closet".
- DNT-G: no paid generation in testing without explicit authorization.

**Acceptance criteria:**

1. Each mode is understandable from its entry description alone.
2. Entry name, screen title and final action describe the same intent (#46).
3. Business Wardrobe and All my closet appear as scope choices wherever supported.
4. The anchor title is fully identifiable (#50).
5. Configuring changes no membership.
6. Defaults match D02 and D03 (and O-12 once decided).
7. Required and optional inputs are distinguishable. An incomplete request says exactly what is missing (#53).
8. Cancelling a session → no AI request and no saved-data change.
9. The picker strip is navigable without clipping (#54). **Trip consumers of `closet-picker-modal` are preserved or explicitly approved** (§3).
10. Equivalent selectors share gestures and selection states.
11. Copy is gender-neutral for both stylists.
12. Every paid route passes the D01 contract.
13. Generation tests use mocked/intercepted providers unless Karim authorizes a live test.

**Later-round impact.** Round 9 (Outfit Chat) must distinguish Ask a stylist from outfit-specific chat
before any further consolidation.

### Package 04 — Editorial identity, imagery and provenance

**Scope.**

- 4.1 Outfit names describe the outfit. Use a deterministic **presentation** fallback. **No silent
  overwrite of stored titles**; persisted renames only via DCR-03/DCR-04. Human-facing fallback for #61.
- 4.2 Image provenance: photo review vs generated look vs garment illustration vs source reference.
  Item Detail labels Illustration vs Original reference (#40), and also fixes the #40 P2 spacing/icon
  issues, which the plan omits.
- 4.3 Group variants only on trustworthy session data, never on title similarity (#59).
- 4.4 Editorial copy: no internal placeholders or artificial commentary. Keep the note structure (#20).
- Placeholders for unmatched garments (#19).

**Findings.** Primary: #8, #13, #14, #19, #20, #22, #27, #40, #57, #59, #61. Touches: #34 (DCR-02; labelled
here via #40), #50 (primary 03), #58 (PRESERVE), #2 (primary 06), #26 (primary 05).

**Binding do-not-touch (verbatim):**

- DNT-R2: "immersive viewer composition; two-column Anatomy grid; ownership/match indicators; stylist's note structure; progressive "Read more" disclosure; garment imagery style"; "do not redesign this screen".
- DNT-R4: "editorial realism as the standard for new illustrations; legacy images retained (no bulk regeneration)"; #40 "do NOT bulk-regenerate legacy images for consistency; new work follows editorial realism, existing pieces updated selectively".
- DNT-R6: #58 Preserve; "preserve both image types; add lightweight provenance metadata … not a large badge"; "History's 50-look retention notice is good transparency; 'All looks loaded' is a good end state."

**Acceptance criteria:**

1. Home titles identify the overall look without excessive truncation, including the viewer footer (#22).
2. Visually distinct outfits do not share one identical displayed title where avoidable (#13).
3. The same outfit presents consistently on Home and Looks.
4. Item Detail image type is labelled (#40).
5. Photo reviews and generated looks are distinguishable (#57).
6. No internal placeholder text is shown (#61).
7. Variants are related only on trustworthy data (#59).
8. A missing-image fixture keeps the existing "Sketch unavailable" fallback (#58).
9. All original artwork and source assets stay accessible (#34 source preserved).
10. No stored title, image or brand is changed by code.
11. Week and trip consumers of `GeneratedSketchPanel` are unchanged unless approved (§3).

**Later-round impact.** Rounds 7–8 review naming and provenance in planning. Round 9 reviews stylist
commentary. No planner or chat changes in this package.

### Package 05 — Closet & Item Detail refinement

**Scope.**

- 5.1 Gallery hierarchy:
  - Reduce header-control competition (#23).
  - Pagination-dot noise (#29; the plan omits it).
  - 4-column truncation (#26; the plan omits it).
  - Density default per **D06**. The base commit already defaults to 3, so verify before changing anything (see PRODUCT_DECISIONS D06).
- 5.2 Category selection uses the restrained row pattern with counts (#24) and pluralized headings (#28). Underlying values are preserved.
- 5.3 Search: focused state, result count, de-duplicated copy (#32). Brand normalization in search/display is code; the stored brand stays as it is (DCR-01).
- 5.4 Wardrobe management:
  - Existing wardrobes first, contextual rename/delete, distinct create vs manage.
  - Neutral placeholder and consistent secondary metadata (#30; the plan omits these two).
  - Keep the assurance that deleting a wardrobe does not delete garments.
- 5.5 Item Detail:
  - Metadata presentation (#41) **within the existing layout and property rows**, and more prominent membership.
  - Icon contrast and title-width risk (#39; the plan omits it).
- 5.6 Contextual menu (#43):
  - Reviewer order: Build around this / Wardrobes / Edit details / Pair with another item.
  - **Keep destructive actions out.**
  - The styling shortcut opens configuration, never generation.
  - The exact copy needs confirming (O-8).
- Tool title copy (#31; the plan omits it). Proposed titles need confirming (O-8). **Wardrobe Intelligence placement is excluded (O-4, Round 10).**

**Package 05 evaluation note — Wardrobe Intelligence placement (O-4, evaluate only, no move made).**
Wardrobe intelligence stays the single row under the tools sheet's "Analysis" heading. With #31's shorter
titles, the sheet now reads as three clear groups (Styling / Analysis / Wardrobe tools), and the
destination is one tap from the Closet header. Its current placement does not compete with any Package 05
change. What still argues for a review in Round 10: it is the only analysis destination and is not
discoverable outside the tools sheet (Home and Create do not surface it), and its ≥10-item gating hint is
the only sign it exists for a new closet. A move would be an IA decision for O-4, not a copy fix.

**Findings.** Primary: #23, #24, #26, #28, #29, #30, #31, #32, #39, #41, #43. Touches: #25/#33/#37/#38
(01), #35/#42 (02), #34/#36 (data), #40 (04).

**Binding do-not-touch (verbatim):**

- DNT-R3 in full: "image-led gallery; adjustable 2/3/4-column density (all three retained); virtual All my closet; wardrobe membership without garment duplication; grouped category browsing; consolidated Closet tools sheet."
- DNT-R4 in full: "the separation between navigation controls and garment title; the metadata layout itself; property rows; editorial realism as the standard for new illustrations; legacy images retained (no bulk regeneration)."
- #43: "Preserve the sheet pattern; keep destructive actions out of this menu".
- R4 positives: "search retaining the Mason Duffel query after Item Detail is a POSITIVE"; "'12 of 274 · Blazer' filter reporting is clear"; "category grouping is useful structure".
- DNT-R2: "garment imagery style".
- DNT-R6: "the Looks Filter sheet's restrained selection rows … — preserve" (the reference pattern for 5.2).

**Acceptance criteria:**

1. Category filtering is directly reachable. Every category, including off-viewport ones, is reachable.
2. The current category and filtered count are accurate.
3. All three densities work. **An existing stored density (e.g. Karim's 4) survives upgrade.** A fresh install defaults to 3 (D06).
4. Search is usable above the keyboard, with a count. Total and filtered counts are distinguished.
5. Long titles cannot displace navigation (#39).
6. Membership is reachable without long scrolling (#41).
7. Missing optional metadata does not break the screen. Color and Color family are merged only when identical.
8. The contextual menu contains no destructive action, and its styling entry starts no generation.
9. Original source images remain available.
10. Wardrobe-management changes do not alter Trips' selector usage unless approved (§3).

**Later-round impact.** The Fragrances review (Round 11) checks whether the header and density suit that
inventory. Wardrobe Intelligence is not relocated here.

### Package 06 — Home intelligence & presentation

**Scope.**

- 6.1 Recommendation provenance and today-context (#5, #17). Planner-dependent logic is **gated on Round 7 / O-3**.
- 6.2 Wearability honesty when an essential garment is unmatched (#16). Keep the **potential-P0 escalation** and the unverified root cause (O-6).
- 6.3 Carousel variety and curation from existing looks (#15, #2). No paid generation.
- 6.4 "Wear this" vs "Add to planner" (#3). Understand the behaviour before changing copy (O-3).
- 6.5 Visuals:
  - Reduce hero darkening while keeping text readable (#1).
  - The area below the hero: purposeful, using only existing content (#4, #6, #7, #9, #10).
- Outfit Details drill-down, which the plan leaves unassigned:
  - Shorter path to the garment breakdown (#18), **without altering the immersive viewer or Anatomy grid**.
  - "Ask about this look" must not read as disabled (#21; visual only, Outfit Chat behaviour is Round 9).

**Findings.** Primary: #1, #2, #3, #4, #5, #6, #7, #9, #10, #15, #16, #17, #18, #21. Touches: #8/#13/#14/#22
(04), #12 (regression test only), #19/#20 (04).

**Binding do-not-touch (verbatim):**

- DNT-R1 in full: "wordmark size/positioning; Vermilion punctuation as brand signature; full-width editorial hero concept; profile avatar placement; five-tab navigation structure; prominent central Create button; restrained monochromatic interface; date & weather integration."
- R1: "do NOT do another wholesale Home redesign."
- DNT-R2 in full: "immersive viewer composition; two-column Anatomy grid; ownership/match indicators; stylist's note structure; progressive "Read more" disclosure; whole-outfit review concept; Love it / Not for me feedback; garment imagery style."
- DNT-R2: "do not redesign this screen".
- DNT-R4: "legacy images retained (no bulk regeneration)".

**Acceptance criteria (fixture data):**

1. A planned-for-today look shows clear provenance. With no plan, a resurfaced look is not described as scheduled.
2. When an essential garment is unmatched, wearability is not overstated (#16).
3. The carousel favours useful variety (#15).
4. Text stays readable over pale and dark garments without unnecessary darkening (#1).
5. **#12 regression:** open the fifth carousel image and close → the fifth outfit stays selected (exact-element tap, not a generic locator).
6. Home action labels match their actual consequences (#3, after O-3).
7. With no suitable look, a graceful fallback appears and no unsolicited paid AI request is made.
8. The garment breakdown is reachable with materially less scrolling. The immersive viewer and Anatomy grid are unchanged (#18).
9. "Ask about this look" reads as enabled (#21).

### Package 07 — Looks lifecycle and operational clarity

**Scope.** Apply **D04**: the saved-look detail becomes a context-sensitive operational surface, with one
meaningful primary action and a few state-appropriate secondary actions.

- No redundant Save on an already saved look.
- Historical records do not imply arbitrary editability.
- Destructive actions stay safely contextual.
- Any Add to week uses the established planner contract, and is **gated on O-2 / Round 7**.

**Findings.** Primary: #60. Touches: #56 (01), #57/#59/#61 (04), #58 (PRESERVE).

**Binding do-not-touch (verbatim):**

- DNT-R6:
  - #58 Preserve.
  - "the Looks Filter sheet's restrained selection rows … — preserve".
  - "History's 50-look retention notice is good transparency; 'All looks loaded' is a good end state".
  - "The Brown corduroy detail continues the protected strengths (The pieces., match indicators, stylist note, feedback)".
  - "preserve both image types".
- DNT-R2: "ownership/match indicators; stylist's note structure; whole-outfit review concept; Love it / Not for me feedback".

**Acceptance criteria:**

1. Saved, historical and generated looks each show state-appropriate actions that conform to D04.
2. Any primary action states its consequence.
3. Opening a saved look keeps its identity. Dismissing returns to the gallery position (with 01).
4. Photo and illustration content stays accessible.
5. No unavailable capabilities are exposed.
6. No change to retention limits.
7. Missing artwork keeps the #58 fallback.
8. No planner action ships before O-2 is decided.

---

## 5. Exclusions (plan §7, reconciled)

| Item | Canonical basis | Status |
|---|---|---|
| Home carousel identity defect | #12 "Closed — no defect" | Excluded. Regression test only (06) |
| #44 differing creation forms | #44 "Factual observation (consequences captured by #55)" | EXCLUDE as a standalone item. **The log does not say the differences are intentional**; 03 must justify what it keeps (X-4) |
| #45 multiple stylist entries | #45 "do not remove the entry point" | Not removed. Naming and semantics fixed in 03 |
| #58 Sketch unavailable | Preserve | Preserved |
| Legacy artwork bulk correction | R4 register; #40 | Excluded |
| Gallery density | R3 register: "adjustable 2/3/4-column density (all three retained)" | All three kept. The plan's "Four-column … preserve" is narrower (X-10) |
| Original retailer screenshots | #34 / #40 "preserving both images" | Source preserved |
| History retention notice / All looks loaded | R6 record | Preserved. Retention policy unchanged (plan-level) |
| Wardrobe pairing | #43 reviewer order keeps "Pair with another item" | Preserved |
| #60 missing actions | D04 approved | **No longer decision-gated.** Implemented in 07; only planner actions stay gated (O-2) |
| Unverified performance observations | Log R2/R3/R5 caveats (Appium timings are not app metrics) | Measure before fixing |
| Recommendation-engine redesign | Plan §7 | Excluded |
| Wardrobe Intelligence relocation | #31 | Excluded until Round 10 (O-4) |
| #11 accessibility | TBD | Unverified. Round 12 |

---

## 6. Discrepancies — ChatGPT plan vs canonical log

Each item: **canonical log governs.**

| ID | Type | Discrepancy | Resolution |
|---|---|---|---|
| X-1 | Missing findings (no plan home) | The plan assigns no package, even descriptively, to **#18** (Outfit Details scrolling, P1), **#21** ("Ask about this look" muted, P1), **#26** (4-col truncation, P1), **#29** (pagination dots, P2), **#31** (tool title copy, P1; only Wardrobe Intelligence placement is deferred), **#39** (faint header icons, P2) and **#11** (accessibility, TBD). #6, #9 and #10 are covered only implicitly ("area below the hero") | Canonical log governs. All are assigned in the register (#18/#21 → 06; #26/#29/#31/#39 → 05; #11 → UNVERIFIED; #6/#9/#10 → 06). Karim to confirm these assignments |
| X-2 | Unnumbered references | #1–#5, #7, #8, #12, #13, #15–#17, #19, #20, #22, #23, #27, #28, #30, #32, #40, #41 and #43 appear in the plan only as unnumbered "earlier observations" (the X-1 findings are not covered at all). Plan §7 itself requires canonical IDs from the log | Canonical log governs. Exact IDs are in the register and in the package sections above |
| X-3 | Package assignment conflicts (multi-homing) | The plan lists the same finding in several packages: #47 and #48 (02 + 03); #53 (02 + 03); #50 (03 + 04); #34 (04 + 05 + §6); #35–#38 (05 header, though 01/02 implement them); #42 (02 + 05); #25 (01 + 05); #56 (01 + 07); #57, #58, #59, #61 (04 + 07); #24 (03 + 05); #3 (02 + 06) | Canonical log governs. One primary disposition each in the register; the others are cross-references |
| X-4 | Altered finding meaning | **#44:** plan §7 says "preserve intentional differences" and 03 says "document intentional differences". The log grades #44 a "Factual observation (consequences captured by #55)" and calls Ask a Stylist "structurally poorer". The log nowhere calls the differences intentional | Canonical log governs. #44 is EXCLUDE as a standalone defect; 03 must justify each difference it keeps |
| X-5 | Weakened constraint | **#45:** plan 03 says "preserve stylist access from Style a piece **if useful**". The log says "do not remove the entry point" (unconditional) | Canonical log governs. The entry point is kept unconditionally |
| X-6 | Severity nuance dropped | **#16:** the log grade is "P1, potentially P0 (H09)", "Potentially P0 if routine", with the cause unverified. The plan's "No new P0" and 6.2 drop the escalation condition | Canonical log governs. The potential-P0 flag is kept (register, 06, O-6) |
| X-7 | Preserve finding treated as work | **#58** is graded "Preserve" in the log but appears in the findings lists of Packages 04 and 07 as if it needed addressing | Canonical log governs. PRESERVE; do-not-touch only |
| X-8 | Do-not-touch entries omitted | The plan's package registers and global summary omit: DNT-R2 "**whole-outfit review concept**" and "**Love it / Not for me feedback**"; DNT-R4 "**the metadata layout itself**"; #43 "**keep destructive actions out of this menu**"; R4 positive "**'12 of 274 · Blazer' filter reporting is clear**"; R6 "feedback" among the Brown corduroy protected strengths (07). DNT-R1 "**restrained monochromatic interface**" is missing from 06 (it appears only as "monochrome palette" in §7) | Canonical log governs. Restored verbatim in §1 and the package sections |
| X-9 | Do-not-touch entries altered/weakened | DNT-R1 "prominent central Create button" → "central Create entry" (06; "prominent" dropped). DNT-R2 "garment imagery style" → "full-size garment imagery" (05). DNT-R4 "the separation between navigation controls and garment title" → "independent Item Detail title layout". DNT-R4 "property rows" → "restrained property rows". DNT-R5 "concise descriptions" → "descriptive copy structure". DNT-R5 "stylist portraits and descriptions" → "stylist portraits" (03; "descriptions" dropped). #43's reviewer order (which keeps Pair) → "retain pairing **subject to contextual relevance**" (5.6, which could permit removal) | Canonical log governs. Verbatim wording used |
| X-10 | Do-not-touch narrowed | Plan §7 "Four-column gallery density: preserve" vs DNT-R3 "adjustable 2/3/4-column density (all three retained)". (Package 05's register in the plan is correct.) | Canonical log governs. All three densities retained |
| X-11 | Do-not-touch entries with no canonical source | Plan global register adds Switzer typography, Vermilion **#C83B32** (the log says only "Vermilion punctuation as brand signature"), Hugeicons, local-first direction, provider arrangements, deprecation of the legacy Render backend, "Fifty-look retention policy: no change", "existing pairing capability" | Kept as **non-canonical governance constraints**, clearly labelled. They do not override or extend the canonical registers |
| X-12 | Partial coverage of a finding's direction | #30: the plan omits the neutral placeholder (vs "Business wardrobe") and consistent secondary metadata. #40: omits the P2 spacing / full-screen-icon parts. #42: omits the "Not in any wardrobe" wording fix. #41: omits the "Essentials" → "The details." suggestion (open, O-8) | Canonical log governs. The full direction is in package scope |
| X-13 | Plan-internal inconsistency | Package 05 is "Medium" in the §3 table but "Medium–High" in its text | Not a log conflict. The table value is shown, with the note |
| X-14 | Decision without a canonical finding | D06 (density default) cites no finding number. Its canonical source is the Round 4 record ("3-column is the reviewer's preferred default"). Also, the base code already defaults to 3 | Recorded in PRODUCT_DECISIONS. No finding invented |
| X-15 | Decision gating now stale | Plan §3 table "02 depends on product decisions", §7 "#60 … decision-gated" and §10 task 9 "record outstanding decisions … #47, #49, #52, #60" are now resolved by D01–D05. Plan §5 D01, however, keeps an **open sub-decision** (the confirmation policy) | D01–D06 recorded as approved. O-1 kept open |
| X-16 | Package 00 scope item not executable here | Plan §3/§10 ask Package 00 to "capture baseline screenshots of Home, Closet, Item Detail, all three creation workflows, Looks, History" and to "preserve Rounds 1–6 device screenshots". This VM has no device, and the session evidence lives gitignored on the Mac mini | **Blocked here**; see BASELINE_REPORT. Needs a Mac-mini/device step |

Checked with no discrepancy found:

- **Findings referenced that do not exist:** none. Every finding number the plan cites (#14, #24, #25, #33–#61) exists in the log.
- **Wrong severities:** none. The §2 grades (#33–#37, #44, #45) match the log; the log's table was updated from them.
- #37 "provisional" status: consistent with §2. The plan's Package 01 text does not repeat the reproduction precondition, which is added here.

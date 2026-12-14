# Finding Disposition Register — Project Swiss: Product Refinement

Package 00 deliverable. Written Dec 14, 2026 on branch `project-swiss/product-refinement`.

**Source of truth:** the canonical findings log (`~/workspace/vesture/EXPLORATORY_REVIEW_PLAN.md`, called
REVIEW_LOG.md on the Mac mini, same content). This register covers **every finding #1–#61** with no gaps,
no renumbering, no merging and no invented findings. Severities are copied **verbatim from the canonical
log**. Where the ChatGPT consolidated plan (`REFINEMENT_PLAN_CHATGPT.md`) disagrees with the log, the log
governs (see `REFINEMENT_PLAN.md` § Discrepancies).

## How dispositions work

Each finding has exactly **one primary disposition**:

| Code | Meaning |
|---|---|
| **IMPL-0n** | Implement in Package 0n (named in `REFINEMENT_PLAN.md`) |
| **PRESERVE** | Positive finding. Protect it; no change |
| **DECISION-Dn** | Resolved through Karim's decision Dn (`PRODUCT_DECISIONS.md`). Any code work is carried by another finding, cross-referenced |
| **DATA-DCR-nn** | Correct through a separately approved data operation (`DATA_CORRECTION_REGISTER.md`) |
| **EXCLUDE** | Excluded, with a justification |
| **UNVERIFIED** | Kept as an unverified observation that needs more evidence before anyone acts on it |

The cross-reference column is extra information. It does not override the primary disposition.

"Plan home" says where the ChatGPT plan put the finding: **explicit** means the number is cited,
**descriptive** means it is covered only as an unnumbered "earlier observation", and **none** means the
plan does not assign it anywhere. Every "descriptive" and "none" mapping below was assigned by Package 00
and needs Karim's confirmation when he approves the scope.

## Register

| # | Surface (log) | Finding (abridged from log) | Severity (canonical log) | Primary disposition | Cross-references / conditions | Plan home |
|---|---|---|---|---|---|---|
| 1 | R1 Home hero | Image darkening mutes the illustration (fabric detail, colour accuracy) | P1 | IMPL-06 (6.5) | Keep overlay text readable. Do not touch the full-width editorial hero concept | descriptive |
| 2 | R1 Home hero | Historical headless-figure illustration feels less personal than newer personalized illustrations | P1 | IMPL-06 (6.3 curation) | Curation may prefer newer personalized artwork. **No bulk regeneration** (log #40 / R4 register). Any per-item regeneration is paid and goes through DCR-05 | descriptive |
| 3 | R1 Home actions | "Wear this" vs "Add to planner" distinction not obvious | P1 | IMPL-06 (6.4) | Behaviour semantics gated on Round 7 (open decision O-3). The plan also lists it in Package 02 ("earlier ambiguous Home actions"). 06 is primary | descriptive (02 + 06) |
| 4 | R1 Home scroll | Very limited content/value beneath the hero | P1 | IMPL-06 (6.5) | Use only existing useful content. No invented modules | descriptive |
| 5 | R1 Home hero | No explanation of why this look suits today; provenance (recommended / favourite / history) not communicated | P1 | IMPL-06 (6.1) | Planner-dependent parts gated on Round 7. Cross-ref #17 | descriptive |
| 6 | R1 Home bottom | "Fashion trend report" affordance unclear (button, link or heading?) | P1 | IMPL-06 (6.5) | Plan covers it only implicitly ("area below the hero") | none (implicit) |
| 7 | R1 Home bottom | Lower-page composition (isolated trend label, whitespace, thin vertical line, "Est. 2026") feels unfinished | P1 | IMPL-06 (6.5) | Cross-ref #9, #10 | descriptive |
| 8 | R1 Home hero | Outfit title "Stone bomber" names a garment, not the styling concept | P2 | IMPL-04 (4.1) | Presentation fallback first. Any persisted rename goes through DCR-03 | descriptive |
| 9 | R1 Home bottom | Vertical decorative line feels ornamental | P2 | IMPL-06 (6.5) | Cross-ref #7 | none (implicit) |
| 10 | R1 Home bottom | "Est. 2026" feels slightly contrived | P2 | IMPL-06 (6.5) | Cross-ref #7 | none (implicit) |
| 11 | R1 cross-cutting | Accessibility: nav tabs described as "1 of 50"…"5 of 50"; investigate in the cross-cutting accessibility round | TBD | UNVERIFIED | Needs evidence from the Round 12 accessibility round. No package acts on it before then | none |
| 12 | R2b/R3 Home carousel→viewer | **CLOSED — NOT a defect.** The suspected off-by-one was a locator artifact (Round 3 Step 0) | Closed — no defect | EXCLUDE | Closed by the canonical log. Only a regression test in Package 06 acceptance ("open fifth carousel image and close → fifth outfit remains selected"). Methodology lesson kept: never grade a navigation defect from locator evidence alone | descriptive (§7) |
| 13 | R2 Home carousel | Carousel data quality: 5 dots, 3 distinct outfits; slides 2–4 share one literal data-string title | P1 (reviewer H07) | IMPL-04 (4.1) | Avoid identical names for visually distinct outfits. Persisted renames go through DCR-03. Cross-ref 06 (6.3) | descriptive |
| 14 | R2 Home carousel | Truncated, inventory-style outfit titles read as a product field, not a curated look name | P1 (H06) | IMPL-04 (4.1) | Family: #8, #22, #26, #50, #59. Persisted renames go through DCR-03 | explicit (04, §6) |
| 15 | R2 Home carousel | Insufficient carousel variety: 4 of 5 outfits follow one formula | P1 (H08) | IMPL-06 (6.3) | No automatic paid generation. Recommendation-engine redesign excluded | descriptive |
| 16 | R2 Outfit Details | Recommended outfit cannot be assembled from the closet (7 pieces, 4 matches, bomber unmatched) while Home offers "Wear this". Possibly a matching false negative, unverified which | **P1, potentially P0 (H09)** | IMPL-06 (6.2) | **Keep the potential-P0 escalation:** if this turns out to be routine, re-grade before Package 06. Root cause unverified (open evidence item O-6). Cross-ref #19 | descriptive |
| 17 | R2 Home hero | Seasonal relevance/trust: spring stylist note shown against December weather with no explanation | P1 (H10) | IMPL-06 (6.1) | Cross-ref #5, #20 | descriptive |
| 18 | R2 Outfit Details | Excessive scrolling to reach the garment breakdown; full illustration repeated right after the immersive viewer | P1 (O01) | IMPL-06 | **Not assigned by the plan.** Package 00 places it in 06 because Outfit Details is Home's drill-down and 6.2 already works on it. Must respect R2 do-not-touch (immersive viewer composition; two-column Anatomy grid) | none |
| 19 | R2 Outfit Details | Unmatched-garment placeholder (belt) is an oversized generic icon | P1 (O02) | IMPL-04 | Also the R6 pocket-square placeholder (log R6 record folds it into #16/#19) | descriptive |
| 20 | R2 Outfit Details | Stylist's note reads as AI-generated commentary, not specific human advice | P1 (O03) | IMPL-04 (4.4) | Preserve the stylist's note structure and "Read more" (R2 register). Round 9 examines commentary standards | descriptive |
| 21 | R2 Outfit Details | "Ask about this look" affordance visually muted enough to look disabled | P1 (O04) | IMPL-06 | **Not assigned by the plan.** Visual affordance only. Outfit Chat behaviour is Round 9 and stays out of scope | none |
| 22 | R2b Immersive viewer | Viewer footer truncates the long inventory-style outfit name (extends #14) | P1 | IMPL-04 (4.1) | Immersive viewer composition is do-not-touch: fix the title data or presentation, not the layout | descriptive (#14 family) |
| 23 | R3 Closet header | Four circular header buttons compete for attention | P1 | IMPL-05 (5.1) | Cross-ref 01 (1.1 compact header) | descriptive |
| 24 | R3 Closet filtering | Category filtering needs too much navigation; capsule filter UI is a previous-generation dialect. Direction: simple selection rows with counts | P1 | IMPL-05 (5.2) | Extended by #54 (Package 03) | explicit (05; 03 "extending #24") |
| 25 | R3 Closet scrolling | All browsing controls disappear on deep scroll | P1 | IMPL-01 (1.1) | Cross-screen pattern with #38 and #56. Fix once, across screens | explicit (01; also 05) |
| 26 | R3 Closet gallery | Garment names often truncated at 4-column density (#14 family, garment level) | P1 | IMPL-05 (5.1) | **Not explicitly assigned by the plan.** 4-column density must remain available (R3 register) | none |
| 27 | R3 Closet gallery | Historical illustrations and newer realistic images create visual inconsistency | P1 | IMPL-04 (4.2) | Provenance/presentation only. **No bulk regeneration**; legacy images retained; per-item updates go through DCR-05 | descriptive |
| 28 | R3 Closet headings | Singular category headings ("Bag", "Coat") read as unpolished | P2 | IMPL-05 (5.2) | Preserve underlying category values | descriptive |
| 29 | R3 Closet gallery | Image pagination dots add visual noise across the gallery | P2 | IMPL-05 (5.1) | **Not assigned by the plan** | none |
| 30 | R3 Wardrobes mgmt | Management sheet feels like database folders (creation form dominates, rename/delete always exposed, "Business wardrobe" placeholder, inline count, create/manage overlap) | P1 | IMPL-05 (5.4) | The plan omits the neutral-placeholder and secondary-metadata parts. The full log direction applies | descriptive |
| 31 | R3 Closet tools | Tool title copy overlong ("Evaluate a piece", "Create a set", "Add to wardrobe"); Wardrobe Intelligence possibly too hidden | P1 | IMPL-05 | **Not assigned by the plan.** Title copy goes to 05. Wardrobe Intelligence placement is NOT decided: deferred to Round 10 (open decision O-4). Proposed titles need Karim's confirmation (O-8) | none |
| 32 | R3 Search | Search keeps too much header space with the keyboard open; two black buttons compete; no result count; duplicated placeholder/instruction | P1 | IMPL-05 (5.3) | Keep the list presentation for targeted search | descriptive |
| 33 | R4 Closet/View options | Dismissing View options resets gallery scroll to the top | P1 | IMPL-01 (1.2) | — | explicit |
| 34 | R4 Item Detail images | Item's second image is a full retailer-webpage screenshot | P2 (this instance; escalate only if widespread) | DATA-DCR-02 | Labelling the original reference is Package 04 (#40). The source must be preserved | explicit (04, 05, §6) |
| 35 | R4 Item Detail/Wardrobes | Membership changes are a single unconfirmed tap; standing automation hazard | P1, covered by #42 (not a separate defect) | DECISION-D05 | Implemented under #42 in Package 02. Still a guardrail: no automation may tap membership rows on live data | explicit (02, 05) |
| 36 | R4 Item data | Brand misspelled in live data: "Speir & Mackay" | P2 (broader normalization P1 if it affects search/matching) | DATA-DCR-01 | Brand normalization in display and search is code: Package 05 (5.3/5.5, via #41) | explicit (05, §6) |
| 37 | R4 Category filter | Filter modal auto-scrolls the selected category to the top (hides "All Items"); scroll near the drag handle dismisses the sheet | P1, provisional (native-touch reproduction owed) | IMPL-01 (1.3) | **Precondition:** native-touch reproduction before any fix, to rule out Appium gesture targeting. The sheet primitive is shared with unreviewed surfaces (see REFINEMENT_PLAN § Shared components) | explicit (01, 05) |
| 38 | R4 Item Detail nav | Navigation controls disappear when scrolling into metadata | P1 | IMPL-01 (1.1) | Cross-screen with #25/#56 | explicit (01, 05) |
| 39 | R4 Item Detail header | Close/edit icons faint; long title near available width | P2 | IMPL-05 (5.5) | **Not explicitly assigned by the plan.** Must preserve "the separation between navigation controls and garment title" (R4 register) | none |
| 40 | R4 Item Detail images | Image carousel doesn't say Illustration vs Original reference; duffel square image white space; full-screen icon floats | P1 (provenance) / P2 (spacing, icon) | IMPL-04 (4.2) | The plan omits the P2 spacing/icon parts; they stay in 04 scope. Reviewer instruction: do NOT bulk-regenerate legacy images | descriptive |
| 41 | R4 Metadata | Metadata reads database-driven: Pattern as "Texture"; brand inconsistency; membership buried; Color/Color family duplicated; empty Material "—"; "Size: One Size" on duffel; suggestion "Essentials" → "The details." | P1/P2 as noted | IMPL-05 (5.5) | Preserve "the metadata layout itself; property rows" (R4 register). The "The details." rename is a suggestion, not decided (O-8) | descriptive |
| 42 | R4 Membership | "Not in any wardrobe" wording confuses closet vs wardrobes; rows give no hint that a tap mutates. Preferred: explicit indicators, temporary selection, single Done | P1 | IMPL-02 (2.1) | Implements D05. The plan omits the wording fix; it is in scope | explicit (02, 05) |
| 43 | R4 Long-press menu | Wrong action hierarchy. Reviewer order: Build around this / Wardrobes / Edit details / Pair with another item. Preserve sheet; keep destructive actions out | P1 | IMPL-05 (5.6) | The reviewer order keeps Pair with another item. "Keep destructive actions out of this menu" is binding. Styling shortcut opens configuration, never generation | descriptive |
| 44 | R5 Create taxonomy | "Ask a Stylist" is a structurally poorer parallel flow (no formality, look count or Preferences) beside the richer "Style a piece" | Factual observation (consequences captured by #55) | EXCLUDE | Not a defect by itself. Its consequences are implemented through #55 (Package 03). **The log does not say the current differences are intentional**: Package 03 must justify every difference it keeps | explicit (03, §7) |
| 45 | R5 Style a piece | Second stylist entry hidden in "Help me choose": three inconsistently surfaced paths | Factual; P2 discoverability (resolve via #46/#55; do not remove the entry point) | IMPL-03 | **Do not remove the entry point** (log), not "if useful" (plan). Fix naming and semantics only | explicit (03, §7) |
| 46 | R5 Create naming | Naming drift: "Ask a stylist" / "Ask a Stylist" / "Talk It Through" / "Generate Looks"; parent title; weak sheet dismissal | P2 | IMPL-03 | — | explicit |
| 47 | R5 Build from closet | Generation active from a mostly default state with no review/usage/confirmation boundary or cost communication | P1 | IMPL-02 (2.3) | Implements D01. The confirmation-qualification policy is still open (O-1). Package 03 applies the boundary to all modes | explicit (02, 03) |
| 48 | R5 Wardrobe selector | Wardrobe-management actions mixed into the generation scope selector | P1 | IMPL-02 (2.2) | **The shared selector is also used by Trips (`TripModeScreen`)**, an unreviewed surface. See REFINEMENT_PLAN § Shared components | explicit (02, 03) |
| 49 | R5 Build from closet | Default of 5 looks is aggressive; suggest 3 | P2 | DECISION-D02 | Implemented in Package 03 with #51 | explicit (03) |
| 50 | R5 Style a piece | Anchor garment title truncates ("Grey medium herring…") in its own flow | P1 | IMPL-03 | Cross-ref 04 (naming standard) | explicit (03, 04) |
| 51 | R5 Creation model | Look-count models differ without explanation (1/3/5 default 5 vs 1/2/3 default 1) | P1 | IMPL-03 | Implements D02 | explicit |
| 52 | R5 Creation model | Closet-only default differs per flow, unexplained; title makes core behaviour read as a restriction | P1 | IMPL-03 | Implements D03. The exact Ask a stylist default is open (O-12) | explicit |
| 53 | R5 Ask a stylist | Ambiguous starting-piece state; disabled Generate never explains what's missing; "he" pronoun though Alessandra is an option; no structured occasion/formality/count guidance | P1 ×3 + P2 | IMPL-03 | Cross-ref 02 (2.3 prerequisite explanations). The plan lists it in both 02 and 03 | explicit (02, 03) |
| 54 | R5 Closet picker | Category strip clipped; long labels inconsistent; pill vs checkmark selection styles (extends #24) | P2 | IMPL-03 | **`closet-picker-modal` is also used by Trips (`TravelPlannerNewTripScreen`, `TripAnchorsScreen`)**, which are unreviewed | explicit |
| 55 | R5 Meta-finding | No shared creation model across the three flows | P1 (reviewer's framing) | IMPL-03 | Carries the consequences of #44 | explicit |
| 56 | R6 Looks | Header, segmented control and Filter pill disappear on scroll (#25 pattern on a second screen) | P1 | IMPL-01 (1.1) | Cross-screen, one fix. The plan also lists it in 07 | explicit (01, 07) |
| 57 | R6 Looks | Photo tiles and illustrated sketches mixed with no distinguishing badge (extends #27) | P1 | IMPL-04 (4.2) | Preserve both image types. Use lightweight provenance metadata, not a large badge | explicit (04, 07) |
| 58 | R6 History | POSITIVE: "Sketch unavailable" fallback is legible and well designed | Preserve | PRESERVE | Do-not-touch for 04 and 07. The plan wrongly lists it as a package finding to address | explicit (04, 07) |
| 59 | R6 History | Near-duplicate tier-variant titles cluster and defeat scanning (extends #14) | P1 | IMPL-04 (4.3) | Group only on trustworthy session data, never on similar titles. Persisted renames go through DCR-03 | explicit (04, 07, §6) |
| 60 | R6 Look detail | Saved-look entry path exposes no actions at all; possible capability gap or entry-type-specific | P2 | IMPL-07 | Implements D04. Planner-related actions gated on Round 7 (O-2) | explicit |
| 61 | R6 Looks | Card titled only "No text description provided." reads as a placeholder/bug | P2 | IMPL-04 (4.1 fallback) | Any stored-value correction goes through DCR-04 and needs separate approval. The dry run must first establish whether the string is stored or rendered | explicit (04, 07, §6) |

## Coverage check

- Rows: **61** (#1–#61). No gaps or duplicates. No numbers outside 1–61 are used.
- The canonical log's table lists #22–#32 before #13–#21. That is an ordering quirk of the log, not a gap; every number appears exactly once.

| Primary disposition | Count | Findings |
|---|---|---|
| IMPL-01 | 5 | #25, #33, #37, #38, #56 |
| IMPL-02 | 3 | #42, #47, #48 |
| IMPL-03 | 8 | #45, #46, #50, #51, #52, #53, #54, #55 (see note on #44) |
| IMPL-04 | 11 | #8, #13, #14, #19, #20, #22, #27, #40, #57, #59, #61 |
| IMPL-05 | 11 | #23, #24, #26, #28, #29, #30, #31, #32, #39, #41, #43 |
| IMPL-06 | 14 | #1, #2, #3, #4, #5, #6, #7, #9, #10, #15, #16, #17, #18, #21 |
| IMPL-07 | 1 | #60 |
| PRESERVE | 1 | #58 |
| DECISION | 2 | #35 (D05), #49 (D02) |
| DATA | 2 | #34 (DCR-02), #36 (DCR-01) |
| EXCLUDE | 2 | #12 (closed, no defect), #44 (factual; consequences via #55) |
| UNVERIFIED | 1 | #11 |

Note on #44: its primary disposition is EXCLUDE. Package 03 still deals with its consequences, through #55.

**Total: 5 + 3 + 8 + 11 + 11 + 14 + 1 + 1 + 2 + 2 + 2 + 1 = 61.** ✔

## Log-internal notes (no action; recorded for traceability)

- The Round 2 record contains an Atlas note calling N01 "confirmed off-by-one defect #12". The later #12
  row and the Round 2b outcome paragraph supersede it: #12 is **Closed — no defect**. The register uses the
  superseding text.
- The R6 pocket-square placeholder is not a separate finding. The log folds it into #16/#19.
- Agent observations that the log records as positives but did not number (long garment titles wrap
  cleanly; Item Detail image viewer keeps the active image; search keeps its query after Item Detail;
  "12 of 274 · Blazer" filter reporting; Looks Filter restrained rows; History retention notice; "All looks
  loaded") are **not findings** and have not been given numbers. They are carried as do-not-touch
  entries in `REFINEMENT_PLAN.md`.

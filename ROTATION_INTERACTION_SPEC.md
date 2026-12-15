# Project Rotation — Workstream B: Interaction Design

Status: **proposal only**. Nothing here has been implemented, no existing screen's
behavior has changed, no DB write happens anywhere in this document. Every
component named below is a real, already-existing file — new work extends it
with an optional prop/row, never a parallel system. Grounded directly in
`DESIGN.md` (re-read in full for this pass) and Workstream A's
`ROTATION_DATA_MODEL.md` / Workstream C's `ROTATION_AVAILABILITY_CONTRACT.md`
(both read before designing anything here).

## 0. The one design decision everything else follows

**Confirming an unchanged outfit must cost one tap, on the screen the user is
already looking at (Week). Every other flow in this document is the exception
path and may cost more.** This is deliberate asymmetry, not an oversight:
the common case (wore exactly what was planned) happens most days; the
exception cases (substituted, added, corrected, scheduled care) happen
rarely and can afford a sheet, a checklist, a confirm button.

---

## 1 + 2. Week's "Did you wear this?" action + the confirmation checklist

### The 1-tap path (unchanged outfit)

Week's row contract (`DESIGN.md` → "Week — a disciplined editorial calendar")
stays exactly three fixed horizontal regions — date / flexible content /
imagery-action — never a stack across regions. The date column already
stacks two elements vertically *inside its own fixed-width slot* (numeral
over weekday); this reuses that exact precedent inside the **trailing**
region instead of adding a fourth region.

For a planned day whose date is **on or before today and has no `wear_event`
yet** ("awaiting confirmation" — see open decision §5.1 for the exact cutoff
rule), the trailing region's existing composition (56pt thumbnail +
ellipsis) gains one more small control, stacked beneath the thumbnail,
beside the ellipsis:

```tsx
// Illustrative only — trailing region of WeekDayCard/ClosetWeekDayCard,
// awaiting-confirmation state. Not implemented; no DB write.
<View style={{ alignItems: 'center', flexShrink: 0, width: WEEK_THUMBNAIL_WIDTH }}>
  <GeneratedSketchPanel mode="compact" ... />  {/* unchanged — tap still opens Immersive Viewer */}
  <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel="Confirm you wore this outfit as planned"
      onPress={onConfirmUnchanged}>
      <AppIcon name="check-circle" size={20} color={theme.colors.text} />
    </PressableScale>
    <PressableScale accessibilityRole="button" accessibilityLabel="More actions" onPress={onOpenMenu}>
      <AppIcon name="more-horizontal" size={20} color={theme.colors.text} />
    </PressableScale>
  </View>
</View>
```

A day with no confirmation pending (future, or already confirmed) shows
exactly what it shows today — this control only exists for the
awaiting-confirmation state, so no row gains visual weight it doesn't need.

**Tapping the check-circle is the entire interaction**: it writes one
`wear_events` row (`source_type: 'planned'`, `was_modified: false`,
`wear_event_items` copied 1:1 from the plan's resolved pieces,
`was_planned: true` on every one) via the upsert-by-`(plan, date)` rule
Workstream A already specified. **Total taps: 1.** The content column's
tier/weather line then reflects the confirmed state in plain text
("Worn" in `secondaryBody`, `tone="muted"` — monochrome, never Swiss
Vermilion; see §accent-color decision below) and the check-circle becomes a
static filled glyph (no longer tappable to re-confirm — tapping a confirmed
day's row area now opens Wear Event Detail, §4).

Copy: no heading, no toast with a sentence — the row's own state change
*is* the confirmation (Editorial Copywriting's "say less"). No `Alert`, no
sheet, no navigation.

### The exception path (wore something different)

Reached from `WeekDayActionsSheet` (`components/cards/week-day-actions-sheet.tsx`),
which gains one new row for an awaiting-confirmation day — **"I wore this
differently…"** — alongside the existing View outfit / Change outfit / Move
to another day / Save to Looks / Remove from week rows, same hairline-divided
list, same component, no new sheet type.

That row opens the **Actual Outfit Confirmation Checklist** — a full-screen
`Modal` (own nested `SafeAreaProvider`, per the Presentation Patterns
checklist) rather than a sheet, because it has a scroll and a pinned
footer action:

- **Header**: minimal back-only `ScreenHeader`, no title (the body states
  its own context — Canonical Outfit Details precedent).
- **Body, top to bottom**:
  1. The day's planned outfit, rendered through the existing
     `LookResultCardView`/`PiecesGrid` — **never a second card system** — but
     `PiecesGrid` gains one new, optional prop:
     ```ts
     wearConfirmation?: {
       wornPieceIds: Set<string>;   // every piece defaults IN (pre-checked)
       onToggleWorn: (pieceId: string) => void;
     };
     ```
     This is a **wear-confirmation toggle**, a different dimension from the
     ownership/provenance captioning CLAUDE.md already locks down — it does
     not touch, replace, or duplicate the "In your closet" / "Closet match" /
     "No closet match" caption, which still renders unchanged beside it. Each
     `GarmentTile` gains one small trailing toggle (filled check = "worn",
     outline = "not worn"); tapping cycles it. Every piece starts **checked**
     (pre-filled as "wore it"), since even in this flow the common case is
     "wore almost everything, one thing changed" — the user only has to act
     on the piece(s) that actually differ, not re-confirm everything.
  2. A piece toggled to "not worn" grows one inline text action directly
     beneath its tile: **"Swap for what you wore"** → opens
     `ClosetPickerModal` (reused exactly as-is; `scopedWardrobeName` set
     when the original plan carried a wardrobe constraint, so the
     substitute search stays inside the same wardrobe the plan was scoped
     to) → selecting an item records it as the replacement. The picker's
     candidate pool is filtered to items whose derived availability (per
     `ROTATION_AVAILABILITY_CONTRACT.md`, point 1's scoping model) was
     actually `'available'` **on the day being confirmed** — a piece at the
     cleaner that day physically could not have been worn, so it's excluded
     from the substitute list, not just from future generation.
  3. An **"Add another piece"** tile at the end of the grid (same
     discreet-"add" tile visual language `StartingPieceTile` already uses)
     for something worn that wasn't planned at all (no displaced piece) —
     opens the same `ClosetPickerModal`.
- **Footer** (`AppScreen`'s `footer` prop, pinned, safe-area-aware):
  one `PrimaryButton` — **"Confirm"**. Always enabled; submitting with
  everything still checked is a valid (if redundant) unchanged-confirmation,
  so nothing blocks it.

**Tap-count reasoning**: a genuine one-piece substitution costs — open sheet
row (1) → toggle the one changed piece (1) → open picker (1) → pick
replacement (1) → Confirm (1) = **5 taps**, proportionate to this being the
deliberate exception path, against **1 tap** for the common unchanged case.

---

## 3. Garment substitution using the canonical closet picker

Fully specified inside §1+2 above — there is no separate substitution
screen. The one additional contract worth stating on its own: **every
substitution call site in Project Rotation reuses the exact same
`ClosetPickerModal`** (this checklist, and the "didn't wear a replacement"
null case) — never a second picker, matching the existing
Starting-Pieces/Ask-a-Stylist precedent of reusing one picker rather than
forking it per flow.

---

## 4. Recorded wear event detail and correction

Reached by tapping a **confirmed** day's row content area in Week (the
check-circle is now a static filled glyph, no longer the tap target — the
row itself becomes the entry point once there's something to show), or from
a garment's own "Wear history" row (§11).

- **Header**: back-only `ScreenHeader`.
- **Body**: the actually-logged outfit, rendered through `LookResultCardView`
  / `PiecesGrid` exactly as recorded — a piece with `was_planned: false`
  (added or substituted at confirmation time) gets a small sentence-case
  `brandAccent`-colored eyebrow caption, **"Added"**, directly reusing the
  same visual treatment and the same restricted-accent rule as the existing
  "Starting piece" eyebrow (a garment *role*, not a second ownership
  dimension) — never a colored badge or background fill. One metadata line:
  "Worn on [date]."
- **Actions** (quiet, text-weight — per Component Anatomy, secondary actions
  are never another filled pill):
  - **"Edit"** — re-opens the §1+2 checklist UI, pre-populated from the
    recorded state (not the original plan), for a correction.
  - **"Undo — didn't wear this"** — native `Alert.alert` (destructive style,
    per Presentation Patterns' confirmation row), soft-deletes the
    `wear_events` row (`deleted_at`) and reverses its
    `wears_since_clean`/`last_worn_at` effects per Workstream A §4.

No new screen system — this is the fourth reuse of `LookResultCardView` in
this spec (planned view, checklist, this detail view, and implicitly the
Immersive Viewer behind it), consistent with "one cohesive Outfit Details
experience."

---

## 5. Closet's "Care" entry point

`components/closet/ClosetToolsMenu.tsx` currently groups its six actions
under two headings, **Styling** and **Analysis**, plus **Wardrobe tools**.
Care fits none of the three conceptually (it's not a generation action, not
an AI analysis, and unlike Fit Check/Pair/Add-to-wardrobe it isn't a single
one-shot tool) — **proposed as a new, fourth heading, "Care,"** with one
row: **"Care dashboard."** Flagged explicitly (§open decisions) since
CLAUDE.md's own menu redesign was a deliberate pare-down to two action
headings, and this adds a third/fourth.

The row's subtitle, only when non-empty, is plain `secondaryBody` fine
print — **"2 items need attention"** — never a numeric pill or colored dot
(Signature Accent Color's "never add one reflexively" rule, and the
"gamified dashboards… badge collections" rejection in Direction).

A second, faster entry point: Closet Item Detail's own new "Wear & care"
section (§11) carries a **"View care status"** text link straight into this
garment's place in the dashboard, so Care is reachable from where a garment
actually lives, not only from the Tools menu.

---

## 6. Care dashboard

Pushed route, `ScreenHeader` with `title="Care"` (sentence case, the
`pageTitle` "secondary screen header" role — same tier as Settings).

Decision-relevant content first (Information Density rule):

1. **Needs attention** (rendered only when non-empty) — plain hairline-
   divided rows, no cards: a 44pt `contentFit="contain"` garment thumbnail,
   title, and a one-line plain-text status caption computed from
   Workstream A's `closet_items` columns — "3 wears since last clean — due
   for a wash," "At the cleaner — back Fri 18 Dec," "Return overdue —
   expected Fri 11 Dec." Tapping a row opens that garment's Wear & care
   section (§11), never a separate care-detail screen.
2. **Active care** — in-progress `care_tasks`/`professional_care_batches`.
   A professional-care row opens §9 (Active batch); a home-task row opens
   §7 (Multi-step progression) at its current step.
3. **All garments** (low-priority) — a single text link, "See every
   garment's care status," not a second inventory grid. Care dashboard is a
   triage view, not a Closet duplicate.

Footer (`AppScreen`'s `footer`, pinned): **"Schedule a pickup"**
`PrimaryButton` — shown only when at least one queued task has no active
batch yet; omitted entirely otherwise (no disabled ghost button with
nothing to do — Empty/error states discipline).

Loading: `SkeletonBlock` rows (a data load, not generation — Loading
Hierarchy table). Empty: `EmptyState`, no card, no action — **"Nothing needs
care right now."**

**Accent-color decision (proposed, not Karim's to adjudicate further unless
he wants to revisit it)**: none of these statuses are errors or destructive
actions, so none use `danger`, and none use Swiss Vermilion (reserved for
the signature uses already listed; "an occasional editorial accent" is
evaluated per-instance and a recurring attention-state badge is exactly the
"reflexive" use the rule warns against). Every status line stays plain
`secondaryBody`/`metadata` text, distinguishable by its *wording*, not its
color — consistent with "color is never the sole channel" elsewhere in this
system.

---

## 7. Multi-step garment care progression

A `BottomSheetModal` (short decision, not a multi-field form), reached from
the dashboard's active-care row or a garment's Wear & care section. Per
Workstream A's two-independent-rows model, a garment with a sequential care
plan (home-laundry *then* professional-press) renders as a plain numbered
state list:

> 1. Home laundry — done
> 2. Professional press — queued

No progress ring, no percentage, no gamified step indicator (Direction's
"reject on sight" list). The current step gets exactly one action button,
label mirrors the state transition ("Mark as started" → "Mark as done"),
`PrimaryButton size="compact"` since it sits in a sheet. Marking a step done
is idempotent per Workstream A §4 — double-tapping is a no-op, not a double
counter-reset.

---

## 8. Professional-care pickup checklist

Pushed route (closer to "selection from a list with a scroll + footer
action" than a short decision). Reached from the dashboard's "Schedule a
pickup" button, or directly from Care preferences (§12) showing the next
scheduled pickup day.

Content: every item currently `queued` for professional care, one row each
— garment thumbnail, title, requested task type ("Dry clean" / "Press") —
with the **same checklist-toggle visual language as §1+2's confirmation
checklist** (filled/outline toggle), not a new control. Footer: **"Confirm
pickup — N items"** `PrimaryButton`, label computed from the live selected
count. Confirming creates the `professional_care_batches` row and re-points
the selected `care_tasks` at it, per Workstream A's model — nothing else on
screen changes shape.

---

## 9. Active dry-cleaning batch and expected return

Mostly a read screen. Status line at top: **"Picked up Mon 7 Dec · back by
Fri 11 Dec"** (plain text, computed from the batch's stored
`expected_return_date` — never re-derived from "today" so the line can't
silently drift). Below it, the same checklist-row list as §8, now showing
each garment's own task state within the batch (queued / in-progress /
done — a batch doesn't move everything in lockstep). One action:
**"Mark as returned"** `PrimaryButton`, always available (never locked
until the expected date — see §10, early returns are a real, supported
case, not an edge case to block).

---

## 10. Early, partial, and delayed return handling

Not a separate screen — the state machine behind §9's "Mark as returned":

- Tapping it opens a short in-sheet choice: **"All N items back"** (one
  tap, flips every task in the batch to `done`, batch → `returned`) or
  **"Some items back"** (opens the same per-item checklist pattern a third
  time — consistent reuse — to mark which ones; the rest stay
  `queued`/`in-progress`, batch → `partially-returned`).
- **Delayed is never a user action.** It's what Workstream A's offline/
  cold-launch reconciliation routine produces silently when
  `expected_return_date` has passed with nothing marked — it surfaces
  exclusively through the dashboard's "Needs attention" group (§6,
  "Return overdue — expected Fri 11 Dec"). No push notification, no new
  alerting infrastructure — out of scope, and not implied by anything here.

---

## 11. Garment-level "Wear & care" section

A fourth disclosure group on Closet Item Detail (`ClosetItemSheetView`),
appended **after** the existing `WardrobePropertyList` groups (Essentials /
Styling details / Personal details) — same `SectionLabel`/`PropertyRow`
system, not a new one:

- **Last worn** — date, or "Not yet logged" (never a bare dash).
- **Wears since clean** — a plain number; the row doesn't render at all for
  a category Workstream A's `garment-care-defaults.ts` marks as not
  care-tracked (e.g. a watch) — "don't state the obvious," applied to
  "state nothing when there's genuinely nothing to state."
- **Care method** — tappable, opens `SelectionSheet` pre-selected to the
  effective method (the garment's own `care_method_override` if set, else
  the category default) — never blank, since there's always a real
  effective value to show.
- **Availability** — only rendered when not `'available'` (plain text,
  e.g. "At the cleaner — back Fri 18 Dec"); omitted entirely for an
  available garment, same "don't state the obvious" discipline §6 already
  applies to the dashboard.
- **Wear history** — collapsed by default, a "Read more" toggle (same
  mechanism as `StylistsNote`) expands a flat list of past wear dates;
  tapping one opens §4's Wear Event Detail for that date.

---

## 12. Care preferences and recurring service schedule

No new screen — two new `PropertyRow`s in the existing Settings list,
parallel to Appearance/Sensitivity:

- **Pickup day** — tappable, `SelectionSheet` of weekdays.
- **Cadence** — tappable, `SelectionSheet`: Weekly / Fortnightly.

Beneath both, one line of `metadata`-role fine print showing the computed
next pickup date — derived, not itself editable, so there's never a
discrepancy between the stored preference and what's displayed.

---

## Preserved, untouched

- Week's three-region row contract, `week-row-styles.ts`'s literal style
  constants, and its existing regression test — nothing here changes the
  row's outer shape, only the trailing region's internal (same-region)
  composition for one new state.
- The Immersive Outfit Viewer, `PiecesGrid`'s existing ownership/provenance
  captioning and two-column grid math, `LookResultCardView`'s header/action
  bar — all reused, none modified in meaning.
- `ClosetItemSheetView`'s existing three property groups, the Closet Tools
  menu's existing Styling/Analysis/Wardrobe-tools rows, Settings' existing
  rows — all untouched; Rotation only appends.

## Open decisions for Karim (not decided here)

1. **Confirmation-pending cutoff**: proposed as "any planned day ≤ today
   with no wear_event yet," with no time-of-day heuristic (nothing in the
   schema backs one, and inventing one would be exactly the kind of
   fabrication this system avoids elsewhere). Alternative: delay the prompt
   until some fixed local hour (e.g. 6pm) on the current day.
2. **"Add another piece" in the checklist**: included, per the spec's own
   "additional garments" requirement — flagged because it's one more entry
   point to design/QA/test, not because it's in doubt.
3. **A fourth Tools-menu heading ("Care")** vs. folding the one row into
   the existing "Wardrobe tools" heading. Proposed: a new heading, since
   Care is a genuinely different *kind* of destination (a status triage
   view) from Fit Check/Pair/Add-to-wardrobe's one-shot actions — but this
   is a real addition to a menu CLAUDE.md documents as a deliberate
   pare-down, so it's named here rather than assumed.
4. **Monochrome-only attention states** (§6): proposed default, not using
   `danger` or Swiss Vermilion anywhere in the Care dashboard, since nothing
   there is an error or a destructive action. If a stronger visual signal
   for "overdue" is wanted later, that is a deliberate, separately-reviewed
   addition — not a default this pass takes for granted.

# 02B Week planner pilot — notes

Branch `project-swiss/phase-02b-week-planner`. What the 02A contracts proved
(or didn't) on this surface, and what was deliberately left alone. Shared
primitives were NOT changed — gaps are recorded here, not redesigned.

## 02A contracts exercised

- **Typography (roles).** Held up fully. The planner already used
  `pageTitle`/`itemTitle`/`secondaryBody`/`metadata`/`label`/`numeric` from
  the 02A pass; this pilot only renamed the one remaining legacy alias
  (`heroSmall` → `pageTitle` in `WeekScreen.tsx`) and gave the sheet's action
  labels an explicit `label` role and its title an `itemTitle` role (see
  below). No new role was needed. The deferred `caption` role (dense grid
  captions) is not needed here.
- **Interaction (hierarchy).** Held up, with one judgment call. The day rows
  now use `PressableScale scaleOnPress={false}` (opacity-only): a full-width
  list row is the hierarchy's "scale only if the row reads as an object"
  case, and a 0.98 scale on a full-width row reads as the whole list moving.
  Small icon actions (week chevrons, `Today`, the `…` ellipsis) are
  `scaleOnPress={false}` too. The one real gap found: both day cards and
  `WeekScreen` had raw `Pressable`s with **no pressed feedback at all** on
  the ellipsis and the week-navigation controls — fixed by the conversion,
  not by a primitive change. Roles were missing on the rows themselves
  (label but no role); added `link` (AI day rows navigate) and `button`
  (closet day row opens the viewer).
- **Modals/sheets.** `BottomSheetModal` proved sufficient for
  `WeekDayActionsSheet` — no API gap. The conversion needed exactly one
  thing the contract already provides: `onDismissed` (fire the chosen action
  only after the exit animation, so "Move to another day" never presents
  `WeekPickerModal` over a dismissing sheet). Pattern copied from
  `SuggestedPieceSheet` (local `visible` + report `onClose` from
  `onDismissed`). What the old hand-rolled sheet had that the contract
  removes, deliberately: hardcoded 180/280/150/200ms durations,
  `Easing.out(Easing.quad)`, a bouncy snap-back spring, no nested
  `SafeAreaProvider`, no Reduce Motion handling, no `accessibilityViewIsModal`.
- **Loading.** `LoadingState` ("Planning your week.") already used the
  approved copy; no change. `GeneratedSketchPanel` compact mode (Orbit in
  the thumbnail frame while a sketch resolves) already conformed.
- **Motion tokens.** The sheet conversion deletes the last hardcoded
  durations/easings in the Week surface. No bespoke animation remains here.

## Decisions taken on this surface (not primitive changes)

- **Sheet title role:** the old sheet used `eyebrow` for its day-label title
  ("Monday, December 7"). That violates DESIGN.md's Uppercase discipline —
  `eyebrow` is a category tag beside its subject, never a standalone sheet
  heading. Changed to `itemTitle`. (Note: `SuggestedPieceSheet` still uses
  `eyebrow` for its piece label beside the piece name — that one is arguably
  a genuine category tag; left alone.)
- **Day rows are opacity-only.** See Interaction above. This is a feel
  change (rows no longer scale 0.98 on press) — confirm on device that press
  feedback still reads.
- **`gap` scope:** the D32 no-`gap` rule covers the day row only. `gap`
  remains in `WeekScreen`'s outer vertical stacks and in the sheet's action
  rows (a `gap` between an icon and its label inside one row, the same
  construction `PiecesGrid` uses). The regression tests pin `gap` absence
  only for the four row/column style constants and the row subtree — not
  repo-wide.
- **No speculative layout changes.** The row structure is unchanged (same
  constants, same three regions, same fixed widths). D33's feared
  construction (`width: '100%'` inside an `alignItems: 'center'` parent with
  no fixed width) does NOT occur here on static read: the thumbnail wrapper
  has a fixed 56pt width, so the inner 100% resolves against 56pt. Left
  alone; the device procedure (§3) is the check.

## Gaps / open items (recorded, not fixed)

- **`WeekPickerModal` is still a centered legacy dialog** with the known
  effect-loop defect (D-defect, Phase 04). The sheet now at least never
  presents it over a dismissing sheet, but the modal itself is untouched.
- **Dynamic Type risk, unverified:** the date numeral is `numeric` (22pt) in
  a fixed 48pt column. At the largest accessibility sizes the numeral may
  approach or exceed the column width. No code change made — widening the
  column rebalances the whole grid and is a design decision, not a pilot
  fix. Covered by §4 of `docs/week-planner-device-verification.md`.
- **D19 (Week refresh overwrites planned outfits) and the WeekPickerModal
  effect loop** are out of scope (Phase 04). `useWeekPlan.ts` /
  `useWeekPlanActions.ts` were read, not changed.
- **Pre-existing micro-literal:** `marginBottom: 2` on the planned-row title
  in both day cards is an off-scale value (no 2pt spacing token). Left
  alone — a 2pt nudge is not worth a visual change in this pilot.
- **Localization:** the week chevron / "Today" labels and the empty-state
  copy are hardcoded English, as everywhere in the app (no i18n infra).
  No fixed widths assume short labels except the 48pt date column (see
  Dynamic Type risk above).
- **Dark mode** stays a later Craft Pass. The planner uses theme tokens
  throughout (`useTheme()`), except `GeneratedSketchPanel`'s own canvas —
  no hardcoded light values were found in the Week files themselves.

## Verification state

- Frontend `tsc --noEmit`: clean.
- Frontend `npm run test`: full suite (see report).
- New/strengthened tests: `week-row-primitives.test.ts` (margins, centering,
  no-wrap), `week-day-card-structure.test.tsx` (three-region JSX structure,
  layout off the animated node, no `gap` in the row subtree),
  `week-day-actions-sheet.test.tsx` (action deferred to `onDismissed`).
- Native verification: NOT done — no Mac mini access, no physical-device
  build. Procedure: `docs/week-planner-device-verification.md`. Do NOT mark
  D32, D33, or Craft Pass 05 verified.

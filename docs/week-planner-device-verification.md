# Week planner — physical-device verification procedure (D32 / D33)

**Branch:** `project-swiss/phase-02b-week-planner` (Phase 02B Week planner pilot)
**Status:** NOT verified. This procedure is the only way to close D32 and D33 —
no static review, Simulator run, or test in this repo can substitute for it.
Do NOT mark D32, D33, or Craft Pass 05 verified until every check below has
been run on a physical iPhone and its result recorded here.

## Why this exists

A real on-device report showed the Week screen's day rows stacking vertically
(date, weekday, title, weather, thumbnail, action icon each on their own line)
instead of forming one horizontal row per day — twice, after a full rebuild.
Static review of the row styles found no single calculable defect either time.
The implementation now uses the simplest possible structure (a plain,
non-animated `<View>` row with three fixed regions; layout-critical flex
styles never on the `PressableScale`/animated node; no `gap` anywhere in the
row — explicit margins instead), and the automated tests pin that structure
(`components/cards/__tests__/week-row-primitives.test.ts`,
`components/cards/__tests__/week-day-card-structure.test.ts`). But the defect
class is "code that reads correct but renders wrong on-device", so the
structure is only a safeguard. This checklist is the verification.

Related open defects (recorded, NOT fixed in this pilot): D19 (Week refresh
overwrites planned outfits — Phase 04), the `WeekPickerModal` effect loop
(Phase 04). If you see a planned outfit change, duplicate, or come back after
a remove while running these checks, that is D19, not D32 — note it and
continue.

## 0. Build and confirm the revision

1. On the Mac mini, check out branch `project-swiss/phase-02b-week-planner`
   in the pilot worktree and run `npm run deploy:dev` (installs **Vesture Dev**
   alongside production — do not overwrite the production app).
2. On the iPhone, open Vesture Dev → Settings → Build Information and confirm
   the Git revision matches the branch tip. If it does not, stop: you are
   testing the wrong build, and any result below is meaningless.
3. Note the revision and the iPhone model / iOS version with your results.

## 1. Seed data (needed before the checks)

The checks need all three row variants on screen at once:

- At least one **planned AI-recommended day** (plan an outfit from a Results
  screen via "Add to week").
- At least one **planned closet-only day** (plan an outfit from Build from
  closet via "Add to week"). If none exists, the closet-variant checks cannot
  run — say so explicitly rather than assuming they pass.
- At least one **unplanned day** (any day with no outfit assigned).

## 2. Row layout (D32) — the main check

1. Open the **Week** tab. Look at all seven rows.
2. **Pass if, for every row:** the date numeral + weekday sit in a narrow
   column on the left, the title / tier / weather sit in the middle, and the
   thumbnail (planned) or `+` icon (unplanned) plus the `…` ellipsis (planned)
   sit on the right — all on **one horizontal line per day**, with a fine
   hairline divider between days and no card box around any row.
3. **Fail if:** any row shows its regions stacked vertically (date above
   title above thumbnail, each on its own line), or a region wraps onto a
   second line when the text is short, or the thumbnail/ellipsis drops below
   the title.
4. Scroll the list up and down, switch to next week and back with the `›` /
   `‹` chevrons, then tap **Today** to return. Confirm the rows keep the same
   horizontal shape after paging (no layout flash, no re-stack).
5. Take a screenshot of the full week (all seven rows visible across
   screenshots if needed) and attach it to the result.

## 3. Thumbnails (D33) — possibly rendering empty

1. On every planned day, confirm the 56pt thumbnail actually shows the outfit
   sketch (not an empty grey box, not a spinner that never resolves).
2. If a sketch is still generating, the thumbnail shows a small Orbit spinner
   inside the same 56pt frame — that is correct, not a failure. Wait for it to
   resolve and re-check.
3. Tap a planned day's thumbnail: the Immersive Outfit Viewer opens with the
   full illustration. Tap anywhere else on the same row: it navigates to the
   outfit's Tier Detail screen instead. Both must work independently.
4. **Fail if:** a day whose sketch is ready (visible in Looks / Tier Detail)
   shows an empty thumbnail frame in Week.

## 4. Large Dynamic Type

1. iOS Settings → Accessibility → Display & Text Size → Larger Text → drag
   to the **largest** setting. Return to Vesture Dev → Week.
2. **Pass if:** rows grow taller to fit the larger text but stay horizontal
   (three regions, one line per day); the two-digit date numeral still fits
   inside its left column; the outfit title wraps to at most two lines with
   an ellipsis rather than clipping or overlapping the thumbnail; the weather
   badge stays on the same line as the tier label or wraps cleanly below it
   without colliding with the thumbnail.
3. **Fail if:** the date numeral is clipped by its column, the title overlaps
   the thumbnail or ellipsis, or any row re-stacks vertically.
4. Return Larger Text to your normal setting when done.

## 5. VoiceOver

1. Enable VoiceOver (triple-click side button, if configured).
2. Swipe through one planned row and one unplanned row.
3. **Pass if:** the planned row announces the day and the outfit title
   ("Monday, December 7, Stone bomber, styled."); the unplanned row announces
   the day and that it is unplanned; the ellipsis announces "Outfit actions";
   the `‹` / `›` chevrons announce "Previous week" / "Next week".
4. **Fail if:** any control is announced only as "button" with no label, or
   the row is silent.

## 6. Actions sheet

1. Tap a planned day's `…` ellipsis. The sheet slides up with a drag handle
   at the top and a plain hairline-divided action list: View outfit, Change
   outfit, Move to another day, Save to Looks (hidden once saved), Remove
   from week (red).
2. Tap **View outfit** — the sheet closes, then Tier Detail opens.
3. Tap **Move to another day** — the sheet closes fully first, then the
   day picker opens (never on top of a half-dismissed sheet). Pick a day;
   the outfit moves and a "Moved to …" toast appears.
4. Tap **Remove from week** — the day becomes unplanned and an undo toast
   appears; tap Undo and the outfit returns.
5. Drag the sheet down by its handle and tap the backdrop: both dismiss it.
6. **Fail if:** any action fires while the sheet is still visibly sliding
   away, the picker opens over the sheet, or the sheet has no handle / no
   backdrop dismiss.

## 7. Reduced Motion

1. iOS Settings → Accessibility → Motion → Reduce Motion **on**.
2. Open the actions sheet: it should fade in place rather than slide up.
   Press a row: the press is still acknowledged (opacity dip), with no scale
   movement.
3. Turn Reduce Motion off when done.

## 8. Safe areas

1. Confirm no Week content sits under the Dynamic Island / status bar at the
   top, and the last row plus the "Plan my week" button are fully reachable
   above the bottom tab bar (scroll to the bottom; nothing is hidden behind
   the tab bar or home indicator).
2. In the fully-empty-week state, the empty state reads "No week planned yet"
   with a single "Create a look" action and no duplicate "Plan my week"
   button below it.

## Recording the result

For each numbered check above, record **pass / fail** plus a screenshot for
§2–§4. If anything fails, include: the exact row/day, what you saw instead,
the Build Information revision from step 0, and whether the failure reproduces
after force-quitting and reopening Vesture Dev. A failure in §2 after this
pilot means the structural change did not address the defect — do not
re-attempt another static-only fix; the next step is a live RN Inspector
session against the installed build.

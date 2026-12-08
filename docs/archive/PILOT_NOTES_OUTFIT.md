# 02B Outfit Details — Pilot Notes

Branch: `project-swiss/phase-02b-outfit-details` · Surface: Outfit Details
(canonical `LookResultCardView`) + Tier Detail · Date: 2026-12-07.

## Contracts exercised — verdicts

- **Typography (02A): held.** All remaining raw sizes on this surface are now
  roles. Title uses `sectionHeading` (the old `variant="display"` was the
  legacy alias for the same role). Button labels now go through
  `typography.button` via `PrimaryButton` (two call sites previously rendered
  a bare default `AppText` — body 16 Regular — as a button label).
- **Interaction (02A): held, with one gap (below).** Buttons are
  `PrimaryButton`; compact actions are opacity-only `PressableScale`
  (`scaleOnPress={false}`); love/hate carry `accessibilityState.selected`;
  "Read more" carries `accessibilityState.expanded`; small text actions meet
  the 44pt floor via `hitSlop={13}` (label line height 18 + 2×13 = 44).
- **Modals/sheets (02A): held.** No sheet changes were needed on this surface:
  `SuggestedPieceSheet` already uses `BottomSheetModal`; Tier Detail's
  second-opinion sheet is the one open item (below).
- **Loading (02A): held.** `GeneratedSketchPanel` large mode is unchanged
  (VestureOrbit + editorial copy); its crossfade now uses the
  `motion.duration.crossfade` token (220ms, was a 250ms literal — slightly
  faster, same 200–350ms range DESIGN.md allows).

## The `caption` role — DECIDED

`caption` = **11/14, Switzer Regular** (added to `components/ui/app-text.tsx`,
pinned by `components/ui/__tests__/app-text.test.tsx`). One step below
`metadata` (12 Regular), for dense captions under 2–3-column thumbnails:
`GarmentTile`'s provenance line ("In your closet" / "Closet match" /
"No closet match") and its "Starting piece" anchor caption (previously 11pt
Medium — its distinction is the `brandAccent` colour, not the weight), and
`FragranceRecommendationCard`'s reason line. The anchor caption moving
Medium → Regular loses no signal: colour is the distinguishing channel.
**Not folded in:** `ClosetGrid`'s 11pt Medium titles and
`closet-picker-modal`'s 11/10 captions — those are titles, a separate decision
for the Closet Gallery pilot, which may reuse this role or decide otherwise.
Recorded in DESIGN.md's Typography section.

## "Second opinion" overflow — FIXED (by subtraction)

02A flagged it: in the three-cell action bar on a 375pt screen each cell is
~105pt wide, but icon (16) + gap (6) + "Second opinion" (13pt Medium,
~91.4pt per the 02A typography doc) needs ~113pt, so the label wrapped onto
two lines. Fix: the Second opinion cell is now **text-only** — the label is
preserved verbatim (it is the feature name, used identically in the viewer
actions and the chooser modal) and fits at 91.4pt. The chat glyph is not lost
from the screen: "Ask about this look" directly below still carries it.
Alternative considered and rejected: shortening the label ("2nd opinion")
would have diverged from the feature name used everywhere else.

## Gaps found in the shared primitives (recorded, NOT redesigned)

1. **`PrimaryButton` has no `containerStyle` prop.** `PressableScale`
   distinguishes `style` (inner animated node) from `containerStyle` (outer
   `Pressable`, for parent-facing layout), but `PrimaryButton` only forwards
   `style` — so `flex: 1` for the Save/Add-to-week row and `alignSelf` for
   "Use for this day" cannot be expressed on the button itself. Workaround
   used here: each button sits in a wrapper `View` that carries the layout
   (`flex: 1` / `alignSelf: 'flex-start'`). If `PrimaryButton` gains a
   `containerStyle` passthrough in 02C, these three wrappers can go.
2. **`GeneratedSketchPanel`'s default `borderRadius` is 22 — off-scale.**
   Not changed: it is a shared default affecting every caller that doesn't
   pass a radius, so snapping it is a cross-surface visual decision, not a
   pilot-local one. `LookResultCardView` passes `radius.md` explicitly.
3. **`ClosetItemSheet` (match-preview sheet) is still legacy inside.**
   Raw `fontSize` literals (12/13/14/15), `borderRadius: 999` thumbs
   up/down buttons, a raw `Pressable` close control. Not touched: it is a
   shared sheet (300 lines, own modal/keyboard/scroll) used beyond this
   surface; it needs its own pass with a device check. 02C candidate.
4. **`StylistChooserModal` is still a centered selection dialog** (modal
   contracts doc: image-led stylist grid, needs a design decision — sheet vs
   full screen). Not converted; Tier Detail's second-opinion flow still opens
   it. 02C candidate.

## Deliberate visual changes (small, noted for the native check)

- **Saved button now dims.** Was: full-opacity with a `card` background.
  Now: `PrimaryButton` disabled → `motion.press.opacityDisabled` (0.5).
  Reads as clearly inactive; verify it doesn't read as broken on device.
- **"Saving..." → "Saving".** DESIGN.md's button-processing rule: drop the
  trailing ellipsis once a real Orbit is doing the work. The card test's
  expectation was updated to match (disabled assertion unchanged).
- **Fragrance thumb radius 10 → 8** (`radius.md`; the closest token). Outer
  card 16 → `radius.lg` is numerically identical (16).
- **Framework heading 17 → 24** (`sectionHeading`), matching the sibling
  "The pieces." / "The stylist's note." section titles.
- **Eyebrow overrides removed** (`FragranceRecommendationCard` 10pt/1.4
  tracking, `SuggestedPieceSheet` 1.6 tracking) — both now render the true
  `eyebrow` role (11pt, +0.8).

## Verified by reading (not changed)

- **Tier Detail renders through the canonical card** — no separate piece
  list, no tier eyebrow, minimal back-only `ScreenHeader`; `onViewImage`
  wired with `openedFromLookIds: [tierSlug]` so viewer "Outfit details"
  dismisses onto the screen behind it. No code change needed.
- **Other callers route through the canonical component** — Results
  (`app/results/[requestId].tsx`), MultiLookResults, Build from closet
  (`ClosetOutfitLookbookPage.tsx`). Recorded, not touched.
- **Trip day cards are the known exception** — `trip-day-card.tsx` renders
  `PiecesGrid` directly (trip data is `TripOutfitDay`, no adapter exists).
  Not converted; out of scope.
- **Immersive viewer footer** — title already `itemTitle` (17) with
  `numberOfLines={1}`, subtitle `metadata` with `numberOfLines={1}`: it
  truncates with an ellipsis rather than breaking layout (02A's 15→17
  role-snap). Code-verified only; still needs the native eyeball.
- **Ownership** — `isOwned` is derived only from real matched `ClosetItem`s
  (`buildLabeledPieces` / `resolveMatch` / `resolveClosetConstrainedPieces`);
  no name/similarity inference found on this surface.
- **No second viewer, no per-garment generation** — nothing in the
  Anatomy rendering path calls a generation endpoint; the grid is explicit
  paired rows with a spacer for an odd piece.

## Not verified (owed)

- Native/device check: action-bar fit at 375pt, Saved-button dim, viewer
  footer truncation, Dynamic Type reflow, VoiceOver labels, Reduced Motion.
  Nothing in this pilot is marked native-verified or product-accepted.
- Dark mode stays a later Craft Pass (no dark-mode changes made).

## Files changed

`components/ui/app-text.tsx`, `components/cards/LookResultCardView.tsx`,
`components/cards/OutfitFrameworkView.tsx`,
`components/cards/FragranceRecommendationCard.tsx`,
`components/outfit-anatomy/GarmentTile.tsx`,
`components/outfit-anatomy/StylistsNote.tsx`,
`components/outfit-anatomy/SuggestedPieceSheet.tsx`,
`components/generated/GeneratedSketchPanel.tsx`,
`components/cards/__tests__/LookResultCardView.test.tsx`,
`components/ui/__tests__/app-text.test.tsx` (new),
`DESIGN.md`, `VESTURE_MIGRATION_TRACKER.md` (§13), `PILOT_NOTES.md` (this file).

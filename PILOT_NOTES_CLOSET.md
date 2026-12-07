# 02B Closet Gallery — Pilot Notes

**Branch:** `project-swiss/phase-02b-closet-gallery` · **Date:** 2026-12-07
**Surface:** Closet gallery — `app/(app)/closet.tsx`, `app/(app)/ClosetScreenView.tsx`,
`components/closet/ClosetGrid.tsx`, `app/(app)/closet-grid-utils.ts`,
`app/(app)/useClosetData.ts`, `app/(app)/useClosetNavigation.ts`.
**Method:** Claude Code read-only recon (print mode) + direct implementation by the
pilot coordinator. Claude print runs refuse writes in this environment, so the
recon was advisory and all edits were made directly. No deploy, no push.

## 1. The `caption` role — DECIDED: added

The 02A baseline deferred this decision to this pilot (and Outfit Details).
**Decision: add one role, `caption`, 11/14 Medium, no tracking.**

- Added to `components/ui/app-text.tsx` (`caption` in `TextVariant`, `roleStyles`,
  header comment) and to DESIGN.md's Typography table; the "Not yet a role"
  paragraph in DESIGN.md now records the decision.
- Use: a dense 2–3-column grid caption under a thumbnail. `ClosetGrid`'s tile
  title uses it; its brand line uses the **same** role in `tone="muted"` — the
  brand does not earn a second, smaller role (the old 10pt brand is now 11pt;
  truncation at 375pt needs the native check below).
- 11/14 keeps the ~1.27 size/line-height ratio of `metadata` (12/16) and `label`
  (13/18). Medium, not Regular: at 11pt Regular reads washed out against its
  thumbnail.
- **Not** used for the search-result title (`ClosetScreenView.tsx`): that is a
  single-column row with room, so it takes `itemTitle` (a garment's name),
  brand on `metadata`. `label` was rejected there — it is for controls.
- The same role is the intended home for `GarmentTile`'s and
  `closet-picker-modal`'s captions when the Outfit Details pilot reaches them.
  Those files were **not** touched here (Outfit Details surface, not this pilot).
- Pinned by `components/ui/__tests__/app-text.test.ts` (caption values; no role
  carries a `fontWeight`).

## 2. What was migrated

| Area | Change |
|---|---|
| Typography | All raw sizes gone from the gallery: grid title/brand → `caption`; search title 14 `sansMedium` → `itemTitle`; `heroSmall` → `pageTitle`; empty `sectionTitle` → `itemTitle`; empty/hint/empty-category copy → `secondaryBody` muted; sort segments + filter chip `eyebrow` (+ `letterSpacing` overrides) → `label`; "Options" eyebrow → sentence-case `label`; section headers `eyebrow` → sentence-case `itemTitle` (+ `accessibilityRole="header"` on the wrapping `View`, since `AppText` takes no role prop — see §4). Copy: sentence case throughout ("All items", "Recent", "Analyse my closet", "Generate 5 outfits", "Create pair"); empty state no longer mentions "piece checks" (removed feature). |
| Interaction | All 13 raw `Pressable`s in `ClosetScreenView` converted: search/add/clear-search → `PressableScale scaleOnPress={false}` (small icon actions, 44pt target via `hitSlop`); hand-rolled sort control → shared `SegmentedControl` (full width, `displayLabels` Recent/Type); filter chip → `PressableScale`; options disclosure + 5 option rows → `PressableScale` opacity-only list rows; FAB → `PressableScale` + crossfade; Create Pair → `PrimaryButton variant="primary" size="compact" icon loading`; search rows → `PressableScale` opacity-only. Grid tiles already `PressableScale`; gained role/label/`selected` state + hint in pair mode. |
| Loading | The one `ActivityIndicator` (Create Pair) is gone via `PrimaryButton loading`. Pending tile keeps `VestureOrbit size="small"` (compliant). Loading skeletons now match the tile radius (`radius.md`) and sketch caption lines, so rows stop growing when real titles land. Images get `transition={motion.duration.crossfade}` so a sketch resolving via polling crossfades in. |
| Surfaces | Option rows: bordered radius-16 cards → hairline-divided rows (no card). Empty closet: bordered radius-28 centered card → `EmptyState` with an "Add a piece" action. Search/category empties: centered body → left-aligned `secondaryBody` muted. Search row: radius-20 card → hairline row, thumbnail `radius.md`. Search input pill → `radius.sm`. Tile radius 16 → `radius.md` (thumbnail token). All `999` literals → `radius.pill`. |
| Motion | Options chevron 200ms → `motion.duration.expand` (250) + cubic out; `LayoutAnimation` now uses the same token duration; FAB fades over `motion.duration.crossfade` instead of popping in. Both snap instantly under Reduce Motion (`useReduceMotionEnabled`). |
| Dark mode (real bugs fixed) | `'#FFF'` icons on `accent` buttons (search-open, Add) → `theme.colors.inverseText` (white-on-near-white in dark). Paging dots `'#FFF'` → `theme.colors.text` (invisible on near-white sketches). Unselected check circle `rgba(255,255,255,0.85)` → `theme.colors.surface`. No static `theme` imports in the gallery; all colours via `useTheme()`. |
| Grid construction | Verified compliant: `ClosetGridRow` is explicit paired rows (`flex: 1` cells + `gap`, spacers for a short row), `chunkIntoRows` in `closet-grid-utils.ts`. No D20-class defect. Two real tile defects fixed: paging `ScrollView`/pages sized to the full cell width were clipped 2pt by the border (now sized to `cellWidth − 2`); `borderWidth` toggling 1↔2 on selection jittered content (now constant 1pt; selection is the accent border + check badge). |
| Safe areas / pair bar | Pair bar no longer double-pads: `insets.bottom + spacing.md` → `spacing.md` (the tab bar sits in-flow below the scene and already covers the home-indicator area). Bottom list padding no longer hardcodes 96pt: the bar's real height is measured with `onLayout` (the old estimate was wrong whenever the error line appeared). Create Pair row wraps, so "N/2 selected" can't collide with the button at large Dynamic Type. |
| List identity / memory | Row `keyExtractor` now keys on joined item ids (poll updates that keep the same items no longer remount rows/re-decode images). `initialNumToRender` 9 → 6 rows on both lists; search list gained the same windowing props (`windowSize` 5, `maxToRenderPerBatch` 5). Inline search separator extracted to a stable component. `SegmentedControl` sort swap and list-type swaps (FlatList ↔ SectionList, search list) still remount on change — pre-existing trade-off, unchanged. |

## 3. Deliberately NOT done (scope)

- `CategoryFilterModal` untouched — separate surface (its own 02B item); the
  gallery's seam to it is unchanged (`visible`, `categories`, `selected`,
  `onSelect`, `onClose`).
- Closet Item Detail/edit (`ClosetItemSheetView`), sort/category filter, Options
  panel surfaces, Help Me Pick / Analyser / Generate Outfits / Fit Check
  modals — untouched except the gallery rows that launch them.
- No adjustable closet density: `COLUMN_COUNT = 3` stays fixed (Craft Pass 08,
  not started). Pinned by `app/(app)/__tests__/closet-grid-utils.test.ts`.
- No redesign from scratch; working implementations preserved (list-type
  swapping, scroll-to-new-item, polling, pair flow all unchanged in behaviour).

## 4. Gaps in the 02A primitives (recorded, NOT redesigned)

| Primitive | Gap | What the gallery did instead |
|---|---|---|
| `components/ui/app-text.tsx` | `AppTextProps` passes only `numberOfLines` — no `accessibilityRole` (`header`), `maxFontSizeMultiplier`, `ellipsizeMode`, `accessible`, `testID`. | Section headers get `accessibilityRole="header"` on a wrapping `View`; tile captions cannot cap Dynamic Type scaling. |
| `components/ui/segmented-control.tsx` | Always fills its container (`flex: 1` segments); fixed `CONTROL_HEIGHT = 42`, below the 44pt floor, not Dynamic-Type aware; no icon slot; pill keeps a decorative shadow (`#000000`, known 02A item). | Sort control used full-width (matches the Clothing/Fragrances switcher above it); icons dropped. Two stacked segmented controls is a hierarchy question for 02C. |
| `components/ui/vesture-orbit.tsx` | `accessibilityLabel="Loading"` hardcoded, no label prop; duplicates its own reduce-motion listener instead of `hooks/use-reduce-motion.ts`. | Pending tile announces only "Loading", with no item context. |
| `components/ui/skeleton.tsx` | `PULSE_MS`/`MIN_OPACITY` aren't `motion` tokens; duplicates its reduce-motion listener; `style?: object` untyped; no grid-skeleton composition (unlike `SkeletonOutfitCards`). | Closet builds its skeleton rows inline (now with caption lines). A shared `SkeletonGrid` would remove that. |
| `components/ui/screen-header.tsx` | Only a centered `itemTitle` + optional back; no tab-root variant (left-aligned `pageTitle` + trailing actions). | "My Closet" header stays hand-rolled. |
| (none) | No shared icon-button primitive (circular, icon-only, required `accessibilityLabel`, 44pt target). | Search / Add / clear-search are three hand-rolled instances (now labelled, but still hand-rolled). |
| (none) | No shared hairline action-row primitive (icon, label, metadata, chevron). `PropertyRow` is label/value only. | `ClosetOptionRow` is local to `ClosetScreenView.tsx`; likely repeated app-wide. |
| `components/ui/selection-sheet.tsx` | `value: T \| undefined`, no explicit "All" option; options carry no trailing count; hardcoded 180/280ms + `Easing.quad`, no Reduce Motion, no bottom inset (already recorded in 02A). | Not used here; noted for whoever converts `CategoryFilterModal` (needs counts + an "All items" row). |
| `components/ui/empty-state.tsx` | Adequate. Action is always `primary`. | Used as-is. |
| `components/ui/pressable-scale.tsx`, `primary-button.tsx` | Adequate. | Used as-is. |

Other observations (not primitive gaps):
- The FAB shadow (`shadowColor '#000'`, `elevation: 4`) is copied from
  `FloatingBackButton`; decorative elevation is otherwise off the table. It is
  the gallery's only remaining hardcoded colour. Decide in 02C whether the
  scroll-triggered floating pill joins the documented `radius.pill` exemption
  list or loses the shadow.
- Paging dots are now dark (`theme.colors.text`): correct on near-white
  sketches, still low-contrast over a dark uploaded photo. A functional scrim
  is a future call, not added here.
- Full-resolution sketch/upload URLs decode into ~105pt tiles; a tile with
  both decodes two images. No thumbnail variant exists — a backend/storage
  question, not a gallery fix.
- `renderRow` depends on `pairSelectedIdSet`, so every pair-selection toggle
  re-renders every memoised row. A context/selector split would fix it; out of
  scope here.
- True per-item list stability (insert/delete not re-keying every row after the
  change) needs a single-item list with `numColumns`; the joined-ids key is a
  cheap improvement only.
- `initialNumToRender` 6 rows ≈ 18 tiles is still ~2 viewports; fine.
- `closet.tsx` / `useClosetData.ts` / `useClosetNavigation.ts` /
  `closet-grid-utils.ts` needed no UI changes (data, polling, navigation,
  chunking already contract-clean).

## 5. Acceptance criteria status

| Criterion | Status |
|---|---|
| Dynamic Type must not break | Partially verified by code: no fixed heights on text rows (pair bar measured, option rows `minHeight`-free, section headers `itemTitle`); tile captions truncate via `numberOfLines` (2/1) and will read near-nothing at accessibility sizes — `AppText` cannot cap scaling (gap above). **Native check owed:** 375pt + largest Dynamic Type. |
| VoiceOver labels for icon-only controls | Done in code: every icon-only control now has role + label (search, add, clear-search, filter chip, options disclosure `expanded`, option rows, FAB, search rows, grid tiles with `selected` in pair mode). Section headers carry `header` role. |
| Reduced Motion respected | Done in code: chevron/accordion snap, FAB snaps, via `useReduceMotionEnabled`; `PressableScale`/`SegmentedControl`/`SkeletonBlock`/`VestureOrbit` own theirs. |
| Image containment | Done: grid thumbnails + search thumbnails `cover` (correct for thumbnails); no single-item detail view exists on this surface. |
| Gesture arbitration | Unchanged: paging `ScrollView` inside the tile + vertical list (pre-existing, no change); sheet drag lives in `CategoryFilterModal` (out of scope). |
| Safe areas | Done in code: top inset via `closet.tsx`, pair bar measured, no double padding. **Native check owed** (Dynamic Island / bottom-nav overlap). |
| Stable list identity | Improved (joined-ids keys); insert/delete rechunking residual noted above. Selection/scroll state lives in hooks by item id and survives remounts. |
| Image memory | Windowed lists (`windowSize` 5, `maxToRenderPerBatch` 5, `initialNumToRender` 6); `removeClippedSubviews` Android-only (unchanged). No thumbnail variant (noted above). |
| Theme readiness | Done in code: all colours semantic via `useTheme()`; three dark-mode bugs fixed. Dark mode itself stays a later Craft Pass (no dark-mode device check claimed). |
| Localization readiness | Improved: no fixed widths assuming short labels except the two 40pt icon circles (icon-only, no label to wrap) and the measured pair bar; sort labels are short display labels. Long category names in the filter chip can wrap the row (chip is in a wrapping container). **Native check owed** at 375pt. |
| Grid paired-rows rule | Verified compliant; two tile defects fixed (§2). |

## 6. Verification

- `npx tsc --noEmit`: clean (baseline at `d12c1919` also clean).
- `npm run test`: **86 files / 526 tests passed** (baseline 84/518 at merge;
  +2 files / +8 tests new here). First full run showed 1 failure in a
  pre-existing file (525 passed / 1 failed); the rerun passed 526/526, so it
  did not reproduce — treated as a flake, not a change break. No tests were
  weakened.
- New tests: `components/ui/__tests__/app-text.test.ts` (3 tests: caption
  values, no role carries `fontWeight`, caption sits below metadata),
  `app/(app)/__tests__/closet-grid-utils.test.ts` (5 tests: 3-column chunking,
  `COLUMN_COUNT = 3` pinned, grouping, category counts).
- Ratchet deltas vs `docs/phase-02a-audit.md` §8.3 baselines (same grep scope):
  raw `fontSize` literals 435 → **434**; `borderRadius: 999` 105 in 48 files →
  **94 in 46**; raw `<Pressable` 296 in 100 files → **283 in 99**;
  `<ActivityIndicator` 31 in 22 files → **30 in 22**; raw `<Modal` 27 in 25 →
  **26 in 25**; `duration:` literals 51 → **50**. (Off-scale radius not
  re-measured — the 02A counting method for it wasn't reproducible from the doc.)
- **Not done (no Mac mini / physical device in this phase):** native
  verification, integration verification (no Simulator run), product
  acceptance. Nothing is marked native-verified. Native checks owed: caption
  truncation at 375pt (brand 10→11pt), `SegmentedControl` full-width sort
  layout, FAB fade, pair-bar measured padding, dark-mode chevron/icon colours,
  largest Dynamic Type, section-header sentence case.

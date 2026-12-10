# Phase 02A — Primitive Audit (contracts pass 1)

**Branch:** `project-swiss/phase-02a-contracts` @ `5d0a2ba2` · **Date:** 2026-12-07 · **Method:** static read + `rg` counts. No app code changed, nothing committed, no simulator/device run.

**Count scope (all numbers below unless stated):** `app components constants contexts hooks lib services types`, `*.ts`/`*.tsx`, **excluding** `**/__tests__/**`, `*.test.*`, `node_modules*`, `backend/`, `domain/`. Scripts used are reproducible with `rg <pattern> --glob '*.{ts,tsx}' --glob '!**/__tests__/**' --glob '!*.test.*' app components constants contexts hooks lib services types`.

> Side finding: `node_modules.nosync/` is **tracked in git** (4,821 tracked files; `.gitignore:4` only ignores `node_modules/`). It does not affect any count here (no matches for the audited patterns inside it), but it bloats the repo and is the likely reason earlier greps were warned about.

---

## 1. `components/ui/` inventory (33 files — matches tracker)

"Importers" = non-test files importing the module. Status is vs DESIGN.md: **C** canonical · **C-** canonical with defects · **I** incomplete · **D** duplicative.

| File | Importers | Purpose | Status | Evidence / gap |
|---|---|---|---|---|
| `app-text.tsx` | 132 | Typography role table | **C-** | Role table matches DESIGN.md exactly (`:59-129`). Props only `variant/tone/style/numberOfLines` (`:36-41`) — no `accessibilityRole`, `onPress`, `selectable`, `testID`, `maxFontSizeMultiplier` passthrough, so callers drop to raw `Text` or wrap. `eyebrow` has no `lineHeight` (`:123-128`). Comment says "~90 call sites"; actual `<AppText` = 821. |
| `app-icon.tsx` | 88 | Streamline SVG icon set (65 names) | **I** | Default colour is the **static light** theme (`:17`, `:605`) → wrong in dark mode when `color` omitted. No size tokens (see §6). Hugeicons not yet merged (expected per DESIGN.md). |
| `primary-button.tsx` | 33 (57 JSX) | Primary/secondary button | **I** | Correct: `radius.sm`, `typography.button`, `PressableScale`, Orbit `loading`, `busy` state (`:26-47`). Missing: `accessibilityRole="button"`, `accessibilityLabel`, icon slot, compact size, danger/text-only variant. Disabled uses ad-hoc `opacity: 0.6` (`:41`). |
| `app-screen.tsx` | 22 | Screen shell (safe area, scroll, footer) | **C-** | `footer` prop is good (`:233-245`). `backButton` row is a raw `Pressable` + `fontSize: 15` (`:192-206`); `floatingBack` pill is a shadowed `borderRadius: 999` (`:247-272`) duplicated verbatim in `floating-back-button.tsx`. DEV-only scroll diagnostics still live (`:98-153`). |
| `vesture-orbit.tsx` | 13 (18 JSX) | Branded loader | **C** | Reduce Motion (`:52-55`), `progressbar` role (`:81`). |
| `toast-provider.tsx` | 12 | Toasts | **I** | Static `theme` (`:4`); radius 18 (`:91`); error toast is a full `danger` fill (`:89`); action label `sansMedium`+`'600'` (`:116`); local durations 150/180 (`:30,44,52`); no Reduce Motion; no a11y live-region announcement. |
| `pressable-scale.tsx` | 11 (18 JSX) | Touch feedback wrapper | **C-** | Uses `motion` tokens (`:34,54-56`). No Reduce Motion check (DESIGN.md "built into the shared primitives"). Style goes to inner `Animated.View`, not the `Pressable` (`:50-59`) — the exact layout-coupling Week had to work around. |
| `loading-state.tsx` | 11 (14 JSX) | Orbit/Linear + message | **C** | — |
| `screen-header.tsx` | 9 | Back + title header | **I** | Static `theme` (`:5,21`) → chevron invisible in dark (D21). Title is an uppercase `eyebrow` with `letterSpacing: 2` override (`:26`) — violates Uppercase discipline. Raw `Pressable`, no a11y label on back (`:20`), 24pt icon + `hitSlop 8` = 40pt (<44). No right-action/subtitle slot. |
| `error-state.tsx` | 8 | Error panel | **D/I** | Pure alias of `EmptyState` (`:12-14`). No `onRetry`, no `failedDetail` (DESIGN.md "Error and recovery"). |
| `immersive-outfit-viewer.tsx` | 7 | Full-screen outfit viewer | **C-** | Nested `SafeAreaProvider` (`:160`), motion tokens + cubic easing (`:226-248`). Footer title uses `sansMedium`+`'600'` (`:459`), raw `fontSize` 12/15 (`:411,459,464,470`). |
| `segmented-control.tsx` | 6 (13 JSX) | Segmented control | **I** | Own spring `damping 18 / stiffness 180 / mass 0.7` (`:35-41`) instead of `motion.spring`; decorative shadow on pill (`:70-74`); active label `sansMedium` with **no** `fontWeight` (`:97`) → Semibold; raw `Pressable` (`:82`). Has a11y role/state. |
| `empty-state.tsx` | 5 | Empty panel | **I** | Bordered card, `borderRadius: 28` (`:17-25`), centered text, static `theme`; action only via `href` (no `onPress`). |
| `remote-image-panel.tsx` | 4 | expo-image panel + fallback | **C-** | Default `borderRadius = 22` (`:49`) and fallback card radius 22 (`:167`), both off-scale. |
| `floating-back-button.tsx` | 4 | Scroll-triggered back pill | **D** | Copy of `AppScreen`'s `floatingBack` pill (same styles, `:29-49` vs `app-screen.tsx:248-267`). Raw `Pressable`, radius 999, shadow. |
| `bottom-sheet-modal.tsx` | 4 | Generic bottom sheet | **I** | Hardcoded durations 180/240/220/300 + `Easing.out(Easing.quad)` (`:47-48,63-72`); top radius 28 (`:101-102`); no drag handle, no pan-to-dismiss, **backdrop `pointerEvents="none"` so tap-outside never closes** (`:84`), no keyboard/safe-area/Reduce Motion. |
| `text-input.tsx` | 3 | Labelled input | **I** | Label is an uppercase `eyebrow` + `letterSpacing: 1.6` (`:27`); error text `fontSize: 13` (`:75`, no 13 role); raw `Pressable` reveal toggle without a11y label (`:65`). |
| `skeleton.tsx` | 3 | Skeleton blocks | **C** | Reduce Motion (`:36-39`). Local `PULSE_MS` constant. |
| `brand-splash.tsx` | 3 | App-init splash | **I** | Rotates `messages` every 2200 ms (`:25-27`), fed 3 messages from `app/(app)/_layout.tsx:68-72,186,355` — contradicts "never rotates". Static `theme`. |
| `zoomable-image.tsx` | 2 | Pinch/pan/zoom surface | **C** | Motion tokens, Reduce Motion hook (`:380-390`). |
| `wordmark.tsx` | 2 | `vesture.` wordmark | **C** | — |
| `selector-grid.tsx` | 2 | 2-col option grid | **C-** | Correct paired-row layout (`:33-56`). Only consumer: Onboarding. |
| `selector-card.tsx` | 2 | Grid cell for above | **I** | Radius 20 (`:36`), raw `Pressable`, RN `Image` not expo-image (`:51`), `sansMedium` no weight (`:62`), `textTransform: 'capitalize'` on raw enum (`:65`), static `theme`, Bold 36pt placeholder initial (`:79-81`). |
| `selection-sheet.tsx` | 2 | Single-select sheet | **C-** (sheet reference impl.) | Has drag handle, pan dismiss, tap-outside (`:48-59,68,86-88`), `radius.lg`. But: hardcoded durations + quad easing (`:35-36,43-44`), untokenised spring (`:56`), no bottom safe-area inset, no Reduce Motion, raw `Pressable` rows. Does **not** use `BottomSheetModal`. |
| `section-header.tsx` | 2 | Title + subtitle | **C-** | Uses legacy alias `sectionTitle`. Thin; overlaps `FormField` header. |
| `immersive-viewer-detail-sheet.tsx` | 2 | Viewer's swipe-up sheet | **D/I** | Its own copy of the sheet animation (durations 180/280/150/200 + quad, `:61-75`). |
| `form-field.tsx` | 2 | Label/hint/error wrapper | **I** | Static `theme` danger (`:24`); overlaps `TextInput`'s own label/error. |
| `fullscreen-nav-arrows.tsx` | 2 | Prev/next arrows | **D** | Serves the one-off lightboxes (trend report, haircut) that duplicate the Immersive Viewer; `rgba` fill + radius 999 (`:60-61`); **no `accessibilityLabel`** on either arrow. |
| `zoom-hint-overlay.tsx` | 1 | Pinch discovery hint | **C** | — |
| `vesture-signature.tsx` | 1 | Splash pulse | **C** | — |
| `vesture-linear.tsx` | 1 | Linear progress | **C** | Only used inside `LoadingState`. |
| `sensitivity-slider.tsx` | 1 | 0–100 slider | **I** | Radii 4/11 (`:81,99`); no `accessibilityActions` (increment/decrement) for VoiceOver adjustment. |
| `property-row.tsx` | 1 (17 JSX) | Label/value row | **C-** | Raw `fontSize` 14/15 instead of roles (`:59,75,88`); only used by `WardrobePropertyList`. |

**Tally (33):** Canonical 8 · Canonical-with-defects 9 · Incomplete 12 · Duplicative 2 · Duplicative + incomplete 2. Eight `components/ui` files import the static light `theme` (`app-icon, brand-splash, empty-state, form-field, remote-image-panel, screen-header, selector-card, toast-provider`).

---

## 2. Primitives outside `components/ui/`

| Primitive | Location | Used by | Purpose | Should defer to / duplicates | Missing |
|---|---|---|---|---|---|
| `ActionPill` | `components/forms/look-form-primitives.tsx:64` | 11 JSX / 3 files (`image-picker-field`, `StartingPieceDetailSheet`, `AnchorItemCard`) | Secondary bordered button w/ icon + loading | Is effectively `PrimaryButton` "secondary + icon + compact" — the variant `PrimaryButton` lacks. Fold in as a variant. | Static `theme` (`:7`) → dark-mode broken; no `accessibilityRole`; `minHeight 44` vs `PrimaryButton` 50 (two button heights). |
| `OptionalItemRow` | same file `:19` | 3 JSX / 2 files (`PreferencesSection`, `StylistOutfitFormView`) | Checkbox row | Canonical checkbox row (DESIGN.md names it). Should live in `components/ui`. | Static `theme`; label `sansMedium`+`'600'`+`fontSize 14` (`:39`); description `fontSize 12, lineHeight 17` (`:43`, off-role). |
| `GeneratedSketchPanel` | `components/generated/GeneratedSketchPanel.tsx:65` | 6 files (Home, LookResultCardView, trip-day-card, WeekDayCard, ClosetWeekDayCard, ClosetOutfitFavouriteCard) | 4-state sketch panel | Canonical (DESIGN.md loading hierarchy). Wraps `RemoteImagePanel`. | Default `borderRadius = 22` (`:72`); idle/failed state shows decorative `sparkles` icon (`:174`); action button is raw `Pressable` + `sansMedium` (no weight) `fontSize 13` (`:179-191`); `failedDetail` fine print `fontSize 11` (`:274`). Retry exists via `onAction` (good). |
| `PillPicker` | `components/closet/pill-picker.tsx:14` | 9 importers, but **7 are dead** `*-picker.tsx` files (0 importers each: color-family, fit-status, formality, pattern, season, silhouette, weight). Live: `SaveFragranceForm`, `FragranceItemSheetView` only | Horizontal-scroll single-select pills | The pattern DESIGN.md replaced with `PropertyRow` + `SelectionSheet`. Retire once fragrance migrates. | Uppercase eyebrow label + `letterSpacing 1.6` (`:18`); radius 999; raw `Pressable`; no a11y state. |
| `Card` / `FieldLabel` / `ChipGrid` | `app/(app)/travel-planner-primitives.tsx:10,29,54` | Only `TravelPlannerNewTripScreen` (8 Card, 12 FieldLabel, 1 ChipGrid) | Bordered section card; uppercase label; multi-select chips | `Card` violates "cards are not the default" (radius 24, `:17`); `FieldLabel` = uppercase eyebrow as section header (`:33-34`, banned); `ChipGrid` is a legitimate filter-chip pattern — candidate for a shared `ChipGroup`. | **File is inside `app/` so Expo Router treats it as a route** — hidden with `href: null` (`app/(app)/_layout.tsx:335`). `ChipGrid`: raw `Pressable`, no `accessibilityState`, `sansMedium` ternary w/o weight (`:88`), `fontSize 13`. |
| `WeekDateColumn` (+ `WeekWeatherBadge`) | `components/cards/week-row-primitives.tsx:40,65` | Home, WeekDayCard, ClosetWeekDayCard (4 JSX) | Week date numeral + weekday | Canonical for Week; Home "Coming up" reuses it. | Numeral uses `theme.fonts.sansMedium` with **no** `fontWeight` (`:49`) → renders **Semibold**, but DESIGN.md's row contract says "Switzer Medium, 22pt" — a live spec mismatch caused by the `sansMedium` defect. Raw sizes 22/26/12 (`:50-55`). |
| `WeekPickerModal` | `components/week/week-picker-modal.tsx:32` | 5 screens (GenerateOutfits, both Results, Week, Looks) | Pick a day; nested "Replace?" confirmation | Should be a `SelectionSheet`-style sheet + shared confirm. | **Defect confirmed (D-tracker #1):** `days = getNextSevenDays()` (`:33`) builds a new array each render (`lib/week-days.ts:30-40`) and is an effect dep (`:69`); the effect's `setAssignedDays` re-renders → effect re-runs → `setReplacementCandidate(null)` (`:63`) wipes the confirmation and re-hydrates in a loop while visible. Also: static `theme`, radius 28/22/999 (`:101,117,168`), centered dialog not a sheet, no a11y on day rows. |
| `SourcePickerSheet` | `components/trip-anchors/SourcePickerSheet.tsx:18` | `TripAnchorsScreen` only | Camera/Library/Closet sheet | Duplicates `starting-piece-entry-options.tsx` rows + `SelectionSheet` shell. | `Animated.spring … bounciness: 4` (`:36`, overshoot prohibited); hardcoded `rgba(0,0,0,0.4)` backdrop (`:53`) not `overlay`; no exit animation (`:38-41` resets instantly); no drag handle/pan; centered title `sansMedium`+`'600'` (`:64-70`); bordered option boxes (`:80-89`). |
| `AnchorChip` | `components/trip-anchors/AnchorChip.tsx:14` | `GuidedPanel`, `ManualPanel` | Selected-anchor row | Overlaps `StartingPieceTile` / closet thumb row. | Bordered card radius 16 + thumb radius 10 (`:22,32`); RN `Image` not expo-image; remove control has **no `accessibilityLabel`**, 14pt icon + padding 4 + hitSlop 8 ≈ 38pt (<44) (`:55-57`); `fontSize` 13/11. |

---

## 3. Raw `Modal` implementations — 29 JSX in 27 files (tracker: 30 / 28)

| Purpose | # | File:line |
|---|---|---|
| **Bottom sheet** (slide-up `translateY`) | 12 | `components/ui/bottom-sheet-modal.tsx:81` · `components/ui/selection-sheet.tsx:67` · `components/create/CreateSheet.tsx:103` · `components/profile/profile-menu-sheet.tsx:81` · `components/cards/week-day-actions-sheet.tsx:68` · `components/closet/ClosetOutfitCustomizeSheet.tsx:96` · `components/outfit-anatomy/SuggestedPieceSheet.tsx:47` · `components/closet/closet-item-sheet.tsx:94` · `components/closet/HelpMePickModal.tsx:93` · `components/closet/ClosetAnalyzerModal.tsx:64` · `components/trip-anchors/SourcePickerSheet.tsx:51` · `components/cards/SwapOutfitChooserSheet.tsx:45` |
| **Full-screen page** | 5 | `components/closet/ClosetItemSheetView.tsx:144` · `components/closet/SaveToClosetModalContainer.tsx:230` · `components/cards/fashion-trend-report-modal.tsx:93` · `components/haircut/HairstyleTrendReportModal.tsx:23` · `components/closet/ClosetOutfitOverviewGrid.tsx:41` |
| **Immersive / image lightbox** | 5 | `components/ui/immersive-outfit-viewer.tsx:157` (canonical) · `components/closet/wardrobe/ClosetItemImmersiveViewer.tsx:34` (sanctioned single-item) · **one-offs:** `app/OutfitChatScreen.tsx:178` · `components/haircut/HaircutGuideView.tsx:146` · `components/cards/fashion-trend-report-modal.tsx:177` |
| **Selection dialog** (centered card) | 4 | `components/week/week-picker-modal.tsx:87` · `components/closet/CategoryFilterModal.tsx:52` · `components/forms/ProfileFormView.tsx:364` (`PickerModal`) · `components/second-opinion/StylistChooserModalView.tsx:49` |
| **Other centered dialog** (form / info / detail) | 3 | `components/closet/GenerateOutfitsModal.tsx:51` (config form) · `components/cards/fashion-trend-report-modal.tsx:227` (`InfoModal`) · `components/closet/fragrance/FragranceItemSheetView.tsx:52` (named "Sheet", actually a centered radius-28 card) |
| **Confirmation dialog** | 0 | No dedicated modal. Confirmations are inline state inside another modal (`week-picker-modal.tsx:107-151`) or `Alert.alert` (2 calls). |

Bottom-sheet consistency across the 12: **pan-to-dismiss in 5** (`selection-sheet`, `CreateSheet`, `profile-menu-sheet`, `week-day-actions-sheet`, `ClosetOutfitCustomizeSheet`); drag-handle visuals without a pan responder in 3 (`SuggestedPieceSheet`, `HelpMePickModal`, `ClosetAnalyzerModal`); **0 of 12 use `motion` tokens or check Reduce Motion**; all animated ones use `Easing.out(Easing.quad)` (DESIGN.md: cubic); 2 use bouncy springs (`SourcePickerSheet:36`, `SwapOutfitChooserSheet:31`); top radius varies 16/28/32. Safe-area handled in only `CreateSheet` and `profile-menu-sheet`. `BottomSheetModal` itself has 4 consumers (`weather-forecast-modal`, `StartingPiecesSection`, `StartingPieceDetailSheet`, `closet-picker-modal`) and is the *least* featured of the sheet implementations — `SelectionSheet` is the better base.

---

## 4. Literal / primitive inventory

| Metric | Count | Notes |
|---|---|---|
| `fontSize:` literals | **525 in 109 files** | 10 are the `app-text.tsx` role table, 2 in `theme.ts` `typography`. **210 use a size no role defines** — `13` alone ×174, `10` ×22, `18` ×4, `22` ×3, plus 9/26/36/56/120. Most common overall: 13 (174), 12 (126), 14 (69), 11 (46), 15 (40). |
| `borderRadius: 999` | **113 in 54 files** | + 2× `99` and 10× `radius.pill`. |
| Off-scale numeric radius (not 0/6/8/16/999) | **116 in 55 files** | Values: 14×20, 28×19, 20×18, 24×10, 18×10, 22×6, 32×5, 10×5, 12×4, 4×4, … Worst files: `ClosetFitCheckScreen` 9, `HelpMePickModal` 6. Plus 27 on-scale values written as literals (6/8/16/0) instead of tokens. |
| `radius.*` token uses | **98** (sm 51, lg 22, md 15, pill 10) | vs **256** numeric radius literals overall. |
| Raw `<Pressable` | **302 in 102 files** | Top: Settings 18, ClosetScreenView 14, fashion-trend-report-modal 12, ClosetItemSheetView 10, SaveFragranceForm 9, LookResultCardView 8. |
| `<PressableScale` direct | **18 in 11 files** | Effective coverage is higher: `PrimaryButton` (57 JSX) and `ActionPill` (11) wrap it → ~86 pressables with feedback vs 302 without. No Touchable* usage. |
| `<ActivityIndicator` | **31 in 22 files** | `HaircutPlannerScreen` 5, `fashion-trend-report-modal` 4, `packing-list` 2, `TravelPlannerNewTripScreen` 2; all four auth screens; `closet-item-sheet:163`, `ClosetItemSheetView:229`, `HelpMePickModal:141`, `ClosetAnalyzerModal:137`, `AutoPanel:31` (dead), `weather-forecast-modal:79`, `destination-autocomplete:139`, `OutfitChatScreen:118`, `TripResultsScreen:137`, `TravelPlannerSavedTab:37`, `FragranceClosetSection:76`, `ClosetScreenView:684`, `HaircutGuideView:75`, `HairstyleTrendReportModal:47`. |
| Raw RN `<Text` | 13 in 8 files | Legit: `app-text`, `wordmark`, `vesture-signature`, `primary-button`, ErrorBoundary. To migrate: `CameraCaptureScreen`, `GenerateOutfitsModal`, `(app)/_layout.tsx`. |
| `variant="eyebrow"` | **84** (most-used variant) | DESIGN.md calls it "restricted". 70+ `letterSpacing` overrides of 1.2–2.0 vs the 0.8 token. |
| Hardcoded animation `duration: N` | 61 in 22 files | `motion.` tokens used in only 3 files (19 refs). `isReduceMotionEnabled` in 5 files. `Easing.out(Easing.quad)` ×14 vs `Easing.out(Easing.cubic)` ×4. |

---

## 5. Switzer fonts and the `sansMedium` defect

**Files ↔ registration ↔ tokens — consistent.** Six `.otf` in `assets/fonts/switzer/`; all six registered in `app.config.ts:49-61`; PostScript names verified with fontTools match `fontFamilies` (`constants/theme.ts:11-18`) exactly. usWeightClass: Light 300, Regular 400, Italic 400 (italic), Medium 500, Semibold 600, Bold 700. Light/Medium/Semibold carry typographic family (name ID 16) "Switzer"; Regular/Italic/Bold carry ID 1 "Switzer" — so iOS should group all six under family **"Switzer"** (inferred from the name tables; not checked on a device).

**Defect confirmed.** `FONTS.sansMedium = fontFamilies.semibold` (`constants/theme.ts:32`); `buildNavTheme` also maps `bold` to it with `fontWeight '600'` (`constants/themes.ts:118`).

**References:** 164 occurrences in 62 source files = **158 call sites** + 6 in `constants/` (definitions/comments); +2 test files.

**The `theme.ts:20-29` comment is false.** It claims every call site pairs `sansMedium` with `fontWeight '600'`. Per style object:
- **130** sites pair it with `fontWeight: '600'`.
- **28** sites have **no** `fontWeight` (21 plain + 7 active/inactive ternaries): `WardrobeScoreScreen.tsx` ×10 (`:69,90,121,181,204,238,287,312,321,396`), `TripModeScreen:269`, `TripAnchorsScreen:253`, `TravelPlannerSavedTab:75`, `LooksScreen:136`, `LooksFilterPills:54`, `GeneratedSketchPanel:190`, `closet-item-sheet:223`, `SaveToClosetForm:363,380`, `GarmentTile:68`, `week-row-primitives:49`; ternaries `OnboardingStepGender:42`, `travel-planner-primitives:88`, `weather-forecast-modal:108`, `travel-date-picker:211,255`, `selector-card:62`, `segmented-control:97`.
- All 133 `fontWeight: '600'` occurrences: 130 with `sansMedium`, 1 in `themes.ts:118`, 2 in the system-font ErrorBoundary (`app/_layout.tsx:163,166`, approved exception). No `'600'` sits on any other Switzer family.

**How iOS actually resolves this (RN 0.81.5, `newArchEnabled: true`).** Source: `node_modules.nosync/react-native/ReactCommon/react/renderer/textlayoutmanager/platform/ios/react/renderer/textlayoutmanager/RCTFontUtils.mm:300-366`, plus `React/Views/RCTFont.mm:14-60`.
1. An unset `fontWeight` resolves to `UIFontWeightRegular` (= 0.0) (`:41`, default `:26`).
2. `'Switzer-Semibold'` isn't a family name, so RN loads it by name and switches to its family (`:328-333`). `fontWeight = fontWeight ?: RCTGetFontWeight(font)` keeps the named face's own weight **only when the weight is 0 (unset or `'400'`)**.
3. RN then picks the face in the family closest to that weight (`:340-355`). `RCTGetFontWeight` reads the weight from the PostScript-name suffix (`RCTFont.mm:22-44`: "medium" → Medium, "semibold" → Semibold).

What that means:
- `sansMedium` + `fontWeight '600'` → the Switzer face closest to Semibold → **Semibold, whatever `sansMedium` points at.** **Repointing `sansMedium` to Medium on its own changes nothing at the 130 paired sites.** It only changes the 28 unpaired sites (Semibold → Medium) and, through `themes.ts:118`, nothing either, since that also sets `'600'`.
- Removing `fontWeight '600'` on its own also changes nothing, because the family is still Semibold.
- So DESIGN.md's "setting `fontWeight` … does not make it bolder" (`DESIGN.md:34,83,122`) is **wrong on this RN version**. RN matches weight within the family, so `fontWeight` *does* pick the face. A stray `'600'` on `Switzer-Regular` would render Semibold. (None exist today.)

**The real fix needs both changes in one atomic edit:** repoint `FONTS.sansMedium → fontFamilies.medium` **and** delete the 130 `fontWeight: '600'` pairs, plus `themes.ts:118`. Better still, migrate those sites to `AppText` roles (`itemTitle`/`link`) or `fontFamilies.medium` and retire the `FONTS` triad. Anything meant to stay Semibold (scores, prices) should switch explicitly to `fontFamilies.semibold`. Bare `'600'` should become a lint ratchet.

**Blast radius (measured with fontTools):**
- Medium advance widths are **~1.4% narrower** than Semibold (aggregate 0.986 over 10 UI strings; range 0.978–0.989).
- Vertical metrics are **identical** across all weights (UPM 1000, hhea 980/−250/90). Row heights can't change, except where a label that used to wrap now fits on one line (shorter rows).
- Truncation and wrapping can only **decrease**. Content-sized pills and chips get ~1% narrower; fixed-width containers are unaffected.
- The real effect is **visual hierarchy**: 158 labels get lighter. Selected/unselected contrast drops in the 7 ternaries (Regular vs Semibold → Regular vs Medium), e.g. the segmented-control active label and the travel `ChipGrid`.
- Most-affected files by `sansMedium` site count: `SettingsScreen` 22, `WardrobeScoreScreen` 10 (all unpaired, so even a bare repoint changes it), `ClosetAnalyzerModal` 7, `trip-day-card` 7, `ClosetScreenView` 6, `GuidedPanel` 6, `fashion-trend-report-modal` 6, `travel-date-picker` 5, `ClosetFitCheckScreen` 5, `AutoPanel` 5 (dead).
- Pilot surfaces: Closet gallery (`ClosetScreenView` 6, `ClosetGrid` 1), Home (`HomeScreen` 1, `HomeCards` 2), Outfit Details (`GarmentTile` 2, `StylistsNote` 1), Style a piece (`StartingPieceTile` 1, `OptionalItemRow`), Week (`week-row-primitives:49`, unpaired — the fix brings it *into* spec).
- Needs native verification (Simulator screenshots of the 5 pilots before/after). The family-grouping assumption above should be confirmed on device, e.g. by logging `UIFont.fontNamesForFamilyName("Switzer")`.

---

## 6. Design tokens

- **Light palette written twice.** `constants/theme.ts:45-75` (`theme.colors`) and `constants/themes.ts:54-70` (`lightTheme.colors`) are currently identical (15 keys, values match). Nothing enforces it: `themes.ts` imports `FONTS` from `theme.ts` but not the colours. Fix: `theme = { colors: lightTheme.colors, fonts: FONTS }`, or derive both from one object. **45 files** import the static `theme` (8 of them in `components/ui`).
- **Dark mode is effectively off at the OS level.** `app.config.ts:25` `userInterfaceStyle: 'light'` makes iOS report a light scheme, so `'system'` (`contexts/theme-context.tsx:25`) always resolves light. Dark only appears if the user explicitly picks Dark in Settings. (Inferred from config, not checked on device.) This narrows D21/D22 to that path.
- **Radius:** scale `0/6/8/16/999` (`theme.ts:97-103`) matches DESIGN.md. Adoption: 98 token uses vs 256 numeric literals (113 × 999, 116 off-scale, 27 on-scale written as literals). Shared primitives carry off-scale defaults themselves: `BottomSheetModal` 28, `EmptyState` 28, `RemoteImagePanel`/`GeneratedSketchPanel` 22, `SelectorCard` 20, toast 18.
- **Spacing:** 6-step scale (`theme.ts:79-86`) is heavily used (`sm` 375, `md` 322, `xs` 244, `lg` 227, `xl` 105, `xxl` 8). Leakage: 134 raw padding/margin/gap literals in 62 files (mostly 2/4/3/5 micro-gaps, which have no token below `xs: 6`) and 24 arithmetic expressions (`spacing.sm - 2`, `spacing.xl * 2`). DESIGN.md says "4pt base", but `xs: 6`/`sm: 10` aren't multiples of 4. Either add a `xxs` (2 or 4) or document the micro-gap exception.
- **Icon sizes:** no token. **17 distinct** `<AppIcon size>` literals (16 ×51, 18 ×48, 20 ×29, 14 ×29, 22 ×24, 24 ×10, 13 ×10, 32 ×6, 12 ×6, 28 ×4, 11 ×4, 26 ×3, 15 ×3, 40 ×2, 36 ×2, 10 ×1, 8 ×1). DESIGN.md defines bands (14–16 inline, 18–22 standard, 24+ emphasis), which could become `iconSize.{inline:16, standard:20, emphasis:24}`. AppIcon has 65 Streamline names; default colour is static-light.
- **Typography tokens:** the `AppText` role table is correct, but no role exists at 13pt (the most common raw size, ×174). 406 `<AppText … fontSize` overrides on a single line alone. Either add a role (e.g. `caption` 13/18) or map 13 → `secondaryBody` 14 / `metadata` 12 during migration.
- **Motion tokens:** defined (`theme.ts:133-169`) but used in 3 files.
- **Colour literals:** 127 hex literals in 18 non-constant files (65 legitimately in `lib/outfit-color-swatch.ts`; also `onboarding-assets` 12, `CameraCaptureScreen` 12). Old gold `#A56A1F` remains at `app/packing-list.tsx:46`. 46 `rgba(...)` literals (ad-hoc backdrops instead of `colors.overlay`).
- **Doc inconsistency:** `app.config.ts:110-116` says `splash-wordmark.png` is "Helvetica Neue Medium", while DESIGN.md/`wordmark.tsx:38-39` say it was regenerated in Switzer Medium. The PNG wasn't inspected.

---

## 7. Reconciliation with `VESTURE_MIGRATION_TRACKER.md` §1–3

| Tracker claim | Verified | Verdict |
|---|---|---|
| `components/ui/` has 33 files | 33 | ✔ |
| `sansMedium` referenced **192× in 73 files** | 164 occurrences / 62 files (158 call sites + 6 in constants); 166/64 incl. tests | ✘ **inflated ~17%** |
| "133 lines in 50 files add `fontWeight: '600'` on top — every legacy medium label renders Semibold" | 133 / 50 ✔, but only 130 are on `sansMedium`; 28 `sansMedium` sites have no `'600'` | ◐ Count right, causal story incomplete: the `'600'` alone forces Semibold, so the §8 step-2 fix ("`sansMedium` → Medium; remove the overrides") only works if both happen together |
| 521 raw `fontSize:` in 107 files | 525 / 109 (incl. 10 role-table + 2 `typography` definitions) | ◐ ≈ (slight undercount; ~513 are real call-site literals) |
| 113 `borderRadius: 999` in 54 files | 113 / 54 | ✔ |
| ~110 off-scale radius literals | 116 in 55 files | ✔ (≈) |
| 98 `radius.*` token uses | 98 | ✔ |
| 302 raw `Pressable` in 102 files vs 18 `PressableScale` in 11 | 302/102 vs 18/11 | ✔ (but omits ~68 indirect `PressableScale` uses via `PrimaryButton`/`ActionPill`) |
| 31–32 `ActivityIndicator` in 20–22 files (§1) / "32 in 20 files" (§3) | **31 in 22** | §1 ✔; §3 ✘ (both numbers off) |
| 30 raw `Modal` in 28 files | **29 in 27** | ✘ off by one |
| `BottomSheetModal` 4 consumers, radius 28, no drag/tap-outside/keyboard/safe-area/motion | Confirmed (`:84` backdrop is `pointerEvents="none"`) | ✔ |
| `VestureOrbit` imported by 13 / 18 uses; `LoadingState` 11 / 14 | 13 / 18; 11 importers / 14 JSX | ✔ |
| `PrimaryButton` 57 uses, `ActionPill` 11, `ScreenHeader` 9 users | 57, 11, 9 | ✔ |
| 17 distinct `<AppIcon size>` values | 17 | ✔ |
| 45 files import static `theme` | 45 | ✔ — but §6: `userInterfaceStyle: 'light'` means 'system' never resolves dark, which the tracker missed |
| Motion tokens in only 3 files; ~60 `duration:` literals; Reduce Motion in 5 files | 3; 61 in 22 files; 5 | ✔ |
| Old gold `#A56A1F` at `packing-list.tsx:46` **and** `travel-date-picker.tsx:84` | Only `packing-list.tsx:46` | ✘ second location wrong/stale |
| Light palette written twice | Confirmed, currently identical | ✔ |
| `BrandSplash` rotates every 2200 ms | Confirmed (advances 3 messages then holds the last; doesn't loop) | ✔ |
| `WeekPickerModal` effect loop (§2 defect 1) | Confirmed from code (`:33,63,69` + `lib/week-days.ts:30-40`) | ✔ |
| `ScreenHeader` static theme / eyebrow title / `letterSpacing 2` | Confirmed `:5,21,26` | ✔ |
| `EmptyState` bordered radius 28; `ErrorState` no `onRetry`/`failedDetail` | Confirmed | ✔ |
| Primitives outside `components/ui/` (list) | All exist as described | ✔ — plus: 7 of `PillPicker`'s 9 importers are dead files, and `travel-planner-primitives.tsx` is a hidden *route* |
| `theme.ts` comment: all `sansMedium` sites pair with `'600'` | 28 don't | ✘ (code comment, not tracker — but the tracker relied on it) |
| *(not in tracker)* `node_modules.nosync/` tracked in git | 4,821 files | New finding |

---

## Summary of key findings

1. **The font-weight fix is a two-part, atomic change, not a repoint.** On RN 0.81.5 iOS, `fontWeight: '600'` picks the Semibold face from the Switzer family whatever `fontFamily` says. Repointing `sansMedium` alone changes only the 28 unpaired sites. All 158 render correctly as Medium only once both the repoint and the 130 `'600'` removals land. Layout risk is low (≈1.4% narrower, identical line metrics); the risk is lost emphasis. DESIGN.md's "fontWeight is a no-op" claim is wrong and should be corrected.
2. **Sheets are the biggest contract gap.** There are 12 hand-rolled bottom sheets. None uses motion tokens or Reduce Motion, only 5 have pan-to-dismiss, and `BottomSheetModal` (the nominal canonical one) can't even close on tap-outside. `SelectionSheet` is the better base for a `Sheet` contract.
3. **Buttons and pressables:** `PrimaryButton` needs `accessibilityRole`, an icon slot and compact/danger variants (absorbing `ActionPill`). 302 raw `Pressable`s vs ~86 with press feedback.
4. **Tokens:** the radius/spacing/type scales are right but bypassed (256 numeric radii vs 98 tokens; 210 off-role font sizes, led by 13pt ×174; no icon-size token). The shared primitives themselves ship off-scale defaults (22/28).
5. **Tracker accuracy:** mostly accurate. Inflated or wrong on `sansMedium` (192/73 → 158 call sites / 62 files), the Modal count (30 → 29), the §3 ActivityIndicator file count (20 → 22) and the second old-gold location. It missed that `userInterfaceStyle: 'light'` caps dark mode and that `node_modules.nosync` is tracked in git.

---

## 8. Pass 5 — remaining foundations, and the Phase 02D ratchet baseline

**Date:** 2026-12-07 · same count scope and `rg` method as above (run under `bash`; zsh doesn't word-split the directory list).

### 8.1 What pass 5 changed
- **`BrandSplash`**: the `messages` prop and its 2200 ms rotation are gone. All four call sites (`app/index.tsx` ×2, `app/(app)/_layout.tsx` ×2, `app/OnboardingScreen.tsx`) pass nothing, so the splash is now `VestureSignature` only, with no copy. The static `theme` import was replaced by `useTheme()`. Without that, the theme-aware lettering was drawn on a hard-coded white background when the user picked Dark.
- **Light palette** (§6): `lightTheme.colors` is now `{ ...theme.colors }`. `theme.ts` is the single source, and none of the 45 static importers changed. Guarded by `constants/__tests__/theme-tokens.test.ts` (`constants/**/__tests__` was added to `vitest.config.mts`'s `include`). No colour value changed.
- **Radius tokens in the 02A primitive set.** Only values already on the scale were converted, so nothing renders differently:
  - `borderRadius: 999` → `radius.pill` ×7: travel `ChipGrid` chip, custom-entry chip and "Add something else" chip (3), `PillPicker` chip, `AppScreen` floating-back pill, `FloatingBackButton`, `FullscreenNavArrows` circle.
  - `16` → `radius.lg` (`AnchorChip` card).
  - `SkeletonBlock` default `0` → `radius.none`.
- **Clear defects fixed in the same set:** `SourcePickerSheet`'s `bounciness: 4` overshoot → `motion.spring.gentle`, and its backdrop 200 → `motion.duration.crossfade`. `FullscreenNavArrows` gained `accessibilityLabel` ("Previous image"/"Next image"), a role and a `disabled` state. `AnchorChip`'s remove control gained a role, a label ("Remove <item>") and `hitSlop` 12, taking the target from about 38pt to 46pt with no layout change.
- `docs/licenses/THIRD_PARTY_ICON_LICENSES.md`: re-verified against `GarmentCategoryIllustration.tsx` (19 Hugeicons + 1 Tabler, one-for-one). Its "otherwise unmodified" wording was wrong, because stroke widths are lightened, and is now corrected.

### 8.2 Deliberately left (in the 02A primitive set)
| Where | Literal | Why it stays |
|---|---|---|
| `week-picker-modal.tsx` day rows | `999` | A full-width list row drawn as a pill, so `radius.pill` doesn't fit. The fix is the `SelectionSheet` conversion (blocked on the effect-loop defect), not a token swap. Also `28`/`22` |
| `GeneratedSketchPanel` / `RemoteImagePanel` default + fallback | `22` | Off-scale. Changing it moves every sketch canvas in the app. 02B Outfit Details/Home pilot |
| travel `Card` | `24` | Off-scale; the card itself violates "cards are not the default". 02B |
| `SelectorCard` `20`, `ToastProvider` `18`, `AnchorChip` thumb `10` | off-scale | Visible change, so these belong to each surface's pilot |
| `SensitivitySlider` `4`/`11` | track/thumb geometry | The 11 is half of a 22pt thumb, a computed circle |
| `VestureLinear` `1` | deliberate | DESIGN.md: "minimal corner rounding … reads as a precise measurement" |
| `VestureOrbit` `diameter / 2` | geometry | Computed circle |
| Spacing micro-gaps: `gap: 1/2/4`, `padding: 4`, `paddingVertical: 2` (`AnchorChip`, `OptionalItemRow`, `PillPicker`, `text-input`, `property-row`, viewer footer, detail sheet, `WeekWeatherBadge`) | below `xs: 6` | No token exists below `xs` (§6). Not a defect until a `xxs` token is decided in 02D |
| Motion literals in `SelectionSheet`, `ImmersiveViewerDetailSheet`, `ToastProvider`, `VestureLinear` | 150/180/200/250/280 + quad | Pass 4 deferred `SelectionSheet` to 02B with a device check. The detail sheet and toast map onto no token one-to-one, so swapping them is a visible timing change |

### 8.3 Phase 02D ratchet baseline (post-02A, measured at the pass-5 commit)
These are **ceilings**: a change may lower them but must not raise them without a documented exception.

| Metric | Phase 00/02A audit | HEAD before pass 5 (`b51ea7e6`) | **Post-02A baseline** |
|---|---|---|---|
| `fontSize: <n>` literals (incl. 14 role/typography definitions) | 525 → 436 after pass 2 | 435 | **435 in 78 files** |
| `borderRadius: 999` (any `*Radius`) | 113 in 54 files | 112 | **105 in 48 files** (+2× `99`) |
| `radius.pill` uses | 10 | 10 | **17** |
| All `radius.*` token uses | 98 | 96 | **105** |
| On-scale radius written as a literal (0/6/8/16) | 27 | 27 | **26** |
| Off-scale numeric radius | 116 in 55 files | — | **113 in 53 files** |
| Raw `<Pressable` | 302 in 102 files | 296 | **296 in 100 files** |
| `<PressableScale` direct | 18 in 11 files | 21 | **21 in 14 files** |
| `<ActivityIndicator` | 31 in 22 files | 31 | **31 in 22 files** |
| Raw `<Modal` | 29 in 27 files | 27 | **27 in 25 files** |
| `fonts.sansMedium` refs | 164 | — | **128** |
| `duration: <n>` literals | 61 in 22 files | 52 | **51 in 18 files** |

Reproduce, from the repo root:
```bash
bash -c 'D="app components constants contexts hooks lib services types"; rg -o "[bB]order[A-Za-z]*Radius: *999\b" --glob "*.{ts,tsx}" --glob "!**/__tests__/**" --glob "!*.test.*" $D | wc -l'
```
Swap the pattern for the other rows: `fontSize: *[0-9]+`, `<Pressable\b`, `<ActivityIndicator\b`, `<Modal\b`, `radius\.pill\b`.

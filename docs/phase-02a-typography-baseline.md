# Phase 02A — Typography baseline (contracts pass 2)

**Branch:** `project-swiss/phase-02a-contracts` · **Date:** 2026-12-07 · **Method:** source edits + `rg` counts + fontTools metrics. No simulator or device run in this pass. Native verification is still pending (see §5).

**Count scope** (the same as `docs/phase-02a-audit.md`): `app components constants contexts hooks lib services types`, `*.ts`/`*.tsx`, excluding `**/__tests__/**`, `*.test.*`, `node_modules*`, `backend/`, `domain/`.

This document is the **Phase 02D ratchet baseline**. The numbers in §3 are a ceiling. A later change may lower them but must not raise them without a documented exception.

---

## 1. What changed

### 1.1 The `sansMedium` defect (fixed atomically)
- `constants/theme.ts`: `FONTS.sansMedium` changed from `fontFamilies.semibold` to **`fontFamilies.medium`**. The stale comment (which claimed every call site paired `sansMedium` with `'600'` and that a repoint alone was safe) is replaced with the real iOS resolution rule.
- **130 `fontWeight: '600'` pairs removed** from styles on `sansMedium`, across 48 files, in the same change. On RN 0.81.5 iOS, `fontWeight` re-selects the closest-weight face in the Switzer family, so the repoint on its own would have changed nothing at those sites (audit §5).
- `constants/themes.ts` `buildNavTheme`: `bold` changed from `FONTS.sansMedium + '600'` to `fontFamilies.semibold + '600'`. React Navigation's `Theme.fonts` type requires a `fontWeight`, and here each weight matches its own face. Rendering is unchanged (it was Semibold before).
- **Kept Semibold on purpose, now explicit:** headline scores, per DESIGN.md "Semibold is reserved for a confidence score, a price". These were the `ClosetFitCheckScreen` overall score (56pt) and per-dimension score (18pt), the `ClosetAnalyzerModal` versatility score (56pt), and the `WardrobeScoreScreen` row score. Each now names `fontFamilies.semibold`, so no score got lighter.
- `fontStyle: 'italic'`: **no occurrences** in scope. All 10 italic call sites already use the real `fontFamilies.italic`. Nothing to remove.

**Verification grep (post-change):** `fontWeight: '600'` occurs only at
- `app/_layout.tsx:163,166`: the root `ErrorBoundary`, raw `Text` with **no** `fontFamily` (system font; an approved exception), and
- `constants/themes.ts`: the nav theme, family and weight matched (above).

No `fontWeight` of any value sits on a Switzer style at a call site.

### 1.2 Semantic roles (`components/ui/app-text.tsx`)
Most of the requested semantic set already existed under repo names. Only **two variants were added**:

| Semantic role | Variant | Size/LH | Family | Status |
|---|---|---|---|---|
| Display | `editorialDisplay` (`hero`) | 40/44 | Light | existing |
| Heading | `pageTitle` (`heroSmall`) · `sectionHeading` (`display`,`title`) · `subheading` | 32/36 · 24/30 · 20/26 | Medium | existing |
| Title | `itemTitle` (`sectionTitle`) | 17/22 | Medium | existing |
| Body | `body` | 16/23 | Regular | existing |
| Supporting | `secondaryBody` | 14/20 | Regular | existing |
| Metadata | `metadata` (`meta`); `eyebrow` (restricted) | 12/16; 11 | Regular; Semibold | existing |
| **Label** | **`label`** | **13/18** | **Medium** | **new** |
| **Numeric** | **`numeric`** | **22/26** | **Medium** | **new** |
| (button / tab) | `typography.button` / `typography.navigation` | 15/20 / 11/15 | Medium | existing |

- `label` is 13pt because 13 was the most common raw size (×174 at audit), nearly all control labels.
- `numeric` has no `fontVariant`. Switzer has no `tnum` feature, but its default figures are already tabular (every digit is 576/1000 em, verified with fontTools on Switzer-Medium.otf).
- All legacy aliases still resolve. The `display`/`title` alias names collide with the semantic "Display"/"Title" words; this is documented in DESIGN.md and in the file header.
- New helper `textRoleStyle(variant)` lets a native `TextInput` take its family/size from the role table. Callers apply `fontFamily`/`fontSize` only, with no `lineHeight` on single-line iOS inputs.
- DESIGN.md's Typography section was updated: semantic column, the two new rows, the selection-control rule, the `TextInput` rule, and a **correction of the "fontWeight is a no-op" claim** (DESIGN.md previously said this in three places; it is wrong on this RN version).

### 1.3 Primitives migrated to roles
| Primitive | Before → after |
|---|---|
| `components/ui/app-screen.tsx` (back row 15, floating back 14) | `secondaryBody` |
| `components/ui/floating-back-button.tsx` (14) | `secondaryBody` |
| `components/ui/immersive-outfit-viewer.tsx` (position 12, footer title 15 Medium, subtitle 12, "Outfit details" 12) | `metadata`, **`itemTitle` (17)**, `metadata`, `metadata` |
| `components/ui/immersive-viewer-detail-sheet.tsx` (button label, Medium, size unset → 16) | `typography.button` |
| `components/ui/toast-provider.tsx` (action 14 Medium) | `label` |
| `components/ui/text-input.tsx` (uppercase eyebrow label + `letterSpacing 1.6`; input 16; error 13) | `label` muted (sentence case); `textRoleStyle('body')`; `secondaryBody` |
| `components/ui/property-row.tsx` (label 14; value 15; input 15) | `secondaryBody` for all three |
| `components/ui/segmented-control.tsx` (14, Regular/Medium ternary) | `label`, both states |
| `components/ui/selector-card.tsx` (13, Regular/Medium ternary) | `label`, both states |
| `OptionalItemRow` (14 Medium; description 12/17) | `label`; `metadata` |
| `ActionPill` | already `typography.button`, unchanged |
| `GeneratedSketchPanel` (12, 12, action 13 Medium, failedDetail 11) | `metadata`, `metadata`, `label`, `metadata` |
| `PillPicker` (uppercase eyebrow label; chip 13) | `label` muted; `label` |
| travel `FieldLabel` (uppercase eyebrow as a section label) / `ChipGrid` (13 ternary; custom entry 13; add chip 13 Medium) | `label` muted / `label` both states; `textRoleStyle('label')`; `label` subtle |
| `WeekDateColumn` (22/26 `sansMedium`; weekday 12) · `WeekWeatherBadge` (12) | **`numeric`**; `metadata` · `metadata` |
| `WeekPickerModal` (12) | `metadata` |
| `SourcePickerSheet` (title 17 Medium; options 14 Medium; cancel 14 Medium) | `itemTitle`; `label`; `label` muted |
| `AnchorChip` (13 Medium; 11) | `label`; `metadata` |

### 1.4 Pilot surfaces migrated (representative sample, not exhaustive)
- **Home:** `HomeScreen.tsx` (tier line, weather error, trend-report link) and `HomeCards.tsx` (hero copy → `secondaryBody`/`metadata`; both hero buttons → `typography.button`). Zero raw sizes remain; the only `fontSize` is the `Wordmark` size constant.
- **Week:** `WeekScreen.tsx`, `WeekDayCard.tsx`, `ClosetWeekDayCard.tsx`, `week-row-primitives.tsx`. Zero raw sizes remain.
- **Closet gallery:** `ClosetScreenView.tsx` (17 of 18 migrated: action rows `label` + `metadata`, search input `textRoleStyle('body')`, pair bar, list brand). One remains (see §4).
- **Style a piece:** `CreateLookRequestFormView`, `StartingPiecesSection`, `StartingPieceTile`, `StartingPieceDetailSheet`, `PreferencesSection`. Zero raw sizes remain.
- **Outfit Details:** `LookResultCardView` (metadata line, all action labels → `label`), `PiecesGrid`, `StylistsNote`, `SuggestedPieceSheet`, `GarmentTile` (name → `label`). Two grid-caption literals remain (see §4).

---

## 2. Blast-radius check

**Metrics** (audit §5, fontTools): Medium advance widths are about 1.4% narrower than Semibold, and vertical metrics are identical across weights. Every `sansMedium` site can therefore only get narrower or keep its height. A label that used to wrap may now fit on one line, which shortens the row.

**Searched for and checked:**
| Risk | Where | Finding |
|---|---|---|
| Fixed-width containers | `WeekDateColumn` (48pt column, 2-digit numeral), `travel-date-picker` day circles (`CIRCLE_SIZE`), `ClosetGrid`/`closet-picker-modal` 3-col tiles, `ClosetAnalyzerModal` sub-score (`width: 16`), `StartingPieceTile`/`GarmentTile` grid cells | All narrower or the same. No change needed. |
| `numberOfLines={1}` + truncation on `sansMedium` text | Still on `sansMedium`: `fragrance-card`, `FragranceRecommendationCard`, `HaircutPlannerScreen`, `fashion-trend-report-modal`. Migrated to roles in this pass: `HomeCards`, `AnchorChip`, `StartingPieceTile`, viewer footer, `segmented-control` | Same size, so they can only truncate less. Size changes from the role migration are covered in the next row. |
| **Sizes this pass made larger** (role snapping, not the weight fix) | `HomeCards` secondary hero button 14→15 (`typography.button`); viewer footer title 15→17 (`itemTitle`, `numberOfLines={1}`); `StartingPieceTile` brand 11→12 (`numberOfLines={1}`); `text-input` error 13→14; Closet pair error, Home weather error, `SuggestedPieceSheet` note 13→14; `GeneratedSketchPanel` failedDetail and `AnchorChip` source 11→12; Closet search input 15→16 | Measured the riskiest one: "Change today's plan" at 15pt Medium = **139.2pt**, inside a ≈162pt half-width button on a 375pt screen (the smallest supported width), so it fits. The viewer title and tile brand truncate with an ellipsis instead of breaking layout. Editorial titles are short, but this needs the native check below. The rest wrap freely (no `numberOfLines`). |
| Sizes made smaller | Segmented control 14→13, `OptionalItemRow` 14→13, `SourcePickerSheet` options 14→13, toast action 14→13, property-row value 15→14, app-screen back 15→14, detail-sheet button 16→15, tier/metadata lines 13→12 | Can't introduce wrapping. A visual density change only. |
| Regular→Medium on control labels (`LookResultCardView` action row, `PillPicker` chips, `PreferencesSection` keywords, `ChipGrid`/`SegmentedControl`/`SelectorCard` inactive state) | Medium is about 1% wider than Regular ("Second opinion" 13pt: 90.6 → 91.4pt) | **Pre-existing, not caused here:** in `LookResultCardView`'s three-up action bar, the "Second opinion" cell is about 105pt wide, but icon + gap + label needs about 113pt even at Regular, so it already wraps on a 375pt screen. +0.8pt doesn't change that. It's flagged for the Outfit Details pilot (localization readiness). |
| Selection states that relied on weight contrast | `SegmentedControl` (active pill bg + text colour), `SelectorCard` (2pt accent border + bg + accent text), travel `ChipGrid` (inverted fill), `PillPicker` (inverted fill), `PreferencesSection` keywords (inverted fill), `weather-forecast-modal` today row (accent icon; still Regular vs Medium), `travel-date-picker` day (filled circle + colour; range field: colour), `OnboardingStepGender` (accent vs subtle colour), `LooksScreen`/`LooksFilterPills` (fill/colour; never had weight contrast) | **Every one has a non-weight cue,** so none relied on weight alone. The migrated controls now use one `label` role for both states (documented in DESIGN.md). The unmigrated ternaries keep Regular vs Medium (was Regular vs Semibold): contrast is softer, but selection is still signalled. |
| Hierarchy flattening | 137 remaining `sansMedium` refs now render Medium instead of Semibold (most-affected: `SettingsScreen` 22, `WardrobeScoreScreen` 9, `trip-day-card` 7, `GuidedPanel` 6, `ClosetAnalyzerModal` 6, `fashion-trend-report-modal` 6) | Intended: this is DESIGN.md's "Prefer Regular and Medium". Scores were pinned to Semibold explicitly (§1.1). |

**Nothing broke that needed a layout fix.** No layout was changed in response to the weight fix.

---

## 3. Remaining raw-size inventory: the 02D ratchet baseline

| Metric | Audit (HEAD `5d0a2ba2`) | **Now (baseline)** |
|---|---|---|
| `fontSize: <number>` literals, total | 521 in 107 files (incl. 12 definitions) | **436 in 78 files** (incl. 14 definitions: 12 in `app-text.tsx`, 2 in `theme.ts`) |
| Call-site raw `fontSize` literals | 509 | **422 in 76 files** |
| `theme.fonts.sansMedium` / `staticTheme.fonts.sansMedium` refs | 164 / 62 files | **137 / 47 files** (all now Medium; migrate to roles in 02E) |
| `fontWeight` on a Switzer style | 131 | **0** (call sites) |
| Raw `fontFamily: '<string>'` | 1 (Courier) | **1** (Courier, exception) |
| `variant="label"` / `variant="numeric"` uses | 0 / 0 | 34 / 1 |

**By size (all 436, definitions included):** 13 ×143 · 12 ×107 · 14 ×48 · 11 ×43 · 15 ×32 · 10 ×22 · 16 ×17 · 18 ×4 · 17 ×4 · 22 ×3 · 56 ×2 · 26 ×2 · 24 ×2 · 20 ×2 · 9/32/36/40/120 ×1 each.

**Top files (call-site literals):**
| File | Count | File | Count |
|---|---|---|---|
| `app/(app)/SettingsScreen.tsx` | 48 | `components/closet/fragrance/FragranceItemSheetView.tsx` | 12 |
| `components/closet/ClosetAnalyzerModal.tsx` | 23 | `components/closet/ClosetItemSheetView.tsx` | 12 |
| `app/(app)/WardrobeScoreScreen.tsx` | 23 | `components/cards/trip-day-card.tsx` | 12 |
| `app/(app)/TravelPlannerNewTripScreen.tsx` | 21 | `components/trip-anchors/AutoPanel.tsx` (dead per audit) | 10 |
| `app/ClosetFitCheckScreen.tsx` | 18 | `components/trip-anchors/GuidedPanel.tsx` | 8 |
| `components/cards/fashion-trend-report-modal.tsx` | 16 | `components/closet/closet-item-sheet.tsx` | 8 |
| `components/closet/SaveToClosetForm.tsx` | 14 | `components/forms/travel-date-picker.tsx` | 7 |
| `components/closet/fragrance/SaveFragranceForm.tsx` | 13 | `app/TripModeScreen.tsx`, `app/TripAnchorsScreen.tsx` | 7 each |

Reproduce: `rg -o 'fontSize: *[0-9]+' --glob '*.{ts,tsx}' --glob '!**/__tests__/**' --glob '!*.test.*' app components constants contexts hooks lib services types | wc -l`.

**02D ratchet suggestion:** fail CI when the call-site count goes above 422 or any `fontWeight` appears beside a `fontFamilies.*`/`theme.fonts.*` family. Lower the ceiling each time a surface migrates.

---

## 4. Documented exceptions (justified raw sizes / families)

| Location | What | Why it stays |
|---|---|---|
| `app/_layout.tsx` `ErrorBoundary` (`:163,166,172`, plus 12/11/12 sizes) | System font, `fontWeight '600'`, `fontFamily: 'Courier'` | Approved in DESIGN.md: the outermost crash screen can render before providers/fonts are ready, so robustness wins. |
| Native OS surfaces (keyboard, `Alert.alert`, share/action sheets) | System font | Approved in DESIGN.md: not restyleable. |
| `components/ui/wordmark.tsx`, `components/ui/vesture-signature.tsx` | `fontSize: size`, `letterSpacing: size * 0.02` | The wordmark has its own formula (DESIGN.md "Wordmark"), not a reusable role. |
| `constants/themes.ts` `buildNavTheme` | `fontWeight` beside a family | Required by React Navigation's `Theme.fonts` type. Weights match their faces exactly. |
| Headline score numerals (`ClosetFitCheckScreen:286,380`, `ClosetAnalyzerModal:299`, `WardrobeScoreScreen:90`) | `fontFamilies.semibold` + raw size (56/18/13) | DESIGN.md reserves Semibold for scores. A 56pt score is a one-off display numeral, not a reusable role. Re-evaluate in 02E. |
| `components/ui/selector-card.tsx:79` `DefaultPlaceholder` | Bold 36pt initial | A decorative placeholder glyph, not text. Flagged by the audit for SelectorCard's redesign; not a role. |
| **Grid captions (pending 02B decision)**: `components/closet/ClosetGrid.tsx:129,133` (11 Medium / 10), `components/outfit-anatomy/GarmentTile.tsx:68,80` (11), `components/closet/closet-picker-modal.tsx` (11/10) | 10–11pt captions under 2–3-column thumbnails | No role at this size. The nearest roles (`label` 13, `metadata` 12) would truncate more inside `numberOfLines` tiles. Candidate: a `caption` role at about 11/14, decided on the Closet gallery / Outfit Details pilots rather than added speculatively. |
| `app/(app)/ClosetScreenView.tsx:762` (list-view garment title, 14 `sansMedium`, `numberOfLines={2}`) | Title in a dense list row | `itemTitle` (17) is too large for the row and `label` is semantically wrong. Decide together with the grid captions above. |

---

## 5. Verification status (per tracker §11.2 states)
- **Implemented**: yes.
- **Automated verification**: frontend `tsc --noEmit` clean; `npm run test` 76 files / 450 tests passed; `eslint` on the changed files reports no new findings (the pre-existing `react/no-unescaped-entities` errors in `SettingsScreen`/`HaircutPlannerScreen`/`TripModeScreen` and the `_layout` `windowWidth` warning are untouched).
- **Native verification**: **not done.** This needs Simulator before/after screenshots of the five pilots, plus the immersive viewer footer (15→17 title) and the Settings screen (22 labels lighter). It also needs a one-time confirmation that iOS groups all six faces under family "Switzer" (e.g. log `UIFont.fontNamesForFamilyName("Switzer")`). That grouping is the premise of the `fontWeight` resolution rule, inferred from the font name tables, not observed on device.
- **Product acceptance**: pending (Karim's iPhone).

# 02B Pilot Notes — Style a Piece (brief)

**Branch:** `project-swiss/phase-02b-style-a-piece` (base `local-first/migration` @ `d12c1919`)
**Date:** 2026-12-07
**Surface:** `app/create-look.tsx` (route; the brief lists `app/(app)/create-look.tsx` — the file lives at `app/`), `components/forms/CreateLookRequestFormContainer.tsx`, `CreateLookRequestFormView.tsx`, `StartingPiecesSection.tsx`, `StartingPieceTile.tsx`, `StartingPieceDetailSheet.tsx`, `starting-piece-entry-options.tsx`, `PreferencesSection.tsx`, `useCreateLookRequestForm.ts`, `useStartingPieces.ts`, `starting-piece-draft.ts` (+ `look-form-primitives.tsx`, shared by this surface's controls).
**Status:** Implemented → Automated verification. Native verification and Product acceptance NOT done (no Mac mini / physical-device build in this phase).

## What changed (8 files, +91/−35, plus 1 new test file)

- **Interaction hierarchy (02A contracts held):** every raw `Pressable` on the surface is now `PressableScale` except the entry-option rows, which keep their own pressed-background feedback (a legitimate specialised interaction per the hierarchy doc) and gained `accessibilityRole="button"`. Image-led tiles use scale+opacity; list/checkbox rows use `scaleOnPress={false}` (opacity only).
- **VoiceOver:** labels added for every icon-only / stateful control that lacked one — tile (garment name), Add tile, detail-sheet Close (also 38pt → 44pt target via `hitSlop={11}`), save-to-closet checkbox row, remove row, formality rows, season row (states its value), style chips (selected state), closet-only Switch, all three TextInputs.
- **Typography:** 02A pass 2 had already migrated this surface to roles (zero raw sizes remained); no typography gaps found. Sheet titles were the exception in spirit, not size — see below. Container heading renamed `heroSmall` → `pageTitle` (same role, semantic name).
- **Sheet titles:** both sheets ("Add a piece", "Starting piece") rendered as a tracked uppercase `eyebrow` (`letterSpacing: 1.8`) — a restricted role misused as a section header. Now `itemTitle`, no tracking override (DESIGN.md → Uppercase discipline).
- **Errors:** tier/anchor errors rendered in the default `body` role; now `secondaryBody` (the role table's error-message role), still `danger`.
- **Tokens:** locked-tier row `borderRadius: 8` → `radius.md`; style-chip `paddingVertical: 6` → `spacing.xs`; Add-tile disabled opacity `0.4` → `motion.press.opacityDisabled` (0.5).
- **Submit button:** while submitting, the label now reads "Creating look(s)" instead of staying on "Create look(s)" (DESIGN.md → Button processing states: the label changes to communicate state; the Orbit already replaces the icon slot).
- **`look-form-primitives.tsx`:** `ActionPill`/`OptionalItemRow` read the active theme via `useTheme()` instead of the static light-only `theme` (the 02A-audit finding flagged "left for 02B"). Light-mode values are identical. `ActionPill fullWidth` now passes `containerStyle={{ flex: 1 }}` to `PressableScale` — the documented 02A fix for equal-width pills (flex on the inner animated view alone sizes each pill to its own label).
- **Tests:** new `components/forms/__tests__/style-a-piece-contracts.test.tsx` (17 tests) pins the above. `AnchorItemCard.test.tsx` gained a `theme-context` mock only (no assertion changed) — see gap #3.

## Contracts exercised — verdicts

| Contract | Held? |
|---|---|
| Semantic typography roles (`label`, `itemTitle`, `secondaryBody`, `body` for inputs) | Yes — already in place from 02A; this pilot added no new role. No `caption` role needed here (tile brand is `metadata` 12). |
| Interaction hierarchy (PressableScale by control class; scale not mandatory) | Yes. The one judgement call: entry-option rows keep raw `Pressable` + pressed background; converting them would double the feedback (opacity dip + background). |
| `PressableScale` `containerStyle` for parent-facing layout | Yes — and it is REQUIRED, not optional, for `flex: 1` (tiles, fullWidth pills). See gap #2. |
| `BottomSheetModal` (add menu, detail sheet) | Yes — handle, drag/tap-outside dismiss, keyboard avoidance for the detail sheet's TextInput, safe-area inset, Reduce Motion, all inherited, no call-site work. |
| Modal/presentation by purpose | Yes — brief stays a full-screen route; detail/add-menu stay bottom sheets; no centered dialog introduced. |
| Theme readiness (semantic colours via `useTheme`) | Yes, after the `look-form-primitives` fix. No hardcoded colour/font/radius literals remain on the surface except `gap: 2` in PreferencesSection (below the spacing scale; left as-is). |
| `AppScreen` footer (pinned Create button) | Yes — untouched, still the primary action. |
| `rememberDefaults` gating / look-count model | Untouched and verified by reading: `app/create-look.tsx` computes `rememberDefaults` from route params; `useCreateLookRequestForm` hydrates/saves only under that flag; look-count applies to single-tier briefs only. No tiers × looks multiplier built. |
| Starting Pieces picker separation | Untouched — `useStartingPieces` / `StartingPiece*` remain separate from `useAnchorItemsForm` / `AnchorItemCard`. |
| Draft preservation | Untouched — describe-only draft still discarded if closed empty (by design, `starting-piece-draft.ts`). |

## Gaps found (file / API / what's missing / what was done instead)

1. **`ActionPill fullWidth` was not equal-width (PROVED + FIXED).** `components/forms/look-form-primitives.tsx` — `flex: 1` landed only on the inner `Animated.View`, so each pill sized to its own label. Fix: `containerStyle={fullWidth ? { flex: 1 } : undefined}` on the `PressableScale`. Still owed: native verification that the three detail-sheet pills (Library/Camera/Closet) render as equal thirds, and that `image-picker-field`'s transient "Opening camera..." label doesn't wrap at 375pt.
2. **`PressableScale` disabled opacity must live on `containerStyle`, not `style`.** Found on `StartingPieceTile` (Add tile). When `disabled`, the inner node's opacity is set to `undefined`, which swallows a dim placed in `style`. Contract clarification for 02C: document this on `PressableScale` (shared primitive NOT changed here).
3. **Static light `theme` in `look-form-primitives` (FIXED, with a test-boundary consequence).** `OptionalItemRow`/`ActionPill` imported static `theme`, so in dark mode the checked icon / loading Orbit rendered light ink on dark surfaces. Fixed via `useTheme()`. Consequence: `AnchorItemCard.test.tsx` (Ask-a-stylist surface, also an `ActionPill` consumer) now loads the real `theme-context` chain → `lib/crashlytics` → `@react-native-firebase/crashlytics`, which vitest cannot transform (`SyntaxError: Unexpected token 'typeof'`). Proven by stash: the suite passes on the old file, fails on the new one. Fix applied: the same `theme-context` boundary mock every other `useTheme()`-consumer test already uses (screen-header, primary-button, bottom-sheet-modal). No assertion changed; the failure was module loading, not behaviour.
4. **`SelectionSheet` is still a raw `Modal` (NOT converted — shared primitive).** `components/ui/selection-sheet.tsx`, used by `PreferencesSection` for Season. Per `docs/phase-02a-modal-contracts.md` it lacks motion tokens, Reduce Motion, and the bottom inset, and converting it needs an on-device check. Left for 02C; this surface records the gap rather than redesigning the shared component.
5. **`ClosetPickerModal` is still a raw `Modal` (NOT touched — another surface).** `components/closet/closet-picker-modal.tsx`, mounted by `StartingPiecesSection`. It is the Closet selection picker surface; its migration belongs to that pilot, not this one.
6. **Pinned footer sits under the keyboard (NOT fixed — shared `AppScreen`).** `components/ui/app-screen.tsx`: `automaticallyAdjustKeyboardInsets` pads only the `ScrollView`, not the `footer` slot, so with the keyboard open (Preferences text inputs) the Create button is covered until the keyboard dismisses. The form stays usable (scroll adjusts, `keyboardDismissMode="interactive"`), but the primary action isn't reachable while typing. Needs a decision in 02C (e.g. `KeyboardAvoidingView` around the footer); recorded here, `AppScreen` untouched.
7. **"Remove this piece" has no confirm/undo (deliberate non-change).** `StartingPieceDetailSheet.tsx` — single tap removes the piece. Acceptable here: the piece exists only in the in-memory form draft (never persisted), and re-adding takes two taps. Not treated as a defect.
8. **`TIER_LABEL` case disagreement (left as-is).** `CreateLookRequestFormView.tsx` says "Smart casual"; canonical `formatTierLabel` (`lib/outfit-utils.ts`) says "Smart Casual". Sentence case matches DESIGN.md's copy rule and the tracker already records the disagreement (§3); changing visible copy is a product decision, not a pilot fix.

## Acceptance criteria

- Dynamic Type: roles scale; inputs use the `body` role size. Not verified on device.
- VoiceOver labels for icon-only controls: done (see above); pinned by tests.
- Reduced Motion: no bespoke animation on this surface — all feedback/motion comes from `PressableScale` / `BottomSheetModal`, which own it.
- Image containment: `contentFit="contain"` already in place on tile + detail-sheet images; untouched.
- Gesture arbitration: sheet drag lives on the handle only (`BottomSheetModal`); tiles are plain taps inside the screen ScrollView; no competing responders added.
- Safe areas: `AppScreen` + footer + `BottomSheetModal` own the insets; no manual inset math on this surface.
- Keyboard handling: `AppScreen avoidsKeyboard` on the form; detail sheet gets `BottomSheetModal` keyboard avoidance. Gap #6 (footer under keyboard) recorded.
- Draft preservation: unchanged (describe-only draft discarded if closed empty, by design). Note: the form has no persistence across route unmounts — pre-existing, unchanged.
- Stable list identity: tiles keyed by `item.id`; chips keyed by keyword; tiers keyed by slug; grid rows keyed by chunk index.
- Theme readiness: all surface files + `look-form-primitives` now read the active theme. Dark mode itself remains a later Craft Pass and was not verified on device.
- Localization readiness: no fixed widths added; labels wrap or truncate via existing `numberOfLines` where present.

## Process note

Claude Code print mode (`claude -p`) refuses to write in this environment (permission refused on the file and on the Bash fallback), so the implementation was done directly after a read-only recon. One Claude suggestion was verified against source and applied: the disabled-opacity placement in gap #2 (confirmed in `components/ui/pressable-scale.tsx` — inner opacity is `undefined` while disabled).

## Verification

- Frontend `tsc --noEmit`: clean.
- Frontend Vitest: **85 files / 535 tests passed** (baseline 84/518 + 17 new contract tests; `AnchorItemCard` 4 tests restored by the boundary mock).
- ESLint on the changed files: 0 errors; 1 pre-existing warning (`StartingPieceDetailSheet` `useEffect` dep on `item?.id` — deliberate, untouched).
- No Simulator/device run; no visual verification claimed.
- Nothing pushed, nothing deployed.

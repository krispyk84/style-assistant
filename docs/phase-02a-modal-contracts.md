# Phase 02A — Modal & sheet contracts (contracts pass 4)

**Branch:** `project-swiss/phase-02a-contracts` · **Date:** 2026-12-07 · **Scope:** the shared presentation primitives (`BottomSheetModal`, `ScreenHeader`, `EmptyState`, `ErrorState`), plus two trivial sheet conversions. No screen redesign. Canonical spec: DESIGN.md → Navigation architecture → *Presentation patterns*, and Component anatomy → *Sheets* / *Screen header* / *Empty / error states*. Classification source: `docs/phase-02a-audit.md` §3.

## Presentation by purpose

| Purpose | Presentation | Use | Stays on raw `Modal` / native, and why |
|---|---|---|---|
| Short decision (a few actions, a quick preview, one small field) | Bottom sheet | `BottomSheetModal` | — |
| Pick one value from a list | Selection sheet | `SelectionSheet` | Its own `Modal` today. It is the older reference implementation, and its select-then-dismiss sequencing is used by `PropertyRow` on Add to Closet and Closet Item Detail. Folding it onto `BottomSheetModal` is a 02B change with an on-device check. |
| Creation and editing (multi-field, own scroll, keyboard, save/cancel) | Full screen: a route, or a full-screen `Modal` + nested `SafeAreaProvider` | Route / raw `Modal` | A bottom sheet can't hold a long form with a keyboard and a sticky save without fighting its own drag-to-dismiss. Full screen is the correct presentation, not a gap. |
| Image inspection | Immersive | `useImmersiveViewer()`; `ClosetItemImmersiveViewer` | Needs its own gesture surface (`ZoomableImage`), a flat `viewerCanvas`, and full-bleed layout. A sheet is the wrong container. |
| Confirmation of a destructive/irreversible step | Native `Alert.alert`, or an inline two-step `PrimaryButton variant="danger"` inside the owning surface | — | `Alert` is OS UI: accessible, consistent, and never restyled (DESIGN.md → Typography → approved exceptions). No custom confirmation modal is introduced. |
| System capture/sharing | Native OS UI | `expo-image-picker`, `/camera-capture`, share sheet | OS-owned. |

`BottomSheetModal` is **not** a universal replacement for `Modal`. It is the canonical *sheet*.

## Shared presentation checklist

Every sheet and modal meets all nine. `BottomSheetModal` meets them by construction (see the table below), and every other presentation must meet them by hand.

| # | Requirement | How `BottomSheetModal` meets it |
|---|---|---|
| 1 | Dynamic Island / top inset | `paddingTop: insets.top` on the sheet's layout container, so a tall sheet stops below the island |
| 2 | Safe areas | Its own nested `<SafeAreaProvider>` inside the `Modal` (a separate native window on iOS, so the outer provider's insets can't be trusted: the documented Immersive Viewer / Closet Item Detail gotcha). Surface `paddingBottom: insets.bottom` |
| 3 | Keyboard avoidance | `KeyboardAvoidingView behavior="padding"` on iOS (`pointerEvents="box-none"`, so taps above the sheet still reach the backdrop) |
| 4 | Scrolling | `maxHeight` (default `75%`). Children own their `ScrollView`. The drag responder sits on the handle only, so it never competes with content scroll |
| 5 | Dismissal | Backdrop tap · handle drag (`lib/sheet-gesture.ts`: claim at > 8pt mostly-vertical; commit past `motion.swipeCommitThreshold` or `vy > 0.5`) · `onRequestClose` (Android back) · `onAccessibilityEscape` (VoiceOver) |
| 6 | Background dimming | `theme.colors.overlay`, opacity-only backdrop (never translates with the sheet) |
| 7 | Accessibility | `accessibilityViewIsModal` surface, optional `accessibilityLabel`, backdrop is a labelled "Dismiss" button, handle not focusable (it is a gesture affordance, and VoiceOver users have escape/backdrop) |
| 8 | Motion | Enter `motion.duration.modal` + `Easing.out(Easing.cubic)`. Backdrop and exit `motion.duration.crossfade`. Snap-back `motion.spring.standard`. No bespoke numbers. **Reduce Motion**: no slide; the sheet is placed instantly and crossfades |
| 9 | State restoration | Children stay mounted through the exit animation. Re-opening mid-exit reverses from the current position (an interrupted exit never unmounts). `onDismissed` fires only after unmount |

## `BottomSheetModal` API (backward compatible)

Unchanged: `visible`, `onClose`, `maxHeight`, `children`. New, all optional:

- `showHandle` (default `true`). The handle is also the drag surface.
- `onDismissed()` fires after the exit animation has finished and the `Modal` has unmounted. Use it (a) for a sheet whose parent unmounts it on close (see `SuggestedPieceSheet`), and (b) before presenting another native view (camera, photo library), which must not be presented over a sheet that is still leaving.
- `accessibilityLabel` for the sheet surface.

Visual change for existing consumers: top radius 28 → `radius.lg` (16), a drag handle now appears, there's extra bottom padding equal to the home-indicator inset, and a backdrop tap now closes the sheet. `weather-forecast-modal.tsx` drew its own handle, which has been removed to avoid a double handle. The other three consumers (`closet-picker-modal`, `StartingPiecesSection`'s add menu, `StartingPieceDetailSheet`) needed no change. `StartingPieceDetailSheet` contains a `TextInput` and now gets keyboard avoidance it previously lacked.

## Defects fixed

| Defect (audit ref) | Fix |
|---|---|
| `BottomSheetModal` backdrop `pointerEvents="none"`, so tap-outside never closed it | Backdrop is a labelled `Pressable` calling `onClose` |
| `BottomSheetModal` had no drag handle and no drag-to-dismiss | Handle + `PanResponder` (pure thresholds in `lib/sheet-gesture.ts`) |
| `BottomSheetModal` hardcoded 180/220/240/300ms + `Easing.out(Easing.quad)` | `motion` tokens + cubic out |
| `BottomSheetModal` had no keyboard / safe-area / Reduce Motion handling | See the checklist above |
| `BottomSheetModal` top radius 28 | `radius.lg` |
| `BottomSheetModal` re-open during exit: the exit callback still unmounted the sheet, and the enter animation never re-ran | Exit callback checks `finished` + a live `visible` ref; re-open runs `animateIn` from the current position |
| `ScreenHeader` static light `theme`, so the chevron was invisible in dark mode (D21) | `useTheme()`. The chevron uses the active `theme.colors.text` |
| `ScreenHeader` title was an uppercase `eyebrow` + `letterSpacing: 2` | Sentence-case `itemTitle` role, no tracking override |
| `ScreenHeader` back had no a11y label, and the target was 24 + hitSlop 8 = 40pt | `accessibilityRole="button"`, label "Back", `hitSlop` 10 → 44pt. Visual row height unchanged (24pt), so no screen shifts |
| `ScreenHeader` had no right-action slot | `rightAction` prop in a 44pt-wide slot mirroring the left, keeping the title centred |
| `EmptyState` bordered radius-28 card, centered text, static theme, `href`-only action | Plain left-aligned block, theme-aware via `AppText`/`PrimaryButton`, `onAction` callback, `footer` slot |
| `ErrorState` was a pure alias of `EmptyState`, with no retry or failure detail | Optional `onRetry` (primary "Try again"; any `actionHref` becomes secondary beneath it), `retryLabel`, `failedDetail` (`metadata` fine print, blank strings ignored) |

## Raw `Modal` conversion status

26 raw `<Modal>` JSX remain (29 at the audit, minus 2 converted in 02A, minus `SelectionSheet` in 02C). `bottom-sheet-modal.tsx` itself is one of them.

### Converted to `BottomSheetModal` (3)

| File | Why it was trivial and safe |
|---|---|
| `components/cards/SwapOutfitChooserSheet.tsx` | `visible`-controlled, two options + Cancel. It had a bouncy spring (`bounciness: 4`, prohibited overshoot), an `rgba(0,0,0,0.4)` backdrop, no exit animation, and no handle or safe-area inset. Picking navigates via a router push, which is safe to start while the exit plays. Content and copy are untouched (restyle is 02B). |
| `components/outfit-anatomy/SuggestedPieceSheet.tsx` | Read-only preview. The parent mounts it while a piece is selected and unmounts it on close, so it keeps a local `visible` and reports `onClose` from `onDismissed` (preserving the exit animation it already had). Gains motion tokens, Reduce Motion, drag-to-dismiss, the home-indicator inset, and a labelled close button. |
| `components/ui/selection-sheet.tsx` | Mount-driven like `SuggestedPieceSheet` and converted the same way (02C): local `visible`, `onClose` reported from `onDismissed`, option rows as opacity-only `PressableScale`. Public API unchanged — the three call sites (`WardrobePropertyList` ×2, `PreferencesSection`) conditionally mount it and needed no changes. |

### Deliberately left as raw `Modal`

| File | Purpose (audit) | Why not converted |
|---|---|---|
| `components/trip-anchors/SourcePickerSheet.tsx` | Bottom sheet | **Clearest remaining candidate, but not trivial.** Camera/Library launch `expo-image-picker` in the same tick as dismiss. With `BottomSheetModal`'s exit animation the RN `Modal` would still be presented when iOS presents the picker, which risks a failed or self-dismissing presentation. The conversion has to move the launch into `onDismissed`, and that needs an on-device check. (Pass 5 swapped its `bounciness: 4` spring for `motion.spring.gentle` and its backdrop for `motion.duration.crossfade`, so the overshoot is gone. The presentation itself is unchanged.) **02B.** |
| `components/ui/selection-sheet.tsx` | Selection sheet | **Converted in 02C** (see the Converted table above). |
| `components/create/CreateSheet.tsx` | Bottom sheet | Global Create sheet with its own pan-dismiss and a `dismiss(callback)` navigate-after-close sequence. It calls `useSafeAreaInsets()` from *outside* the `Modal` (the outer provider): a latent instance of checklist item 2. Converting needs `onDismissed`-based navigation. **02B.** |
| `components/profile/profile-menu-sheet.tsx` | Bottom sheet | Same shape and the same outer-provider insets issue as `CreateSheet` (`dismiss(() => router.push(...))`). **02B.** |
| `components/cards/week-day-actions-sheet.tsx` | Bottom sheet | Week's contextual menu, with its own pan-dismiss and action-after-dismiss sequencing (Move/Remove open further UI). Week has a documented history of layout regressions that only showed on device. **02B with Week.** |
| `components/closet/ClosetOutfitCustomizeSheet.tsx` | Bottom sheet | Multi-control sheet (add bag / variants), with dismiss-then-act sequencing. Not a short decision. **02B.** |
| `components/closet/closet-item-sheet.tsx` | Bottom sheet | Complex: own `KeyboardAvoidingView`, `ScrollView`, loading states, 300 lines. Not trivial. |
| `components/closet/HelpMePickModal.tsx` | Bottom sheet | Multi-step AI flow (430 lines) with its own scroll and loading/result states. Complex sheet. |
| `components/closet/ClosetAnalyzerModal.tsx` | Bottom sheet | Multi-step AI flow (495 lines). Complex sheet. |
| `components/closet/ClosetItemSheetView.tsx` | Full screen | Creation/editing. Full screen is correct. Already has a nested `SafeAreaProvider`. Interior migrated to the canonical patterns in 02C (PressableScale, roles, motion tokens, VestureOrbit) — the presentation itself is unchanged. |
| `components/closet/SaveToClosetModalContainer.tsx` | Full screen | Creation. Full screen is correct. Already has a nested `SafeAreaProvider`. |
| `components/cards/fashion-trend-report-modal.tsx` (:93) | Full screen | Long-form report. Full screen is correct. Its inner lightbox (:177) and `InfoModal` (:227) are one-offs flagged by the audit to fold into the Immersive Viewer / a sheet in a later package. |
| `components/haircut/HairstyleTrendReportModal.tsx` | Full screen | Long-form report. Full screen is correct. |
| `components/closet/ClosetOutfitOverviewGrid.tsx` | Full screen | Full-screen overview grid. Not a short decision. |
| `components/ui/immersive-outfit-viewer.tsx` | Immersive | Canonical outfit viewer. |
| `components/closet/wardrobe/ClosetItemImmersiveViewer.tsx` | Immersive | Sanctioned single-item viewer. |
| `app/OutfitChatScreen.tsx`, `components/haircut/HaircutGuideView.tsx` | Immersive (one-off lightboxes) | Should move to the Immersive Viewer family, not to a sheet. Out of scope (screen work). |
| `components/week/week-picker-modal.tsx` | Selection dialog (centered) | Target is a `SelectionSheet`-style sheet, but it carries the known-open effect-loop defect (below). Converting the shell without fixing the loop would just move the bug. **Functional-defect package.** |
| `components/closet/CategoryFilterModal.tsx` | Selection dialog (centered) | Target: `SelectionSheet`. A centered → bottom presentation change on the Closet pilot screen. **02B Closet pilot.** |
| `components/forms/ProfileFormView.tsx` (`PickerModal`) | Selection dialog (centered) | Target: `SelectionSheet`. Profile form screen work. **02B.** |
| `components/second-opinion/StylistChooserModalView.tsx` | Selection dialog (centered) | **Decided in 02C: bottom sheet.** The interaction is a short decision — pick 1 of N stylists, tap Ask, read the result inline in the same sheet — and the result (`StylistOpinionResultView`, stylist name + opinion text) scrolls inside `BottomSheetModal`'s content. A full-screen presentation would be disproportionate for a 2–3 card selection. Conversion itself is deferred to the Second Opinion surface migration (Phase 05): it touches the chooser's state (`selectedId`, result, loading) and the view's static `theme` import, and the surface is Legacy. |
| `components/closet/GenerateOutfitsModal.tsx` | Centered config form | A form, so the target is full screen or a sheet with keyboard handling. Has its own test suite. Not trivial. |
| `components/closet/fragrance/FragranceItemSheetView.tsx` | Centered card (named "Sheet") | Detail/edit view. The target is full screen, like `ClosetItemSheetView`. Screen work. |

## Known open (not fixed in this pass, by instruction)

- **`WeekPickerModal` effect loop.** `days = getNextSevenDays()` is rebuilt every render and is an effect dependency, so the effect's `setAssignedDays` → re-render → `setReplacementCandidate(null)` wipes the "Replace?" confirmation while it is visible. Recorded in `VESTURE_MIGRATION_TRACKER.md` §2 (defect 1) and audit §2.
- **New-trip itinerary update loop.** `ItineraryDayCard`'s effect is keyed on an inline `onChangeSummary` arrow, and the updater always returns a new array. Recorded in `VESTURE_MIGRATION_TRACKER.md` §2 (defect 2).
- **`CreateSheet` / `ProfileMenuSheet` read safe-area insets from outside their `Modal`.** Latent checklist-item-2 issue, harmless in practice so far. Fix when converting them.

## Call sites deliberately not migrated

- `ScreenHeader` titles passed in Title Case ("Closet Fit Check", "Ask a Stylist", "Choose a Variant", "Selfie Review", "Ask About This Look") now render in `itemTitle` as written. Lower-casing them is a copy change per screen (02B), not a primitive fix.
- `ErrorState` call sites are unchanged. `app/results/[requestId].tsx` renders its own separate "Retry" `PrimaryButton` beside `ErrorState`, which is a natural first adopter of `onRetry` when that screen is touched.
- `EmptyState` consumers (Week, Looks favourites/history, Travel saved trips) inherit the card-less layout automatically. No call-site edits.

## Verification

- Automated: `npx tsc --noEmit` and `npm run test` (vitest). New tests: `components/ui/__tests__/bottom-sheet-modal.test.tsx`, `components/ui/__tests__/screen-header.test.tsx`, `components/ui/__tests__/error-state.test.tsx`, `lib/__tests__/sheet-gesture.test.ts`.
- **No device or Simulator run** (none available). The dark-mode chevron fix is verified by code inspection plus a unit test rendering under `darkTheme` (chevron colour = `darkTheme.colors.text` `#F5F5F7` on background `#000000`). Note `app.config.ts` sets `userInterfaceStyle: 'light'`, so dark mode is only reachable through Settings → Appearance → Dark. To eyeball in 02B: sheet slide/backdrop timing, drag-to-dismiss feel, keyboard lift in `StartingPieceDetailSheet`, the empty-state layout on Week/Looks, and both converted sheets.

## Pass 5 addendum — back controls on the Trip screens (flagged, not fixed)

`AppScreen`'s `floatingBack` prop has **no callers** today (grep). The floating pill still appears through the standalone `FloatingBackButton` on four Trip screens: `app/TripModeScreen.tsx:277`, `app/TripAnchorsScreen.tsx:279`, `app/TripResultsScreen.tsx:236` and `app/packing-list.tsx:310`. Each of them **also** renders its own in-flow back `Pressable` (`router.back()`, e.g. `TripModeScreen.tsx:149`). That is the same "two back controls, one overlapping scrolled content" pattern DESIGN.md → *Navigation — floating back vs. a permanent header* forbids. The bespoke in-flow back rows also have no `accessibilityLabel`. Fixing it means picking one control per screen (most likely `ScreenHeader showBack`), which is screen work for the Trip surfaces in 02B+/02E, not a primitive change.

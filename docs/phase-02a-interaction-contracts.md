# Phase 02A — Interaction contracts (contracts pass 3)

**Branch:** `project-swiss/phase-02a-contracts` · **Date:** 2026-12-07 · **Scope:** shared interactive primitives only. No screen redesign. Canonical spec: DESIGN.md → Vesture Motion & Interaction → *Interactive component hierarchy*, and Component anatomy → *Buttons*.

## The standard

Appropriate, consistent feedback, not one effect everywhere. Every interactive control must have:

1. **Immediate touch feedback** on press-in (not on release), suited to its class.
2. **Subtle motion** from `constants/theme.ts`'s `motion` tokens. No bespoke duration, easing or spring at the call site.
3. **A visible disabled state**: `motion.press.opacityDisabled` (0.5), static, and no press feedback.
4. **Accessibility**: a role, a label (mandatory for icon-only controls), and state (`disabled`, `selected`, `checked`, `busy` as applicable). 44×44pt minimum touch target, via `hitSlop` where the visual must stay smaller.
5. **Reduce Motion**: movement collapses to an instant equivalent inside the primitive. Call sites don't handle it.
6. **Haptics only at meaningful moments**, fired by the call site through `lib/haptics.ts`. Primitives never haptic on an ordinary press.

`PressableScale` is the default wrapper, but **scale is not mandatory**. It fits a discrete object (a button, an image tile). It is wrong for anything whose geometry must stay fixed, for text entry, for tabs, and for small precise actions.

## Hierarchy

| Control class | Component | Feedback | Why |
|---|---|---|---|
| Button (primary / secondary / danger, regular / compact, optional icon) | `PrimaryButton` | Scale + opacity | A discrete object; the press should feel physical |
| Compact icon button (legacy) | `ActionPill` | Scale + opacity | Same as a button. Overlaps `PrimaryButton size="compact" icon`; folds in later |
| Image-led option / garment tile | `SelectorCard`, `StartingPieceTile`, grid tiles | Scale + opacity | An object being picked |
| Checkbox / toggle row | `OptionalItemRow` | Opacity only | The tick must not move; the state change is the feedback |
| Segmented control | `SegmentedControl` | Opacity only + pill slide (`motion.duration.selection`, cubic out) | A segment can't resize in a fixed track; the pill is the feedback |
| List / action row | `PressableScale` | Opacity; scale only if the row reads as an object | A full-width row scaling reads as the whole sheet moving |
| Small icon action / inline link | `PressableScale scaleOnPress={false}` or raw `Pressable` + pressed opacity | Opacity only | A 0.98 scale on a 20pt glyph is invisible |
| Text input | `TextInput` | None (caret, keyboard) | Native focus behaviour |
| Tab bar | React Navigation | None (native, instant) | Mode switch, not navigation depth |
| Gesture surface | `ZoomableImage`, sheet drag, carousels | The gesture itself | Tap feedback would fight pan/pinch |
| Native control | `Switch`, alerts, share sheet | Native | Never restyle, never duplicate its haptic |

### When raw `Pressable` is legitimate

- **Gesture handling**: the surface participates in pan/pinch/drag, and an animated wrapper would intercept or fight the responder (sheet backdrops with drag-to-dismiss, the zoomable image, carousels).
- **Specialised interactions** with their own feedback: backdrop tap-to-dismiss, a `Text` link inside a sentence, press-and-hold.
- **Performance**: a virtualised list with hundreds of cells where one more animated node per cell costs frames.

A raw `Pressable` still owes a role, a label if icon-only, and a pressed state (`style={({ pressed }) => …}` using `motion.press.opacityActive`). The ~300 raw `Pressable`s are migrated per screen from Phase 02B, not in one mechanical sweep.

## Component responsibilities

**`PressableScale`** (`components/ui/pressable-scale.tsx`)
- Owns press feedback: opacity dip + optional 0.98 scale over `motion.duration.touch`, native driver.
- Owns Reduce Motion: scale dropped, opacity set instantly (`setValue`) instead of animated.
- Skips feedback while `disabled`. Does **not** dim; the disabled visual belongs to the control.
- `style` → the inner `Animated.View` (visuals). `containerStyle` (new) → the outer `Pressable` (layout in the parent: `flex: 1`, `zIndex`). This keeps parent-facing layout off the animated node.
- **Equal-width row buttons MUST use `containerStyle`.** A `flex: 1` in `style` lands on the inner animated node and does NOT make row buttons share the row equally — confirmed live in the 02B Home pilot (hero "Wear this" / secondary buttons) and fixed the same way in `ActionPill fullWidth` (02B Style pilot) and `PrimaryButton` (02C). Any `flex` in `style` on a row child is a latent unequal-width bug.
- **A disabled dim MUST live on `containerStyle`, never in `style`.** The inner node's opacity is `undefined` while disabled (the Animated interpolation is switched off), which swallows a dim placed in `style` — the 02A-era `PrimaryButton` dim in `style` never rendered (found and fixed in 02C).
- Does not set a default role. Each control declares its own.

**`PrimaryButton`** (`components/ui/primary-button.tsx`)
- Variants `primary | secondary | danger`; sizes `regular` (50pt) | `compact` (44pt); optional leading `icon`.
- `danger` = surface + semantic `danger` border/label. Never `brandAccent`.
- `loading` → Orbit replaces the icon slot, implies disabled, sets `busy`.
- Always `accessibilityRole="button"`; label defaults to the visible text.
- `containerStyle` (02C) → the outer node: `flex: 1` for equal-width row buttons, `alignSelf` for a shrink-to-fit button. The disabled/loading dim (`motion.press.opacityDisabled`) lives on `containerStyle`, not `style`, for the reason above.

**`SegmentedControl`**: selection pill is a timed `selection` transition (no spring), snapped under Reduce Motion and on first layout. Segments use opacity-only `PressableScale`, `button` role, and `selected` state.

**`SelectorCard`**: `PressableScale` with scale; `button` role, `selected` state, label without the kebab hyphens.

**`OptionalItemRow`**: opacity-only; `checkbox` role, `checked` + `disabled` state; optional `disabled` prop; description as `accessibilityHint`; `hitSlop` lifts the 34pt row to the 44pt target without changing layout.

**`ActionPill`**: adds `button` role, label and `disabled`/`busy` state; disabled opacity from the token.

## What changed in this pass

| Change | File |
|---|---|
| Reduce Motion in `PressableScale`; new `containerStyle` prop | `components/ui/pressable-scale.tsx` |
| Shared `useReduceMotionEnabled` hook (moved from `zoomable-image.tsx`, which re-exports it) | `hooks/use-reduce-motion.ts`, `components/ui/zoomable-image.tsx` |
| `motion.press.opacityDisabled` token | `constants/theme.ts` |
| `PrimaryButton` `danger` / `size="compact"` / `icon`, role, a11y label/hint/testID passthrough, token disabled opacity (0.6 → 0.5) | `components/ui/primary-button.tsx` |
| Segmented pill: hardcoded spring (18/180/0.7) → `motion.duration.selection` + cubic out; Reduce Motion; opacity press feedback | `components/ui/segmented-control.tsx` |
| `SelectorCard`: raw `Pressable` → `PressableScale`; role, label and selected state | `components/ui/selector-card.tsx` |
| `ActionPill` / `OptionalItemRow` a11y role/state, disabled handling, token opacity | `components/forms/look-form-primitives.tsx` |
| Danger workarounds → `variant="danger"`: Closet Item Detail's "Remove" confirm (was `backgroundColor: danger` override; the inverse label was black-on-red in dark mode), Fragrance "Remove from Closet" confirm (was `secondary` + hand-rolled "Removing..." label, now uses `loading`), Settings "Sign out" (was a raw hand-styled `Pressable`) | `ClosetItemSheetView.tsx`, `FragranceItemSheetView.tsx`, `SettingsScreen.tsx` |
| Tests | `components/ui/__tests__/pressable-scale.test.tsx`, `components/ui/__tests__/primary-button.test.tsx`; inert reduce-motion mock added to `GenerateOutfitsModal.test.tsx` (its `react-native` stand-in has no `AccessibilityInfo`) |

## Deliberately not done

- **No mass conversion** of raw `Pressable`s (~300) or other inline buttons. That happens per screen in 02B+.
- **`ActionPill` not folded into `PrimaryButton`.** Its fill (`subtleSurface`) and loading colour differ. Merging changes visuals on three screens and needs an on-device check.
- **`ActionPill fullWidth` — fixed in the 02B Style pilot** (proved + fixed via `containerStyle`), so this entry is closed. The equal-width rule above is the permanent form of the lesson.
- **Static `theme` imports** in `SelectorCard`, `ActionPill` and `OptionalItemRow` (dark-mode colours) and `SelectorCard`'s radius 20 and RN `Image` are known 02A-audit findings. They're theming/visual changes, not interaction defects, so they were left for 02B. (`SegmentedControl`'s decorative pill shadow, formerly listed here, was removed in 02C.)
- **No haptics added** to any primitive (by contract).
- **Native verification not done.** Automated only: tsc + vitest. The `SegmentedControl` motion change (spring → 180ms timing), the `PressableScale` `containerStyle` layout in `SegmentedControl`/`SelectorCard`, the danger-button visuals, and the disabled-opacity change (0.6 → 0.5) should be eyeballed on the Simulator in 02B.

## 02C addendum — containerStyle mandate and the disabled dim

- `PressableScale`'s `flex: 1`-in-`style` trap is now a documented rule (see the `PressableScale` section above), not just a pilot note: equal-width row buttons use `containerStyle`, and a disabled dim lives on `containerStyle`. The evidence was three independent hits of the same defect — Home hero buttons (02B), `ActionPill fullWidth` (02B), `PrimaryButton` wrappers + its own swallowed dim (02C).
- `PrimaryButton` gained `containerStyle` (02C): the three `flex: 1` wrapper Views in `LookResultCardView` and the two `style={{ flex: 1 }}` delete-row buttons in `ClosetItemSheetView` were removed. Its disabled dim moved from `style` to `containerStyle` (the 02A dim never rendered), and loading now dims too (it already implied disabled for interaction).
- `SegmentedControl`'s decorative pill shadow was removed in 02C (the pill separates by background colour); its height went 42 → 44pt and it gained an optional `icons` slot.

## Pass 5 addendum — layout contract: garment / image grids use explicit paired rows

Rule (CLAUDE.md, DESIGN.md → *The pieces.*): a multi-column image grid is built from explicit rows of `flex: 1` cells with a `gap`, with invisible `flex: 1` spacers padding a short final row. It is never a `flexWrap: 'wrap'` container of percentage-width tiles plus a main-axis `gap`, because those overflow and push every second tile onto its own row.

**Verified compliant:**
- `components/outfit-anatomy/PiecesGrid.tsx:79-130`: 2-column paired rows, spacer for an odd piece.
- `components/closet/ClosetGrid.tsx` `ClosetGridRow` (`:30-48`): 3-column rows, `flex: 1` spacers for a short row.
- Also compliant: `StartingPiecesSection` (`chunk(tiles, 3)` + spacers), `closet-picker-modal` (rows of 3), `SelectorGrid` (paired rows).

**Flagged, not fixed:**
| File | Pattern | Risk |
|---|---|---|
| `components/closet/ClosetOutfitOverviewGrid.tsx:51,61` ("The collection.", Build from closet) | `flexWrap: 'wrap'` + `gap: spacing.md` (16) + tiles at `width: '48%'` | **Likely live defect.** Two tiles plus the gap need `0.96·W + 16`, which overflows whenever the content width `W < 400pt`. With `spacing.lg` side padding that is every iPhone narrower than 440pt, so tiles probably render one per row. Static arithmetic only, not checked on device. Fix with paired rows on the Build-from-closet surface, then verify natively. |
| `app/(app)/HaircutPlannerScreen.tsx:181,328` (favourites) | `flexWrap` + `gap: 16` + `HaircutOptionCard` `width: '47%'` | Fits today (`0.94·W + 16 ≤ W` for `W ≥ 267pt`), but it's the forbidden construction and breaks if the gap or width changes. Convert when Haircut is migrated. |

Other `flexWrap: 'wrap'` containers (travel `ChipGrid`, `PreferencesSection` keywords, `ManualPanel`, `OutfitItemThumbnailRow` fixed 72pt thumbs, `saved-trip-card`, `accord-tag-input`, analyzer/help-me-pick chips, `WardrobePropertyList` swatches) wrap **content-sized** chips or fixed-size thumbnails, not percentage-width grid tiles. They're legitimate flow layouts, not violations.

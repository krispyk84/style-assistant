# 02B Home pilot — notes

Branch: `project-swiss/phase-02b-home` (base `local-first/migration` @ `d12c1919`).
Scope: Home screen + direct components only — `app/(app)/HomeScreen.tsx`,
`components/cards/HomeCards.tsx`, `components/weather/weather-forecast-modal.tsx`,
plus the Home-owned data hooks (read, unchanged) and the on-image colour tokens
the hero needed. No shared `components/ui/` primitive was changed.

## Claude Code

Claude Code print mode (`claude -p`) works for read-only recon but **refuses to
write in this environment** ("permission to write … was declined"). The
read-only recon was useful and is cited below; all edits were implemented
directly by the pilot coordinator.

## What changed

### On-image colour tokens (shared, additive only)
`constants/theme.ts` + `constants/themes.ts` (+ `AppTheme` type) + DESIGN.md
Color table gained six fixed-value tokens, same in both appearances, following
the existing `viewerCanvas` precedent: `onImageText` (#FFFFFF),
`onImageMutedText` (rgba white 0.72), `onImageInk` (#1C1C1E), `onImageBorder`
(rgba white 0.5), `imageScrim` (rgba black 0.42), `onImageCanvas` (#1C1C1E).
No existing token value changed; `constants/__tests__/theme-tokens.test.ts`
still guards light/dark key parity. Flagged for orchestrator review at merge:
this is a design-system extension the pilot needed, not a local workaround.

Why: Home's hero sits over a darkened photograph. The old code used the
theme-relative `inverseText`/`text` pair for on-image type and buttons, which
inverts the wrong way in dark mode — black title, black secondary-button label
and black carousel dots on a dark photo, a black "Wear this" button
disappearing into the photo, and a near-white flash behind the hero while
loading. Light-mode rendering is unchanged (the new tokens equal the old
light-mode values, except the placeholder arrow circle: ink fill → white fill
with ink arrow, see below).

### HomeScreen.tsx
- Avatar: raw `Pressable` → `PressableScale scaleOnPress={false}`,
  `accessibilityRole="button"`, `hitSlop={5}` (34pt visual → 44pt target),
  `borderRadius: 999` → `radius.pill`. Position moved to `containerStyle`
  (outer Pressable) so layout stays off the animated node. The old
  "32-36pt accessible-touch-target" comment was wrong per the 44pt floor.
- Hero images (planned + carousel): raw `Pressable` → `PressableScale
  scaleOnPress={false}` (opacity-only feedback; a full-bleed image must not
  scale), `containerStyle` + `style` both `absoluteFillObject`, role/label kept.
- Hero backdrop `theme.colors.text` → `onImageCanvas`; scrims → `imageScrim`
  token; `transition={300}` → `motion.duration.crossfade` (220, inside the
  documented 200–350ms range). Carousel dots → `onImageText`; dots `gap: 5` →
  `spacing.xs`.
- "Coming up": raw `Pressable` → `PressableScale scaleOnPress={false}` with
  `accessibilityRole="link"`; the three-region row is a plain nested `View`
  (Week row contract — layout styles never share the animated node).
  Heading `sectionTitle` (legacy alias) → `itemTitle`.
- Weather hint: dropped the one-off `lineHeight: 22` override (role's 23 stands);
  the real `fontFamilies.italic` is kept (allowed).
- Trend report link: raw `Pressable` → `PressableScale scaleOnPress={false}`,
  role `button`, label "Fashion trend report", `hitSlop={7}` (≈44pt target),
  hint "New report available" when the dot shows; dot `borderRadius: 999` →
  `3` (diameter/2 geometry, matching the carousel dots); label sentence case.
- Footer "Est. 2026": `eyebrow` + `letterSpacing: 2` override → `metadata`
  (standalone uppercase eyebrow is not a category tag).

### HomeCards.tsx
- Placeholder hero: whole-area raw `Pressable` → `PressableScale
  scaleOnPress={false}`, role `button`, label "Build around a piece";
  `accentColor`/`inverseColor` props removed (on-image tokens now internal);
  kicker `eyebrow` + tracking override → `metadata` sentence case; title
  `hero` → `editorialDisplay`, Title Case + hardcoded line break → sentence
  case "Build around a piece", wraps naturally; arrow circle ink → white fill
  with ink arrow (the ink circle had low contrast against the dark photo),
  `borderRadius: 999` → `radius.pill`.
- Hero content: date/weather row is a `PressableScale` (role `button`, label
  "Weather forecast: {date}, {weather}", `hitSlop={14}`) only when a forecast
  exists; otherwise a plain `View`, not a disabled button. Title
  `hero` → `editorialDisplay`, colour → `onImageText`; subtitle/copy →
  `onImageMutedText`; dot separator → `onImageBorder`. Title link: role
  `link`, `accessibilityLabel={title}` (VoiceOver previously never heard the
  outfit name), hint "See garments and styling notes".
- Hero buttons: **the 02A fit claim was wrong** — see "Gaps" below. Both buttons
  now get `containerStyle={{ flex: 1 }}` (equal halves), `paddingHorizontal:
  spacing.md`, `borderRadius: radius.sm` (never a 999 pill), roles, and
  on-image colours ("Wear this": white fill + ink label; secondary: white
  hairline border + white label). Secondary label shortened "Change today's
  plan" → "Change plan" (see measurements).

### Weather forecast modal
- Already on `BottomSheetModal` (presentation correct). Loading: bare
  `ActivityIndicator` + "Loading forecast..." → `LoadingState` with
  "Loading the forecast." Error: plain centred text → `ErrorState` with
  `onRetry` (new `reloadKey` re-runs the load) and `failedDetail`.
- Header `eyebrow` + `letterSpacing: 1.8` → `itemTitle` "7-day forecast".
  Close: raw `Pressable hitSlop={8}` → `PressableScale scaleOnPress={false}`,
  role `button`, label "Close", `hitSlop={11}` (44pt target).
- Day rows: raw 15/13pt sizes + `theme.fonts.sansMedium`/`sans` → `body` /
  `secondaryBody` roles. Today loses its Medium-vs-Regular weight cue; it is
  still distinguished by the "Today" label, first position, and the
  accent-coloured weather icon (weight alone is not a selection signal per
  DESIGN.md).

## 02A contracts — verdict

Held up on Home, with two real findings:

1. **PressableScale `flex: 1` trap (contract gap, found by the Claude recon,
   verified by reading `pressable-scale.tsx`).** `style` lands on the inner
   `Animated.View`, not the outer `Pressable`, so `flex: 1` in `style` does
   NOT make two sibling buttons share a row equally — each sizes to its
   content with zero side padding. This is the same defect
   `docs/phase-02a-interaction-contracts.md` flags for `ActionPill`
   (`fullWidth` "likely not equal-width"), now confirmed live on Home's hero
   buttons. The 02A typography doc's fit measurement ("Change today's plan"
   139.2pt in a ≈162pt half-width button") assumed equal halves that never
   existed. Fix applied locally: `containerStyle={{ flex: 1 }}` +
   `paddingHorizontal: spacing.md`. The contract doc should name
   `containerStyle` as mandatory for equal-width row buttons, and the
   `ActionPill fullWidth` item needs the same fix before it is trusted.
2. **No on-image colour concept in the theme.** `inverseText` is the only
   "light text" token and it inverts per appearance, which is wrong over a
   photo whose darkness is fixed by the scrim. Fixed by adding the six
   `onImage*`/`imageScrim` tokens (above). The viewer already hardcodes fixed
   chrome colours for the same reason; the theme should own these instead.

Everything else exercised held: semantic roles cover Home (zero raw `fontSize`
remain in the three migrated files; the only `fontSize` hit is the Wordmark's
own documented formula constant), `PressableScale` Reduce Motion behaviour is
inherited, `BottomSheetModal` needed no changes, wordmark usage is correct
(one of the two approved call sites, centred, avatar absolutely positioned,
hidden during the shrink overlay).

## Measurements (fontTools, Switzer-Medium.otf)

- "Change today's plan" = **139.2pt** at 15pt Medium (confirms the 02A figure).
- Half-width button on a 375pt screen = 162.5pt; with 16pt side padding +
  border the label gets **128.5pt — the old label does not fit** once the
  buttons are genuinely equal halves. "Change plan" = 86.2pt, "Another look"
  = 87.3pt, "Wear this" = 66.5pt. All fit with room for Dynamic Type growth
  up to ~1.5× before the `numberOfLines={1}` ellipsis engages.
- The label shortening ("Change today's plan" → "Change plan") is a
  user-visible copy change per DESIGN.md's button-label rule ("Shorten the
  label…"). Needs product eyes at acceptance; the action still navigates to
  /week.

## Acceptance criteria status

- Dynamic Type: hero title/subtitle `numberOfLines={2}`, buttons
  `numberOfLines={1}` (ellipsis, no layout break); Coming-up rows
  `numberOfLines={1}`; wordmark is a fixed brand mark. No fixed widths
  assume short labels (buttons are `flex: 1`).
- VoiceOver: labels on avatar, hero images, date/weather row, title link,
  both hero buttons, Coming-up rows (role `link`, content read), trend link,
  forecast close button.
- Reduced Motion: inherited from `PressableScale` / `BottomSheetModal` /
  `LoadingState` (Orbit); no Home-owned animation added. (The closet-carousel
  10s interval in `useHomeData` is pre-existing and drives an image Home no
  longer displays; untouched.)
- Image containment: hero is full-bleed outfit imagery → `cover` is correct;
  Coming-up thumbnails `cover` via `GeneratedSketchPanel` compact (thumbnails,
  not single-item detail). Viewer wiring (`detailHref`) untouched.
- Gesture arbitration: horizontal paging carousel inside the vertical scroll
  is the native-arbitrated pattern; image taps are opacity-only
  `PressableScale`, so no gesture conflict. `scrollTo` calls use
  `animated: false/true` as before (no bespoke durations).
- Safe areas: `AppScreen` + `insets` hero-height math untouched; no content
  added near the Dynamic Island or tab bar.
- Stable list identity: Coming-up rows keyed by `dayKey`; carousel pages by
  outfit id; dots by outfit id. Unchanged.
- Image memory: prefetch of the first + alternative carousel images
  untouched.
- Theme readiness: on-image tokens are fixed by design (see above); all other
  colours are semantic theme tokens. Dark mode itself stays a later Craft
  Pass — hero rendering in dark mode is now correct by construction but has
  NOT been eyeballed on a device.
- Localization readiness: no fixed widths assume short labels; the one
  long-label risk (hero secondary button) was measured and shortened.

## Out of scope / not done

- `FashionTrendReportModal` (own Legacy surface): static light-only `theme`
  import, `Math.max(insets.top, 50)` safe-area hack instead of a nested
  `SafeAreaProvider`, bare `ActivityIndicator`s, 16 raw `fontSize` literals,
  unlabeled icon-only buttons, one-off inner lightbox + `InfoModal`. Left
  untouched — it needs its own surface migration, not a drive-by inside the
  Home pilot. Home's link to it is migrated (label, role, hit target).
- `ProfileMenuSheet` (opened from Home's avatar): still reads safe-area
  insets from outside its `Modal` — already a known open item in
  `docs/phase-02a-modal-contracts.md`. Not Home's code to fix here.
- `useHomeData`'s closet-carousel state (`closetReadiness`,
  `closetCurrentImageUrl`, 10s interval) is fetched but no longer displayed
  by HomeScreen; it still gates `homeReadiness` (splash hide). Left alone —
  behaviour change, not a migration issue.
- Trivial remaining off-scale value: Coming-up row inner `gap: 2` (below the
  spacing scale). Left as-is; changing it would be a visible spacing change
  with no device check.
- No native/Simulator verification (no Mac mini, no device build). The
  visible changes needing eyes on device: hero buttons pill → 6pt radius with
  real side padding, white placeholder arrow circle, sentence-case hero copy,
  "Change plan" label, forecast sheet restyle.

## Verification

- Frontend `tsc --noEmit`: clean (baseline was clean).
- Frontend `npm run test`: 84 files / 518 tests pass (baseline 84/518; no new
  test files — `HomeCards.test.tsx` updated for the removed props, the
  sentence-case headline, and `onWeatherPress` so the button-order
  assertions still hold).
- `rg` over the three migrated files: zero `fontSize` / `fontWeight` /
  `borderRadius: 999` / bare `ActivityIndicator` / raw `Pressable` /
  `rgba(...)` literals (one remaining `fontSize` hit is the Wordmark size
  constant, the documented wordmark formula; one `inverseText` hit is a
  comment explaining why it is not used).

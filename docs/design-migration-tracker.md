# Design migration tracker — Swiss Editorial

Authoritative per-screen record for the Swiss Editorial design transformation (see `DESIGN.md`). Update the row for a screen in the same change that migrates it — not after the fact. "Done" means: audited against `DESIGN.md`, rebuilt where it fell short, and verified on-device/simulator (not just `tsc`/tests passing).

Status values: **Not started** / **In progress** / **Done** / **Kept as-is** (audited, already compliant or change not warranted — reason given).

## Phase A — Audit

Code-level audit (not a full screenshot inventory) against the expanded DESIGN.md, covering every secondary screen below. iOS Simulator (`Encore iPhone 17 Pro`) + `idb` set up for on-device visual verification going forward — `docs/design-baseline/auth-screen-wordmark.png` is the first confirmed on-device capture (the new `vesture.` wordmark + sentence-case buttons rendering correctly). Scripted simulator navigation past a sign-up form proved unreliable (dynamic error text shifts on-screen coordinates) — further visual verification for this migration relies on the real-device deploy loop (`npm run deploy`) with the user confirming on their own phone, same as the rest of this session.

## Flagship (Phase C)

| Screen | File(s) | Status | Notes |
|---|---|---|---|
| Home | `app/(app)/HomeScreen.tsx`, `useHomeData.ts`, `useUpcomingWeekPreview.ts`, `components/cards/HomeCards.tsx` | Done | Outfit-selection/closet-readiness logic in `useHomeData.ts` untouched (Swiss Editorial Refinement Pass, Phase 4 is presentation-only). Removed the "Build From My Closet" and "Ask a Stylist" promotional cards (both now in the Create sheet) and the boxed `WeatherCard` (deleted — dead code); hero's top line now merges date + weather into one tappable row opening the full forecast; hero title links into the tier-detail screen for garments/reasoning when a detail route exists; added a weather-styling editorial note (text only, shown only when there's a real hint) and a compact "Coming up" preview of the next planned days reusing Week's date-column primitive; "See another match" renamed to "Another look" (button-label audit). |
| Closet | `app/(app)/ClosetScreenView.tsx`, `useClosetData.ts`, `useClosetNavigation.ts`, `ClosetGrid.tsx` | Not started | |
| Looks (Favourites/History) | `app/(app)/LooksScreen.tsx`, `LooksFavouritesTab.tsx`, `LooksHistoryTab.tsx` | Not started | |

## Full application (Phase D)

| Screen | File(s) | Status | Notes |
|---|---|---|---|
| Week | `app/(app)/WeekScreen.tsx`, `useWeekPlan.ts` | Not started | |
| Week day card | `components/cards/WeekDayCard.tsx`, `components/cards/ClosetWeekDayCard.tsx`, `components/cards/week-row-primitives.tsx` | Done | Rebuilt as a disciplined calendar row (Swiss Editorial Refinement Pass, Phase 3): fixed-width date column, hairline divider, no card box; unplanned rows collapsed to one compact line; planned rows get a small `radius.md` thumbnail instead of the old full edge-to-edge sketch card. Both day-card variants now share one row component set. |
| Week day picker modal | `components/week/week-picker-modal.tsx` | Kept as-is (recent fix) | Short day names + smaller weather text already shipped this session. |
| Travel Planner (shell + new trip) | `app/(app)/TravelPlannerScreen.tsx`, `TravelPlannerNewTripForm.tsx`, `TravelPlannerSavedTab.tsx` | Not started | |
| Trip anchors / mode / results / packing list | `app/trip-mode.tsx`, `app/trip-anchors.tsx`, `app/TripResultsScreen.tsx`, `app/packing-list.tsx` | Not started | |
| Create Look (anchor form) | `components/forms/CreateLookRequestFormView.tsx` | Not started | |
| Look results (multi-look, tier detail) | `app/results/MultiLookResults.tsx`, `components/cards/LookResultCardView.tsx`, `components/cards/look-tier-detail-card.tsx` | In progress | Sketch error-surfacing + image-fill fixes shipped this session; visual composition not yet reviewed. |
| Check a piece | `app/CheckPieceScreen.tsx` | Not started | |
| Closet item detail/edit sheet | `components/closet/ClosetItemSheetView.tsx` | In progress | Image now fills frame (`cover`); sketch generate/regenerate added; full layout/typography audit pending. |
| Save to closet / product import | `components/closet/SaveToClosetForm.tsx` | Not started | |
| Wardrobe Score (Analyze My Closet) | `app/(app)/WardrobeScoreScreen.tsx` | In progress | Color sweep done (monochrome score tiers); information-design layout (rings, dimension bars) not yet rebuilt per Swiss information-design direction. |
| Does It Work? (compatibility check) | — (find current route) | Not started | |
| Second opinion / stylist chooser | `components/second-opinion/StylistChooserModalView.tsx`, `StylistOpinionResultView.tsx` | Not started | Brief explicitly wants stylists to feel like consultants, not chatbots — needs real content/presentation work, not just visual. |
| Haircut planner | `app/haircut-planner.tsx` (verify path) | Not started | |
| Fragrance features | (locate) | Not started | |
| Settings | `app/(app)/SettingsScreen.tsx` | In progress | Radius normalized onto the shared `radius` scale (28/16/12 literals → `radius.lg`/`radius.sm`); Sign out button de-pilled + sentence case. Card-per-tool structure kept (each is a genuinely self-contained functional unit, not just a text grouping) — a deeper layout rework wasn't in this phase's scope. |
| Profile | `app/(app)/profile.tsx`, `components/forms/ProfileFormView.tsx`, `components/forms/useProfileForm.ts`, `components/cards/profile-summary-card.tsx` | Done | Grouped label/value rows (Personal appearance / Measurements / Style preferences / Regional preferences); gender, warm-weather bottoms, and temperature unit moved off `SegmentedControl` onto the same picker-row pattern as the other short-value fields. `floatingBack` → `backButton` fixes the reported content-overlap bug. View-mode screen's Account/How-it-works boxed cards removed — merged into one plain row list in `ProfileSummaryCard`. Stale "saved to the Vesture backend" copy corrected to reflect on-device storage. |
| Onboarding | `app/OnboardingScreen.tsx` + step components | Not started | |
| Selfie review | `app/SelfieReviewScreen.tsx` | Not started | |
| Profile/menu sheet (was "More") | `components/profile/profile-menu-sheet.tsx` | Done | Replaces the More tab — now opened from Home's header button, not a tab. Gained a Profile row; rows restyled from boxed cards to a plain hairline-divided list (Swiss Editorial Refinement Pass, Phase 2). |
| Create sheet | `components/create/CreateSheet.tsx` | Done | New global action replacing the More tab slot — see `DESIGN.md`'s Navigation architecture section. |
| Auth screens | `app/auth/*` | In progress | Welcome screen: replaced the oversized (75%-of-screen-width) old gold crest logo with the Wordmark; removed uppercase+tracking from every button label app-wide (welcome/sign-in/sign-up/forgot-password) in favor of sentence case. Form field layout/typography not otherwise reviewed. Confirmed on-device via simulator (`docs/design-baseline/auth-screen-wordmark.png`). |
| Tab bar / root layout / splash | `app/(app)/_layout.tsx` | Done | Splash-to-Home shrink transition rebuilt around the Wordmark (interpolates fontSize + vertical center instead of an image rect's width/height/x/y — simpler, no aspect-ratio/letterboxing concern since both endpoints share one horizontal center). Native OS splash image replaced (generated `assets/images/splash-wordmark.png`, Helvetica Neue Medium, sized to match the live Wordmark at the same point size). `app.json`'s shadowed/stale duplicate splash config updated too for consistency. Tabs reordered to Home/Week/Create/Looks/Closet (Swiss Editorial Refinement Pass, Phase 2); tab labels dropped uppercase+tracking. |

## Swiss Editorial Refinement Pass (in progress)

A second, more aggressive pass beyond Phase A–D above — same monochromatic foundation, but moving away from pill controls/oversized cards toward crisper Swiss-modern geometry, a central Create action replacing the More tab, and a simplified Home/Week/Profile. See `DESIGN.md`'s Radius table and "Button and control labels" section for the rules this pass introduced.

| Phase | Scope | Status |
|---|---|---|
| 1 — Foundation | `radius` token rewrite (sm=6/md=8/lg=16/pill=999, no xl); `PrimaryButton`/`ActionPill`/`SegmentedControl`/`TextInput`/`ImagePickerField` migrated onto it; uppercase/letter-spacing removed from buttons and segmented controls; `SegmentedControl` gained a `displayLabels` prop (wired for `summerBottomPreference`→"Trousers"/"Shorts OK", `temperatureUnit`→"°C"/"°F"); "Take photo"→"Camera" renamed everywhere (fixes the 3-pill-row wrap in the headshot field); headshot `contentPosition="top"` added to `ImagePickerField`, Haircut Planner, and `ProfileSummaryCard` so a cover crop never cuts off the face; `SourcePickerSheet` radius/eyebrow cleanup. | Done |
| 2 — Navigation | Central Create tab/sheet (Style a piece / Build from closet / Ask a stylist), relocates More's destinations into Home's header menu (`components/profile/profile-menu-sheet.tsx`, replacing `components/more/more-bottom-sheet.tsx`). | Done |
| 3 — Week | Compact calendar row layout. | Done |
| 4 — Home | Remove promo cards, inline weather, restructure hero surroundings. | Done |
| 5 — Profile/Settings | Grouped label/value rows, `floatingBack`→`backButton` fix. | Done |
| 6 — App-wide audit | Sweep remaining screens for the same radius/label/crop/overlap issues; final screenshots. | In progress | Fixed: every standalone-uppercase-eyebrow-as-heading instance found via a full-app grep (trip packing-group headers, outfit framework/piece-list group headers, `SwapOutfitChooserSheet` title — same pattern as the earlier `SourcePickerSheet` fix, plus "Build My Travel Wardrobe"/"Packing List"/toast-action/Retry-button labels); all `floatingBack` call sites audited and confirmed consistent (Profile was the one real mismatch, already fixed in Phase 5); dark-mode color safety spot-checked on every file this pass touched (no hardcoded hex/rgba outside the intentional white-on-photo hero overlay text). Deferred, not claimed done: an exhaustive per-file re-check of every remaining `borderRadius: 999` literal across ~60 files (most are legitimate pills/chips/avatars; the shared primitives are fixed and cover most screens by composition); `WardrobeScoreScreen` (has its own separately-tracked rebuild); final before/after screenshot set; Dynamic Type/VoiceOver pass on the new Create sheet, profile menu, and redesigned Profile/Week rows. |

## Switzer Typography + Swiss Vermilion migration (in progress)

Replaces the native system font everywhere with Switzer (Fontshare, FFL v2.0 — `assets/fonts/switzer/`), bundled as 6 static weights (Light/Regular/Italic/Medium/Semibold/Bold) via the `expo-font` config plugin (native rebuild required, not OTA). `constants/theme.ts`'s `fontFamilies` are the verified real PostScript names; the legacy `theme.fonts.sans`/`sansMedium`/`serif` triad is repointed at Regular/Semibold/Light respectively, which matched ~170 existing call sites' established `fontWeight` pairing with zero other edits needed. `components/ui/app-text.tsx`'s variant table rewritten to the new semantic role spec (`editorialDisplay`/`pageTitle`/`sectionHeading`/`subheading`/`itemTitle`/`body`/`secondaryBody`/`metadata`/`link`/`eyebrow`), with the old variant names (`hero`, `heroSmall`, etc.) kept as aliases — no call-site rename needed. Fixed: ~7 dynamic active/selected `fontWeight`-toggle call sites (now toggle `fontFamily` instead, since custom fonts don't synthesize weight), all `fontStyle: 'italic'` usages (now the real `Switzer-Italic` file), two stale `AvenirNext-DemiBold` remnants (root Stack header, camera countdown timer), a dead `navTheme` export, and a true duplicate `FONTS` definition between `constants/theme.ts` and `constants/themes.ts` (now one source).

Alongside this, introduced **Swiss Vermilion** (`theme.colors.brandAccent`, `#C83B32`/`#D9534A` dark) as Vesture's one signature brand color — see `DESIGN.md`'s "Signature accent color" section for the full approved/prohibited list. Shipped: the wordmark's period (primary application) and today's date in the Week planner (one secondary application, evaluated and judged to genuinely help). Other suggested secondary applications (active filter underline, nav indicator, selection markers) are documented as approved-if-justified but deliberately not yet applied — each needs its own on-device visual judgment call, not a blanket rollout.

| Area | Status | Notes |
|---|---|---|
| Font registration (`app.config.ts`, `assets/fonts/switzer/`) | Done | Native rebuild required — see `CLAUDE.md`'s Deploy section. |
| Typography tokens (`constants/theme.ts`, `app-text.tsx`) | Done | Role table + legacy aliases; `typography.button`/`typography.navigation` added for the two non-`AppText` surfaces. |
| App-wide font-weight/italic correctness sweep | Done | See above — the ~170-call-site triad repoint plus the specific dynamic-toggle/italic/stale-remnant fixes. |
| Wordmark (Switzer + vermilion period) | Done | `components/ui/wordmark.tsx`; native splash PNG regenerated to match (`assets/images/splash-wordmark.png`). |
| Vermilion secondary applications | In progress | One shipped (Week today-date); others listed as candidates, not applied — see `DESIGN.md`. |
| Full before/after screenshot set across every named screen | Not started | Deferred alongside Phase 6's same deferred item above. |
| Dynamic Type / VoiceOver pass specific to the new font | Not started | No font-specific accessibility regression expected (Switzer scales the same way system fonts do), but not separately re-verified on-device yet. |

## Motion, Loading & Progress system (in progress)

Introduces three branded, reusable loading primitives (`components/ui/vesture-orbit.tsx`, `vesture-signature.tsx`, `vesture-linear.tsx`) plus a skeleton-placeholder primitive (`components/ui/skeleton.tsx`), replacing bare `ActivityIndicator`s and a 27-entry joke-message array with the loading hierarchy and approved-language tables documented in `DESIGN.md`'s "Motion, Loading & Progress" section. Orbit is deliberately built from plain `View`s, not `react-native-svg` — the latter can't be transformed by this project's vitest setup, and Orbit lives inside widely-shared primitives (`PrimaryButton`, `ActionPill`) that tests render for real rather than always mocking (one existing test, `AnchorItemCard.test.tsx`, needed a new `vi.mock` for `vesture-orbit` as a result — same pattern every other SVG-based shared component, e.g. `AppIcon`, already required).

| Area | Status | Notes |
|---|---|---|
| Core components (Orbit/Signature/Linear/Skeleton) | Done | See `DESIGN.md` for the full spec (sizes, timing, easing). |
| `LoadingState` rewrite | Done | Standard Orbit + concise message, or `VestureLinear` when real progress is known; the old rotating-joke-message array (`extendedFashionLoadingMessages`) is deleted, not just unused. |
| `GeneratedSketchPanel` — the outfit-generation experience | Done | Large mode: canvas-preserving Large Orbit + heading + optional subtext composition, replacing a generic bordered loading card. Compact mode: Orbit only (no text, matches "Orbit within the frame" for garment/paired-item sketches). Both `GeneratedSketchPanel` and `RemoteImagePanel` migrated from RN's bundled `Image` to `expo-image` specifically for the ~250ms ready-image crossfade. |
| `PrimaryButton`/`ActionPill` button-processing states | Done (capability); partial (adoption) | Both gained/kept a `loading` prop showing a small monochromatic Orbit without resizing the button, auto-setting `disabled` + `accessibilityState.busy`. Wired into 2 high-traffic submits (Profile save, Create-Look review) as the demonstrated pattern; the many other existing `disabled` + label-text-swap buttons across the app are left as they are (a safe, still-valid pattern) rather than mass-migrated. |
| Closet loading → skeleton grid | Done | Replaced a hand-rolled sliding bar in `ClosetScreenView.tsx`; the now-dead `useClosetAnimations` hook was deleted. |
| Looks/Lookbook loading → skeleton cards | Done | `LooksFavouritesTab`/`LooksHistoryTab`'s initial load. |
| Stylist / Wardrobe analysis / Travel wardrobe generation loading | Done | `StylistChooserModalView`, `WardrobeScoreScreen`, `TripModeScreen`, `TripAnchorsScreen` — swapped to Orbit + contextual copy. |
| Loading-language sweep | Partial | Fixed every call site that passed the joke-message array or an otherwise-rotating message list, plus the explicitly-named operations' default copy. Not an exhaustive pass over all ~35 files that still use a bare `ActivityIndicator` (auth screens' own buttons, several closet/haircut/trip modals) — those keep working, just not yet re-skinned to Orbit. |
| Final on-device visual validation (light/dark, Reduce Motion, slow network, cancellation, repeated requests) | Not started | Deferred alongside the same item for the two prior design passes. |

## Application-wide Motion & Interaction transformation (in progress)

No live device profiler (Flipper/Instruments) is available in this environment — the audit below is code-level (reading actual navigation/animation/list configuration), not measured frame data. Treat findings as high-confidence based on known React Native/React Navigation behavior, not as profiled numbers.

**Phase A — Audit findings**: (1) the root `Stack`'s `screenOptions` defaulted `animation: 'fade'` for every push-type screen (create-look, results, tier detail, check-piece, all trip screens, etc.) — a crossfade doesn't carry the "going deeper" spatial feeling a native slide does, and visibly fights the native interactive swipe-back gesture, which is tuned against the slide transition. This is almost certainly the single biggest contributor to "abrupt/disconnected" navigation. (2) Widespread static-style `Pressable`s with zero press feedback on controls (ClosetGridItem — the single most-touched control in the app — PrimaryButton, ActionPill, Home's hero action buttons, Week's day rows). (3) Closet's `FlatList`/`SectionList` virtualization (`windowSize`/`maxToRenderPerBatch`/`initialNumToRender`/platform-scoped `removeClippedSubviews`) was already well-tuned — not a finding. (4) Home's outfit carousel only prefetched the first candidate's image, not the others, so swiping to "Another look" could show a visible pop-in.

**Phase B — Shared foundations**: `constants/theme.ts`'s `motion` object (durations, spring configs, press-feedback values, swipe-commit threshold) and `components/ui/pressable-scale.tsx`'s `PressableScale` (standardized opacity+scale touch feedback, Reduce-Motion-aware, native-thread-driven). The root Stack's navigation `animation` default fixed from `'fade'` to `'default'`. Home's carousel now prefetches every alternative look's image in the background.

**Phase C — Flagship experiences**: `PressableScale` wired into `PrimaryButton`, `ActionPill`, `OptionalItemRow`, `ClosetGridItem`, Home's "Wear this"/secondary-action buttons, and `WeekDayCard`'s day rows. `hapticSaveSuccess` added to Home's "Wear this" (confirming today's outfit — explicitly named in the brief as a haptic moment).

| Area | Status | Notes |
|---|---|---|
| Navigation transition default (`app/_layout.tsx`) | Done | Root Stack's push/pop now native (`'default'`); deliberate per-screen overrides (splash/auth handoff, camera-capture's bottom-sheet presentation) left untouched. The auth sub-stack's own `animation: 'fade'` (a lateral sign-in/sign-up switcher, not a hierarchical push) was left as-is — lower confidence this is the complained-about issue, and recently/deliberately tuned. |
| Vesture Motion tokens | Done | `constants/theme.ts`'s `motion` object. |
| `PressableScale` primitive | Done (component); partial (adoption) | Wired into the highest-traffic controls listed above. The many other existing `Pressable`s throughout the app (Travel Planner, Settings, Trip screens, secondary modal actions) are NOT mass-converted — same "fix the primitive + demonstrate on flagship surfaces + document the convention" approach as the rest of this migration. |
| Haptic feedback | Partial | One addition (Home's "Wear this"). The existing `lib/haptics.ts` vocabulary (swipe-like/discard, thumbs, save, delete, undo) was already reasonably complete and is not otherwise touched. |
| Home carousel image prefetch | Done | `useHomeData.ts`'s `resolveHomeOutfit`. |
| Shared-element transitions (Closet->detail, Lookbook->detail, Home->detail, Week->detail, thumbnail->full image) | Not attempted — by design | Per the brief's own explicit fallback guidance: `react-native-shared-element`-style libraries are fragile/poorly maintained against this stack, so continuity instead comes from a real `expo-image` crossfade + prefetching (already true for `GeneratedSketchPanel`/`RemoteImagePanel` from the prior Motion/Loading pass, now extended to Home's carousel) + the native push transition fixed above. |
| Live performance profiling (dropped frames, re-render counts, JS-thread blocking) | Not done | No profiler tooling available in this environment; the audit above is code-level only. |
| Phase D — app-wide extension (Travel Planner, Week beyond the day row, Settings, remaining secondary screens/forms) | Not started | |
| Phase E — final on-device interaction review, before/after recordings, production-equivalent build validation | Not started | |

## Immersive Outfit Viewer — "The Craft Pass 01" (in progress)

No live device profiler/simulator is available in this environment — gesture tuning (pinch/pan thresholds, swipe-commit distances) is reasoned from the code and from `react-native-gesture-handler`/`react-native-reanimated`'s documented behavior, not from measured on-device frame data. `npx tsc --noEmit` and `npx vitest run` are green on both the frontend and backend; a production-equivalent on-device pass (per the brief's own validation section) is the recommended next check once this ships.

| Area | Status | Notes |
|---|---|---|
| Core viewer (`ImmersiveOutfitViewer`, `ZoomableImage`, `ImmersiveViewerDetailSheet`, `ImmersiveViewerProvider`) | Done | `components/ui/immersive-outfit-viewer.tsx`, `components/ui/zoomable-image.tsx`, `components/ui/immersive-viewer-detail-sheet.tsx`, `contexts/immersive-viewer-context.tsx`, mounted once at the root (`app/_layout.tsx`). |
| Entry seam (`GeneratedSketchPanel`/`RemoteImagePanel`'s `onPressImage`) | Done | Additive-only — every existing call site that doesn't pass it is visually/behaviorally unchanged. |
| Results screens (`app/results/[requestId].tsx`, `MultiLookResults.tsx`) | Done | Swipe across every ready tier/variant on screen; actions = Save/Add to week/Second opinion (the screen's own existing handlers). |
| Tier Detail (`look-tier-detail-card.tsx`) | Done | Single look; this screen has no save/week handlers to expose, so no actions — info only. |
| Trip Results (`trip-day-card.tsx`) | Partial | Single look per day, not a swipe across the whole trip (would need `TripResultsScreen.tsx` to own the collection the way the Results screens do) — deferred. Actions: Swap outfit, Redo sketch. |
| Week planner (`WeekDayCard.tsx`) | Done | Single look for a planned day; thumbnail nested inside the row's own `PressableScale`→tier-detail `Link` — the panel's wrapping Pressable stops propagation so both work independently. No actions (the row's existing Save/Remove buttons already cover that). |
| Home (`HomeScreen.tsx`) | Done | Planned state (single look) and carousel state (swipe across every candidate, synced back to the hero's own carousel position/index on close). Action: Wear this. The placeholder state's stock default photo is deliberately NOT wired — it isn't the user's own outfit. |
| Looks/Lookbook (Favourites + History tabs) | Done | `outfit-result-card.tsx` split into an independently-tappable image region (opens viewer) and a separate title-block region (still navigates to tier detail, as before) — a sibling split rather than nested-Pressable+stopPropagation, since there was no existing outer gesture to preserve. Both tabs build one swipeable collection across every currently-filtered card. Favourites exposes "Remove from favourites" as a destructive sheet action; History does not expose remove (its own list row already has a delete affordance outside the image). |
| Stylist recommendations | N/A | Confirmed via code read — `StylistOpinionResultView.tsx` shows only a stylist avatar photo and text commentary, no outfit illustration. Nothing to wire. |
| Purchase evaluations | Not reviewed this pass | `ClosetFitCheckScreen.tsx` shows `report.imageUrl` — not yet determined whether that's a complete outfit illustration or a single-garment photo; deferred rather than guessed. |
| True shared-element transition | Not attempted — by design | Same reasoning as the Motion & Interaction pass's own shared-element decision (see above): no shared-element library is installed, and the brief's own fallback explicitly sanctions a "polished native transition or coordinated crossfade" when reliability is the priority. Implemented instead: a coordinated fade+scale entrance/exit. |
| Chrome-level favourite toggle | Partial — by design | Most "save" actions in this app are one-way (no un-save control on the card itself), so a bidirectional heart/bookmark toggle in the viewer's chrome would misrepresent them; "Save outfit"/"Remove from favourites" are exposed as sheet actions instead wherever the underlying screen has a real handler for them. |
| On-device visual/gesture validation (pinch feel, swipe thresholds, light/dark canvas, Reduce Motion, VoiceOver focus order) | Not done | No simulator/device access in this environment — code-level implementation + review only. |

## Known cross-cutting items

- **Wordmark**: done — `components/ui/wordmark.tsx`, a typographic component (Switzer Medium, vermilion period), replacing the old gold crest `logo.png` everywhere in JS (Home header, BrandSplash, the shrink-transition overlay, the Auth welcome screen). The one place it can't reach is the native OS launch screen, which still needs a static image — regenerated for Switzer + vermilion via a one-off PIL script (`assets/images/splash-wordmark.png`), not blocked on an exported asset from the user.
- **Headshot upload / identity-preserving generation (Tier 2)**: tracked separately — imagery work, not blocked on the rest of this visual migration, per the brief's own instruction.
- **Outfit sketch head-to-body proportion**: open issue, next lever is `outfitSketchModel` (`gpt-image-2.6-flare` vs `sunburst`), not further prompt tuning. See `DESIGN.md`.

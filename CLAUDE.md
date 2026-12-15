# Vesture — Working Reference

> This file is the single source of truth. `AGENTS.md` is a symlink to it so Claude Code and Codex both load the same content.

## Design

**`DESIGN.md`** is the single source of truth for Vesture's visual and interaction language — the Swiss Editorial design system (grid discipline, monochromatic chrome, immersive photography, Switzer typography, no default cards). It is a specification, not a suggestion: **every new screen, component, or modification to an existing one must comply with it** — grid/margins, typographic hierarchy, vertical rhythm, surface rules (card vs. no card), image composition, and the color/radius/typography tokens. Read it in full before touching any UI code, design tokens (`constants/theme.ts`/`constants/themes.ts`), or AI sketch-generation prompts (`domain/ai-prompts/sketch-style-preamble.ts`, `domain/ai-prompts/closet-item-sketch.prompts.ts`).

`docs/design-migration-tracker.md` is the per-screen status record for the ongoing migration to this system — update a screen's row in the same change that migrates it.

**Typography is centralized, not ad hoc.** All custom text goes through `components/ui/app-text.tsx`'s `AppText` variants (or, for the two non-`AppText` surfaces, `constants/theme.ts`'s `typography.button`/`typography.navigation`) — see `DESIGN.md`'s Typography section for the full role table. Never write a raw `fontFamily: 'Switzer-...'` string literal, never pair a Switzer family with a `fontWeight` or `fontStyle: 'italic'` override (weight/italics are separate font files — see `constants/theme.ts`'s `fontFamilies`, never synthesized), and never invent a new one-off font size when an existing role is a close enough fit. A new size/weight/line-height combination is a deliberate addition to the role table in `app-text.tsx`, not a local override.

**Interaction and navigation motion go through Vesture Motion.** Never invent a bespoke animation duration, easing curve, or spring config at a call site — use `constants/theme.ts`'s `motion` object (durations, spring configs, press-feedback values, the swipe-commit threshold) per `DESIGN.md`'s "Vesture Motion & Interaction" section. Every interactive control gets touch feedback via `components/ui/pressable-scale.tsx`'s `PressableScale`, not a plain `Pressable` with a static style object. The root `Stack`'s navigation `animation` defaults to the native platform transition (`'default'`) for hierarchical push/pop — only override it for a specific, documented reason (a splash/auth handoff, a bottom-sheet-style presentation), never to make a transition "nicer." Don't reach for a shared-element-transition library (e.g. `react-native-shared-element`) — it's fragile against this stack; use a real `expo-image` crossfade + prefetching the likely-next image instead, per the same DESIGN.md section.

**Loading and motion are centralized too.** Never reach for a bare `ActivityIndicator` or invent a new spinner/progress treatment — use `VestureOrbit` (small/standard/large — see `DESIGN.md`'s "Motion, Loading & Progress" section for which size/context), `VestureLinear` (real progress or indeterminate, never a fabricated percentage), `VestureSignature` (app-initialization only, via `BrandSplash`, which deliberately takes no message prop: static lettering plus a pulsing period, no copy, and never rotating lines), or `SkeletonBlock`/`SkeletonOutfitCards` (image-led list/grid content) depending on the operation per the loading-hierarchy table. Loading copy is concise, present-tense, ends in a period, and never rotates through unrelated messages — see the same section's approved-language table before writing a new loading string. The one sanctioned exception is **Sartorial Wit** (`components/ui/sartorial-wit.tsx`, timer owned solely by `hooks/use-sartorial-wit.ts`, library in `lib/sartorial-wit.ts`): a decorative quotation rotating every 7 s under the real status line, inside the full-screen generation loader only — exactly **one rotating instance** in the app, bounded by the loader unmounting the moment the first recommendation is ready, aria-hidden so VoiceOver never announces it. Never mount a second rotator (illustration placeholders take at most one static quotation, no timer), never put wit in the generic `LoadingState`, and never let it delay or replace real status.

**One canonical generation presentation.** Every full-screen generation wait renders `components/ui/generation-loader.tsx`'s `GenerationLoader` (single `status` line built by `lib/generation-status-line.ts`'s `buildGenerationStatusLine` for looks, or one equivalent line for trip days) — never a bespoke `LoadingState` gate. The five gates are `GenerateOutfitsScreen` (loading + variations-loading), `MultiLookResults` (initial gate), `app/results/[requestId]` (initial gate), `TripResultsScreen` (initial load), and `TripDayVariantsScreen` (variants wait). A new full-screen generation entry point renders `GenerationLoader` or documents itself as a legitimate exception in `app/__tests__/generation-experience-canonical.test.ts`, which fails if a gate regresses. The shared lifecycle contract (progressive delivery, independent illustrations, partial-result preservation, real cancellation via `AbortController` / trip stop flag, targeted retry, duplicate-paid-request prevention, visualization contract, collection-scope enforcement) is in DESIGN.md's "One shared generation lifecycle" — the controllers stay separate because the operations are different; do not build a universal generation engine.

**A single-item sketch's detail/full view never uses `cover`.** The item detail sheet, a purchase-evaluation hero image, a save-to-closet preview, a fragrance bottle's detail view — anywhere a single item's full silhouette is the point — always use `contentFit="contain"`, letting the container's own backdrop color fill any letterbox, per `DESIGN.md`'s "Image composition and cropping" section. `cover` stays correct for grid thumbnails and full-bleed *outfit* imagery (a figure, not a single product), but never for a single item's own detail view — a mismatched container aspect ratio there silently crops real content (handles, soles, collars), not just backdrop. The generation side has its own matching guardrail: `domain/ai-prompts/closet-item-sketch.prompts.ts`'s composition rules. (A backend-only edge-clipping heuristic using `sharp`, a native Node module, used to run a bounded one-retry check on the now-removed backend path; there is no on-device equivalent today — a known, accepted gap, not a TODO.)

**A complete outfit illustration opens through the Immersive Outfit Viewer, not a one-off lightbox.** `GeneratedSketchPanel`/`RemoteImagePanel`'s `onPressImage` prop is the entry seam; `useImmersiveViewer()` (`contexts/immersive-viewer-context.tsx`) is how a screen opens it — see `DESIGN.md`'s "Immersive Outfit Viewer" section for the full safe-area/layout/gesture/chrome/detail-sheet contract. Never build a second full-screen image viewer for a new screen; wire the existing one in, and improve it in place if it's missing something a screen needs. Two rules worth calling out explicitly because they were real regressions once: (1) the viewer is presented through a core React Native `Modal`, which opens its own native window on iOS — any safe-area-aware chrome inside it needs its OWN nested `<SafeAreaProvider>` (already there; don't remove it), since `useSafeAreaInsets()` called from inside a `Modal` that only inherits the app's outer provider via React context (not the native view hierarchy that library actually measures from) cannot be trusted to return real insets. (2) No blurred/gradient background behind the illustration — a single flat `theme.colors.viewerCanvas` fill only; if the canvas needs a smarter per-image color later, that has to be sampled server-side at generation time (where there's real pixel access), never attempted client-side.

**An outfit's pieces and stylist rationale render through "The Anatomy of a Look," not a bespoke per-screen layout.** `components/outfit-anatomy/PiecesGrid` + `StylistsNote` (data shaped by `lib/outfit-anatomy.ts`'s `buildAnatomyPieces()` from the same `LabeledPiece[]` every outfit surface already computes) are the single shared presentation — see `DESIGN.md`'s "The Anatomy of a Look" section for the full grid/ownership/anchor/stylist-note contract. Never build a new piece-list or stylist-rationale rendering for a screen; convert its existing `LabeledPiece[]` and use these components, extending them if a real screen need isn't covered. Before concluding a screen has "nothing to convert," check for a SEPARATE piece-list elsewhere on that same screen (not just its main recommendation card) — Tier Detail's own "Check recommended pieces" section was missed this way once already, caught only via live on-device testing, not code review. Ownership (`isOwned`) is only ever derived from a real matched `ClosetItem` — never inferred from a name or visual similarity, and `ClosetItem` has no availability/care-status field today, so don't invent one without a real schema change first.

**A garment tile's image is resolved through a strict, deterministic hierarchy — never AI generation.** Real wardrobe photo/sketch (direct reference, closet-match, or a closet-sourced anchor) first; a monochrome category illustration otherwise (`components/outfit-anatomy/GarmentCategoryIllustration.tsx`, keyed by `lib/garment-illustration.ts`'s `resolveGarmentIllustrationKey()` — reuses the closet-matching engine's own garment-group taxonomy rather than a second classification system; see Hugeicons note below for where the illustrations themselves come from). There is no third tier. Opening, scrolling, or revisiting an outfit's detail view must never trigger an image-generation request for an individual suggested garment — this is a permanent constraint, not a one-time fix: before adding anything to the Anatomy-of-a-Look rendering path, check it doesn't call a generation endpoint on render/mount. Keep garment *role* (anchor/"Starting piece" — independent of ownership; a closet-sourced anchor is both), *ownership*, *how* it's owned (direct reference vs. fuzzy closet-match — captioned "In your closet" vs. "Best closet match," never worded the same, shown on every non-anchor tile unconditionally), and *match availability* ("No closet match") as independent, textually-distinct dimensions — never collapse them into one badge or color signal, and never a separate checkmark badge duplicating what the caption already says. The original AI recommendation text is always preserved as the piece's primary description, distinct from whatever real wardrobe item its image/brand comes from — a closet match is a suggested way to recreate the look, never a silent substitution into the underlying recommendation. The grid is two columns, always (not conditional on piece count) — full garment names and large enough imagery matter more than fitting a third column. **Build the two-column layout as explicit paired rows (two `flex: 1` cells sharing a row, a `gap` between them), never a single `flexWrap: 'wrap'` container of percentage-width (`flexBasis: '48.5%'`-style) tiles** — a wrapping row plus a main-axis `gap` silently overflows once the gap is added on top of two ~48.5%-wide tiles, which pushed every second tile onto its own row in a real, on-device-reported regression (each tile rendered at correct width, but always alone, with the other half of the screen empty). An odd final piece gets an invisible `flex: 1` spacer in its row's empty cell rather than stretching full-width or needing a row of its own.

**Vesture's Swiss Editorial discipline extends to its writing, not only its layout — see DESIGN.md's "Editorial Copywriting" section.** Say less; delete a heading or sentence that doesn't change what the user does next (a self-explanatory button doesn't need a heading and a supporting sentence above it); don't repeat a value already shown once elsewhere on the same screen; sentence case everywhere outside the one restricted `eyebrow` role; prefer short natural phrases over clinical ones ("Not for me," not "Hate it"). Garment display names in "The pieces." grid are shortened deterministically (`lib/garment-display-name.ts`) — never via a second AI call, and the full original description always stays intact in the underlying data and in the piece's own detail view. Apply this scrutiny to new screens/controls going forward; it isn't a mandate to retrofit every existing screen at once.

**Validate in proportion to risk, not by default simulator screenshotting.** A routine styling/copy/token change needs tsc + tests + a code-diff review, not a simulator pass. A new screen, navigation change, or image-presentation change warrants targeted verification of the specific risk, not an exhaustive screenshot sweep of every affected screen. Reserve full on-device/simulator visual certification for genuinely high-risk work — gesture-driven interactions, safe-area/Dynamic-Island layout, image-clipping regressions, major navigation changes. State plainly which of these you actually did for a given change — never claim visual verification that didn't happen.

**There is one canonical Outfit Details presentation — `LookResultCardView` — used by every creation method, including Tier Detail.** Results, Style a piece, Build from closet, Ask a stylist, and Tier Detail (reached from Week's calendar) all render through this one component; a caller omits `onSave`/`onAddToWeek` when they don't apply to its context (an already-planned outfit has neither) rather than the screen building its own separate card/header/button system. Before adding a new outfit-viewing screen or "fixing" one that looks inconsistent, check whether it should just render `LookResultCardView` with the right props instead of patching its own bespoke layout — a prior pass missed exactly this for Tier Detail (it kept `LookTierDetailCard`'s own rounded card, pill buttons, and row-list pieces section for a full pass after the rest of the app had moved on), caught only by the user testing the live app. No enclosing card around the illustration/title; buttons use `radius.sm` (6pt), never a 999pt pill, except the few explicitly-exempted circular affordances (Create action, avatars, a small accordion chevron toggle). The screen's own header shows a short, deterministic editorial title (`lib/outfit-utils.ts`'s `buildEditorialOutfitTitle`) plus one metadata line (tier + any caller-supplied `metadataTags`) — never the tier label repeated again as a separate eyebrow or in that screen's own nav header; `ScreenHeader`'s `title` prop is optional for exactly this reason (a minimal back-only header where the body already states its own title/context — see Tier Detail's call site).

**Hugeicons Free (Stroke Rounded) is the preferred source for any new icon, going forward** — see `DESIGN.md`'s "Iconography" section. `components/ui/app-icon.tsx`'s existing Streamline set stays as-is for now (a full migration wasn't attempted); add a brand-new general-purpose icon from Hugeicons instead of Streamline so the set converges over time. Never add an icon-library npm dependency — embed hand-picked path data directly (see `GarmentCategoryIllustration.tsx`), and record the required MIT attribution in `docs/licenses/THIRD_PARTY_ICON_LICENSES.md`, not as a scattered comment.

**Individual garment verification ("Check my piece" / photograph-a-garment-and-ask-AI-if-it-matches) has been permanently removed from Vesture.** Do not reintroduce it, its route, or a lookalike without a real, separate product decision to bring the feature back. This was a deliberate feature-simplification choice, not a bug — the shared camera/photo-library/AI-analysis/closet-matching infrastructure it used for other features (headshot upload, wardrobe item photography, product imports, purchase evaluation, the full outfit selfie review) is unaffected and still fully supported.

**The Immersive Outfit Viewer and the canonical Outfit Details screen are two complementary views of the same outfit, and must always be reachable from each other.** Any screen whose illustration opens the Immersive Outfit Viewer (via `GeneratedSketchPanel`/`RemoteImagePanel`'s `onPressImage`) passes `useImmersiveViewer().open()` one of two signals per look, never neither: `openedFromLookIds` (an array of look ids) when the calling screen ALREADY renders that look's full canonical Outfit Details inline (Results, Tier Detail, a Travel Planner day card) — the viewer's "Outfit details" action then just dismisses, revealing the real screen already behind it — or a `detailHref` on the `ImmersiveViewerLook` itself when the calling screen shows only a thumbnail with no inline breakdown (Home, Week, Looks/Lookbook) — the viewer then navigates there, reusing the exact same href the screen's own thumbnail/title link already builds, never a second parallel route-building path. `lib/immersive-viewer-navigation.ts`'s `resolveOutfitDetailsDestination` is the one place this decision is made; don't reimplement it inline at a call site. A new outfit-viewing entry point that opens the Immersive Viewer without wiring one of these two signals is incomplete — Tier Detail went a full pass without `onViewImage` wired at all before this was caught, and the viewer's own sheet used to duplicate the full garment grid inline (two disconnected "see the pieces" experiences) before this rule existed.

**A saved profile headshot is a real identity-reference image, and must actually reach EVERY outfit-generation pipeline — never assume storing/displaying a photo means a downstream AI call can see it.** All generation is on-device (`lib/outfits-ai/`/`lib/closet-ai/`/`lib/trips-ai/`, the only implementation since the backend's removal) and resolves the headshot from the local profile row's `headshotImagePath`, via `localImageToDataUrl`/`imageUriFor`, into a `data:` URI attached directly to the `generateImage` call. A fix that needs real image bytes (an identity or garment reference) has to be wired into the actual `generateImage` call site doing the work — verify this explicitly before assuming a fix "just works" because the prompt text changed. Historically (back when a backend fallback still existed) this was a real, confirmed gap: the two platforms resolved "what's the headshot" differently, and a fix to one didn't propagate to the other — trip-day sketches in particular went a full pass without ever resolving or attaching a headshot on either platform, discovered only by auditing every `generateImage` call site rather than trusting an earlier pass had covered them all. That specific cross-platform-drift risk is gone now that there's only one implementation, but the underlying lesson stands: tracing a fix from "the prompt text changed" to "every real call site that attaches image bytes was actually updated" is a step to repeat for any future identity/reference-image change, not an assumption to make from reading the generation code alone.

**A generic-appearance prompt fragment and a real identity-reference photo must never both be active in the same request — check for this specifically whenever a profile-derived description and a reference image coexist in one call.** `domain/closet/body-type-severity.ts`'s `buildSubjectRenderingBrief` emits a generic HEAD / FACE line ("…this is not a specific person's likeness…") whenever hair color or skin tone is on file — correct when there's no headshot, but it was being emitted unconditionally, directly contradicting the separate identity-reference instruction telling the model to match the real attached photo on the exact same call. This was a real, shipped bug that survived an earlier "fix the identity pipeline" pass, because that pass verified the photo reached the request and stopped there — it never checked whether something ELSE in the same prompt was working against it. Fixed via a `hasIdentityReference` flag on `SubjectRenderingInput` that suppresses the SKIN TONE/HEAD-FACE lines (face/complexion are the photo's job once one exists) while leaving physique/height/proportion guidance untouched (those come from real measurements regardless). A prompt-text contradiction like this is just as real a personalization bug as a missing reference image — don't stop auditing an identity pipeline at "does the image reach the API." Phase 03 (Dec 2026) closed the remaining contradictions of the same class: the skin-tone negative branch in `buildNegativeInstruction` is now also gated on `hasIdentityReference` (D13 — the earlier fix suppressed the SKIN TONE / HEAD-FACE lines and the `negativePrompt` terms but not the `negativeInstruction` text); the headshot is stored as a relative key, never an absolute `file://` URI, and old absolute paths self-heal at read time via `imageUriFor` / `pathFromUri` (D16); and every active outfit-sketch workflow must satisfy the canonical visualization request contract (`domain/ai-prompts/visualization-contract.ts` — `validateVisualizationRequest` + `validateSketchPromptText`), which pins the identity/garment/composition separation and the flag↔attachment consistency across all three prompt builders. Request correctness is not visual fidelity: never mark likeness resolved because the code attaches a photograph.

**Reuse the existing `styleRefImageUrls` reference-image mechanism (both `openai-client.ts` implementations already support it) for any new identity- or garment-reference need — never reach for `/v1/images/edits` + `input_fidelity`.** That parameter combination caused a real generation failure against the configured model and was abandoned; don't reintroduce it. `styleRefImageUrls` moves a call onto the Responses-API `image_generation` tool path (a different, more expensive billing shape than plain text-to-image) — only populate it when a real reference image is actually available for that specific call, never unconditionally, and say so in the prompt text via `domain/ai-prompts/sketch-style-preamble.ts`'s shared `buildIdentityReferenceInstruction(hasIdentityReference)` (one canonical instruction, not a near-duplicate string per prompt file) so the model knows what the attached image governs rather than guessing. If a generation path resolves its profile/headshot through a resolve-once-per-app-session cache (an established, legitimate pattern for a value that must stay identical across one batch — see `closet-outfit-sketch-service.ts`), that cache's reset hook must actually be called from the profile-save success path, not just defined — a real, shipped bug had `resetSubjectBriefCache()` sitting unused, so a changed or newly-added headshot had no effect on generation until the app was force-quit and relaunched, with zero visible sign anything was stale.

**A vision-derived anti-drift/negative-constraint value is worthless if the code that computes it doesn't also thread it into the final generation prompt — always trace a value from where it's computed to every place it's actually used before trusting a "this should already handle it" assumption.** `resolveAnchorDescriptionForSketch` computed anti-drift terms (the specific wrong garment a sketch model tends to substitute) on every anchor-image generation, paid for in full, and they were silently dropped before reaching `buildTierSketchPrompt` — a real bug (a single-breasted jacket rendered double-breasted) that existed because nobody had traced the full path, not because the underlying vision call was wrong.

**The anchor garment's real construction/formality never moves to resolve a conflict with the requested style tier — only the complementary pieces do.** This is enforced independently at two stages on purpose: the stylist-recommendation prompts (`buildAnchorFormalityConflictRule`, `base-stylist-rules.ts`) and the sketch-rendering prompt (the anchor construction lock in `buildTierSketchPrompt`) each guard the same invariant at their own stage, rather than relying on just one to catch it. Smart-casual calibration (no necktie/full business dress unless explicitly requested, judged holistically rather than by any single piece) lives in the same shared rule file — add a new formality or fidelity rule there, not as a one-off string duplicated per prompt file.

**A generated-results screen leads with the result, not a summary of what the user just submitted — never reintroduce an introductory review card above the outfit.** Both Results screens had one (`ScreenHeader title="Outfit Results"`, a "Your Looks" heading, a "Styling directions built from the same starting piece" sentence, and an oversized rounded `LookRequestReviewCard` repeating the starting piece/item count/vibe/tier) — removed outright, not just restyled, since every one of those fields is already shown inside the result itself (the starting piece in "The pieces." grid, the tier beneath the outfit's own editorial title). A minimal back-only `ScreenHeader` directly followed by the `LookResultCard`(s) is the whole header now; a small "Look N of M" label is the only thing retained, and only when there's genuinely more than one alternative to distinguish. Applies to any future generated-results surface, not just these two screens.

**A garment-matching dimension that can completely change how an outfit looks (not just how closely it resembles one) deserves a hard guard, not just a scoring weight.** `lib/closet-match-scoring.ts`'s `scoreCategory` checks a small set of these before its normal category-group scoring runs — e.g. the neckline guard (turtleneck vs. crewneck/v-neck/zip-neck both sit in the same broad `knitwear` garment group, but look materially different; checked via `isTurtleneck`/`isOtherKnitNeckline` keyword pairs, hard-rejecting the pair with `score: 0` rather than letting category-group credit alone clear the match threshold), mirroring the pre-existing dress-shirt/tee guard. Add a new one the same way — a small, narrow keyword-pair check at the top of `scoreCategory`, not a change to the weights/threshold/taxonomy — when a real on-device report surfaces another such mismatch; don't widen this into a general construction-detail matcher (cap-toe vs. brogue, etc.) without equally reliable keyword signals on both the AI-generated piece text and real wardrobe item titles, since a false-negative guard (rejecting a genuinely good match) is its own regression.

**The viewer's pinch-to-zoom discovery hint (`components/ui/zoom-hint-overlay.tsx`) plays exactly once per viewer session, driven by the component's own mount lifecycle — never add a separate "has it played yet" flag.** `ImmersiveOutfitViewerBody` is unmounted and remounted fresh by the context on every `open()`/close, so a plain `useState` that flips true once after the entrance animation settles is already correct; a swipe between looks, a sheet toggle, or an ordinary re-render never remounts it, so none of them can replay the hint. It's a non-interactive, `pointerEvents="none"` overlay positioned at the illustration's display-box center (which IS its optical center under `contentFit="contain"` — no natural-image-dimension lookup needed) — never add touch handling to it, and always cancel it early (a shared `cancelHint`/`onGestureBegin` signal, already wired) rather than letting it play through a real gesture.

**`AppScreen`'s `floatingBack` and `ScreenHeader`'s `showBack` (or `AppScreen`'s own `backButton`) are mutually exclusive — never combine them on the same screen.** `floatingBack` is a scroll-triggered, absolutely-positioned pill meant ONLY for a screen with genuine full-bleed hero imagery and no other header; combined with an already-present permanent back chevron, it just overlaps scrolled content redundantly. This exact combination was found copy-pasted across seven screens in one pass — check for it specifically when auditing navigation on any screen you touch.

**Swiss Vermilion (`theme.colors.brandAccent`, `#C83B32`/`#D9534A` dark) is Vesture's one signature brand color** — see `DESIGN.md`'s "Signature accent color" section for the full approved/prohibited list. It is reserved for the wordmark's period and a short, deliberately-evaluated list of functional accents (today's date in Week, an active filter underline, a small selection marker) — never chrome, never a button fill, never a background/surface tint, and never reused for `danger`'s job (semantic errors) even though both are in the red family. Default to monochromatic; a new accent application needs a specific, visually-justified reason, not just "this spot could take color."

**Week's calendar row is three fixed horizontal regions (date, flexible content, imagery/action) — never a stack, and never debugged by resizing one child in isolation.** See `DESIGN.md`'s "Week — a disciplined editorial calendar" section for the full contract. A real on-device report once showed these rows stacking vertically instead of forming a row per day; static review of the row styles found no single, calculable defect the way the Anatomy-of-a-Look grid bug had, in EITHER day-card variant (AI-recommended or closet-only) — a full rebuild with simple, defensive layout code was tried first and the regression **recurred anyway**, still with no provable defect in the row styles themselves on a second independent trace. The actual change that followed removed the one structurally unusual thing left in the chain instead of trusting a third static read: `PressableScale` doesn't forward `style` to the `Pressable` it wraps, only to an inner `Animated.View` that also carries an interpolated opacity/transform for touch feedback — so a row's layout-critical flex styles and its touch-animation styles were sharing one style array on one animated node. `PressableScale` is now used here ONLY for the hairline-divider style; the actual three-column row is a separate, plain, non-animated `<View>` nested as its single child, with `gap` eliminated throughout in favor of explicit `marginRight`/`marginBottom` (ruling out a Yoga/`gap` discrepancy too). The four row/column style constants live in a dependency-free `components/cards/week-row-styles.ts` specifically so a regression test (`components/cards/__tests__/week-row-primitives.test.ts`) can pin `flexDirection: 'row'` and the absence of `gap` as literal values without needing a native layout engine — this is a safeguard against a repeat, not proof a particular prior pattern was the cause; this class of bug (code that reads correct but renders wrong on-device) gets a real native/Simulator check before being called done, not another round of pure source review. A planned day's destructive "remove" action lives inside a discreet ellipsis menu (`WeekDayActionsSheet`) alongside its other real actions (View outfit, Change outfit, Move to another day, Save to Looks) — never a large bare X icon sitting directly beneath the outfit again. Short editorial titles here reuse `buildEditorialOutfitTitle`, the same utility Outfit Results already uses — never a second title-shortening scheme. Pure date math (`getNextSevenDays`, `formatWeekRange`, etc.) lives in `lib/week-days.ts`, deliberately free of any import on `lib/db/client.ts` (which pulls in `expo-sqlite`, unusable under vitest) so it stays directly unit-testable — add new pure week-date logic there, not back into `lib/week-plan-storage.ts`.

**Wardrobe metadata (Add to Closet's review step, Closet Item Detail's view/edit) renders through one shared system — `WardrobePropertyList` (`components/closet/wardrobe/`), never a bespoke field list per screen.** See `DESIGN.md`'s "Wardrobe capture and detail" section for the full contract. Capture is item-first (capture → review → save), not form-first — the capture state is a plain list of rows (Library/Camera/Link/Enter manually, plus a real "Add a fragrance instead" row), never a cramped multi-pill row sharing one line (that exact shape — three `ActionPill`s forced into one row once a fourth needed to fit — is what produced a real label-wrap bug). Metadata groups into Essentials / Styling details / Personal details via `PropertyRow` (a label/value row, tap-to-open-`SelectionSheet` for enum fields, inline `TextInput` for free text) — never the old horizontally-scrolling pill-picker row, except color family, which stays a deliberate visual exception (restrained circular swatches, not a text row). Which Styling/Personal rows actually show for an item is category-aware via `wardrobe-field-groups.ts`'s `getWardrobeStylingFields`/`wardrobeItemHasPersonalFit`, which reuse the closet-matching engine's own garment-group taxonomy (`lib/closet-match-scoring.ts`'s `extractGarmentGroup`) rather than a second competing classifier — the same precedent `lib/garment-illustration.ts` already set. Both `SaveToClosetModalContainer` and `ClosetItemSheetView` present through RN's core `Modal` with a nested `SafeAreaProvider`/`SafeAreaView` inside it (the same fix already established for the Immersive Outfit Viewer) — `useSafeAreaInsets()` called from a component merely descended from the app's OUTER provider, but mounted inside a `Modal`'s own native window, cannot be trusted to return real insets for that presentation; this was a real, reported bug (content sliding under the Dynamic Island) before the fix, not a hypothetical. The Closet Item Detail hero image is pinch-and-zoomable via `ClosetItemImmersiveViewer`, which reuses `ZoomableImage` — the EXACT SAME gesture engine the Immersive Outfit Viewer already uses — rather than a second hand-rolled pinch/pan implementation.

**Build from closet renders through the canonical `LookResultCardView` (via `lib/closet-outfit-to-recommendation.ts`'s adapter), never a competing card/detail-screen pair, and its generation must deliver outfits progressively — never block on the whole batch.** See `DESIGN.md`'s "Build from closet — the editorial lookbook" section for the full contract. On-device generation (the only implementation since the backend's removal) once AWAITED every outfit's sketch before returning at all — the actual confirmed cause of a real "wait a long time before anything appears" report, caught back when a backend fallback existed and was already job/poll-based, highlighting the gap by contrast. When touching the generation path, verify it returns as soon as the text/structure is ready (`sketchStatus: 'pending'` per outfit) and resolves each sketch independently — never re-introduce a blocking `await` over the full batch. The styling recommendations themselves stay ONE combined AI call for all N outfits (deliberately — cheaper, and the text isn't the bottleneck); only the N illustrations are independently progressive. The adapter sets `closetItemIds` on every synthesized recommendation specifically because every piece in a closet-generated outfit is already a real, resolved `ClosetItem` by construction — this is what suppresses "Best closet match"/"No closet match" captions correctly for this flow (`isDirectWardrobeReference` downstream); never build a fuzzy-match path for data that's already guaranteed real. The shared `STYLE_PREAMBLE` (`domain/ai-prompts/sketch-style-preamble.ts`) governs single-subject-only composition for every outfit sketch (tier, trip, and closet alike) — a composition bug found in one is very likely present in all three, since they share this one prompt fragment; check it first before assuming a flow-specific cause.

**Garment eligibility for an outfit slot does not establish compatibility between the garments actually chosen — a real, reported bug (a short-sleeve knit polo rendered layered over a long-sleeve turtleneck in a Build-from-closet outfit) proved the existing prose rule against exactly this combination is not reliable enforcement on its own.** `domain/closet/outfit-compatibility.ts`'s `reconcileOutfitCompatibility` is the deterministic, no-LLM-call backstop: it flags a competing neck treatment (a closed-neck piece — turtleneck/mock-neck/roll-neck — stacked with a separately-collared piece) and redundant stacked knitwear (two sweaters as both the secondary top and the thermal layer), using real `ClosetItem` category data when available (`closet-taxonomy.ts`'s `resolveGarmentGroup`) and falling back to keyword text matching when it isn't (the AI-anchor pipeline — Style a piece / Build around this / Ask a Stylist / tier regeneration — has no structural slot concept at all). It drops a removable, non-fixed piece to resolve a conflict, or rejects the whole outfit/tier when neither conflicting piece is safe to drop (never an explicit starting/kept piece, never a structurally required slot) — reusing each pipeline's own existing "drop this one invalid outfit, keep delivering the rest of the batch" pattern rather than costing a second paid AI call or inventing a new one. Wired into every composition's own resolution stage, before any sketch/image call: `closet-outfit-resolution.ts`'s `resolveChoiceOutfits` (Build from closet, covering its variants too since both share this one function), `trips-closet-only.ts`'s `chooseFullClosetDay` plus `trip-day-generation-service.ts`'s day-variants swap, and `outfits-generation-service.ts`'s per-tier recommendation construction (both initial generation and regeneration) — a variant/swap flow re-validates the FULL resulting composition (kept pieces + the new choice), never the replacement in isolation. This is a separate, narrower concern from `visualization-contract.ts`'s `validateTorsoLayerCount` (a pure layer-*count* ceiling, reused as-is, now also wired into Build-from-closet's resolution alongside the trip path it was already covering) and from `lib/ai/visualization-contract-check.ts`'s `checkVisualizationRequest` (a deliberate warn-and-log-only identity/garment-flag consistency check with its own established rollout policy — never repurpose it into a hard gate for a different concern). `closet-taxonomy.ts`'s `TIER_SLOT_RULES` no longer marks watch/sunglasses `required: true` for any tier (they used to be, unconditionally — a literal code-level forcing function behind "every outfit gets sunglasses even for an indoor look," not just a prompt-wording issue); the same change automatically fixed an identical, independently-added watch/sunglasses backfill in `domain/outfits/closet-only-resolution.ts` (the Style-a-piece closetOnly path), since both read the same `requiredSlotsForTier`.

**Style a piece's Starting Pieces picker (`useStartingPieces`/`StartingPiecesSection`/`StartingPieceTile`/`StartingPieceDetailSheet`) is deliberately separate from the shared `useAnchorItemsForm`/`AnchorItemCard` that "Ask a Stylist" also depends on — never fold one into the other without first grepping every import site.** See `DESIGN.md`'s "Style a piece — the editorial brief" section for the full contract (image-first empty state and grid, one shared inspect/edit/replace/remove sheet, a describe-only draft that's discarded if closed empty — the fix for a real bug where the first "Starting Piece · Fixed" card rendered even on a completely untouched form). A styling brief's formality choice is remembered across sessions (`lib/app-settings-storage.ts`'s `lastStylingFormality`; closet-only is deliberately NOT remembered since Project Swiss Package 03 — decision D03 sets intent-specific defaults instead, see DESIGN.md's "Closet-only pairing") but only for a genuinely fresh brief — gate this explicitly (an explicit `rememberDefaults` flag computed from which route params are present), never infer "fresh" from the values themselves, since a swap or build-around-a-closet-piece entry already has its own deliberate route-driven values that must never be silently overridden. Today's outfit-generation model is additive (one outfit per selected formality tier), and the look-count picker only ever applies to a single-tier brief — before building anything that looks like a true tiers × looks-per-tier multiplier, re-read that section's "Number of looks" note on why the existing model was kept and made honest in the UI instead, not replaced (it would multiply paid image-generation requests).

**`AppScreen`'s optional `footer` prop pins content below the scroll area, inside the safe area, never scrolling with it — reach for it whenever a screen's primary action should stay reachable without scrolling to the bottom, rather than a one-off absolutely-positioned view.** The scroll view's own bottom padding grows automatically so content never renders underneath it. On a screen that opts into `avoidsKeyboard`, the footer also rises above the keyboard (via `KeyboardAvoidingView`); without that opt-in it stays put, so a screen with no text input can't inherit a phantom keyboard inset from a dismissing system sheet. Style a piece is the first caller (its dynamic "Create look(s)" button); a screen that needs this should use the shared prop, not reimplement it.

## Project

Vesture is an AI-powered personal style assistant. Users build a digital closet, generate outfit recommendations for occasions and weather, plan trip wardrobes day-by-day, receive second opinions from AI stylists, and plan a 7-day outfit calendar. **No server-side code** — every AI call (outfit generation, closet analysis, second opinions, trip outfits, sketch generation) runs on-device, using an OpenAI/Gemini API key the user supplies themselves in Settings (BYOK — single-user personal app, no shared-secret abuse concern; stored via `expo-secure-store`, `lib/ai/api-key-store.ts`). The backend (Express/Prisma/Render) that used to exist alongside this has been fully retired, not just deprioritized — see the "Retire the backend" commits for the full removal.

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Expo SDK, React Native, TypeScript, expo-router (file-based routing) |
| AI | OpenAI + Gemini, called directly from the device with a user-supplied key (outfit generation, closet analysis, second opinions, trip outfits, sketch generation via gpt-image-1-mini) |
| Auth | Supabase Auth (direct from device) |
| DB | On-device SQLite (`lib/db/`, drizzle-managed) — local-first, not Supabase |
| Storage | On-device disk (`expo-file-system`, `lib/images/local-image-store.ts`) — no cloud image storage |

## Deploy

- **Authoritative development lineage**: `development/local-first` (pushed to `origin`, Dec 2026 consolidation) is the one branch containing every accepted fix in order — recovery baseline, G0–G7 product refinements, G8 styling-quality fixes, and the reconciled Wardrobes-as-generation-input work. `main`/`dev` have deliberately NOT been moved onto it yet and stay as they were. Do not confuse this with **the currently owner-accepted production build**: that is still the `accepted-g0-g7-baseline` tag (Karim personally tested and accepted this exact binary on his physical iPhone) until a build cut from `development/local-first` itself is separately installed and accepted — a branch being "authoritative" for where new work lands is not the same claim as a specific binary being "accepted."
- `scripts/deploy-preflight.js` runs automatically ahead of both deploy scripts below (see "Release identifiers" subsection) — it rejects a build whose source isn't a descendant of `development/local-first` (override via `VESTURE_CANONICAL_BRANCH`), a dirty working tree, or a `version`/`buildNumber` pair already recorded in `RELEASE_LEDGER.json` against different code.
- **iOS (production)**: `npm run deploy` → the preflight guard, then `expo prebuild --clean -p ios`, then xcodebuild Release to the connected iPhone, installs as **Vesture** (`com.krispyk84.styleassistant`).
- **iOS (dev side-by-side)**: `npm run deploy:dev` → same pipeline with `APP_VARIANT=development`, installs as **Vesture Dev** (`com.krispyk84.styleassistant.dev`) alongside the production app, pointed at its own dev Supabase project (auth only).
- **CI**: `.github/workflows/ci.yml` runs frontend `tsc --noEmit` + the Vitest suite on every PR and every push to `main`/`dev` only — pushing `development/local-first` (or any other branch) triggers nothing. No deploy step — there is nothing to deploy server-side; an iOS build is always run manually via the scripts above.
- **Bundled fonts require a native rebuild, not just a JS update.** Switzer (`assets/fonts/switzer/`) is registered via the `expo-font` config plugin in `app.config.ts`, which embeds the font files into the native iOS bundle at `expo prebuild` time (`UIAppFonts`/Info.plist) — both `npm run deploy` and `npm run deploy:dev` already run `expo prebuild --clean` first, so a normal deploy picks up a font change automatically. Adding, removing, or swapping a bundled font file always needs one of these full native builds; there is no JS-only/OTA path for a font change.

### Dev variant config
`app.config.ts` swaps the bundle id, name, and URL scheme when `APP_VARIANT=development`:

| Field | Production | Development |
|---|---|---|
| `name` | Vesture | Vesture Dev |
| `ios.bundleIdentifier` | com.krispyk84.styleassistant | com.krispyk84.styleassistant.dev |
| `scheme` | styleassistant | styleassistantdev |
| Workspace generated by prebuild | `ios/Vesture.xcworkspace` | `ios/VestureDev.xcworkspace` |

Firebase + Apple Sign-In plugins are active in **both** variants. In the dev build, Firebase fails to initialize at runtime (the `.dev` bundle id doesn't match `GoogleService-Info.plist`'s configured bundle id) and logs a warning — accepted soft failure, no analytics in dev. Apple Sign-In may also fail at runtime until you register the `.dev` bundle id with the capability in the Apple Developer portal (`-allowProvisioningUpdates` in the build script tries to do this automatically).

`ios/` is gitignored — every deploy regenerates it via `expo prebuild --clean`. Both `deploy` and `deploy:dev` run prebuild, so the local `ios/` is always in the variant matching whichever script you ran last. Don't expect `ios/` to be a stable working tree.

The `extra.appVariant` value (`development` | `production`) is exposed via `expo-constants` for runtime labelling if you ever want a "DEV" badge on screen.

### plugins/with-modular-headers.js
Tiny custom Expo config plugin that injects `use_modular_headers!` into the generated Podfile. Required because @react-native-firebase pulls in Swift pods that depend on Objective-C pods without module maps — pod install fails as a static-library build without modular headers. The Firebase Expo plugin doesn't inject this itself. Plugin runs at every prebuild so the fix is automatic for both prod and dev.

### plugins/with-development-team.js
Tiny custom Expo config plugin that writes `DEVELOPMENT_TEAM` into every Xcode build configuration. Required because `expo prebuild` generates a fresh `project.pbxproj` with no team set, and xcodebuild fails with "Signing for ... requires a development team." Default team is hardcoded; override per-machine with `APPLE_TEAM_ID=...` in the environment.

## Repo Structure

```
app/                        Expo Router screens (file-based routes)
  (app)/                    Authenticated tab screens
    closet.tsx              Closet coordinator + ClosetItemSheetView mount point
    ClosetScreenView.tsx    Closet screen shell (header, pills, list switch)
    useClosetData.ts        Item loading, polling, categories
    useClosetNavigation.ts  Selection, filter, sort, scroll, edit state
    closet-grid-utils.ts    Column/row calculation helpers
    history.tsx             → re-exports LooksScreen
    LooksScreen.tsx         Looks shell — header, segmented control, filter pills, tab dispatch
    LooksFavouritesTab.tsx  Favourites list (loading / error / filtered / empty branches)
    LooksHistoryTab.tsx     History list with pagination indicator
    LooksFilterPills.tsx    Generic horizontal pill row (tier + season filters)
    useFavouritesData.ts    Saved outfits load/delete + sketch hydration
    useHistoryData.ts       History load/delete + HistoryCard type
    useHistoryActions.ts    Week assignment for favourites
    home.tsx                → re-exports HomeScreen
    HomeScreen.tsx          Home screen UI (greeting, hero card, weather)
    useHomeData.ts          Weather + profile + carousel state
    settings.tsx            → re-exports SettingsScreen
    SettingsScreen.tsx      Settings UI (appearance, sensitivity, version)
    useSettings.ts          Sensitivity load/save, AI cost fetch
    useLogout.ts            signOut wrapper (placeholder for cleanup)
    week.tsx                → re-exports WeekScreen
    WeekScreen.tsx          7-day calendar UI
    useWeekPlan.ts          Week plan load + sketch hydration
    useWeekPlanActions.ts   Save outfit, remove from week
    profile.tsx             Profile screen (no split — minimal logic, see Notes)
    travel-planner.tsx      → re-exports TravelPlannerScreen
    TravelPlannerScreen.tsx Trip planner shell — header, segmented control, hooks orchestration
    TravelPlannerNewTripScreen.tsx New-trip form (Card / FieldLabel / ChipGrid sections) + submit — routed via travel-planner-new-trip.tsx
    TravelPlannerSavedTab.tsx Saved trips list (loading / error / empty / past + upcoming)
    travel-planner-primitives.tsx Card / FieldLabel / ChipGrid (used by the new-trip form)
    travel-planner-types.ts Trip planner enums (YesNo, TripPurpose, etc.)
    travel-planner-mappers.ts buildTripDraft, calculateTripDays
    useTravelPlannerForm.ts Trip form state + climate inference + save-draft
    useSavedTripsData.ts    Saved trips list load + filter
  tier/
    [tier].tsx              → re-exports TierDetailScreen
    TierDetailScreen.tsx    Tier detail UI + modals
    useTierDetailData.ts    Route params, closet fetch, sketch poll
    useTierDetailMatching.ts Closet matching, feedback, sheet state
    useTierDetailActions.ts Second opinion visibility, navigation
  results/
    [requestId].tsx         Results screen
    useResultsData.ts       Outfit result loading + sketch hydration
    useResultsPolling.ts    Sketch status polling
    useResultsActions.ts    Save, week assignment, navigation
    useResultsMatchFeedback.ts Match feedback wiring
  onboarding.tsx            → re-exports OnboardingScreen
  OnboardingScreen.tsx      Onboarding shell — header, progress bar, step dispatch (renderStep)
  OnboardingStepName.tsx    Name step (TextInput + Continue)
  OnboardingStepGender.tsx  Gender step (Man / Woman cards + Non-binary fallback)
  OnboardingStepMeasurements.tsx Measurements step (height + weight with unit segmented controls)
  OnboardingStepNotes.tsx   Final notes step (TextInput + Complete setup)
  onboarding-assets.tsx     Step titles + hints, image require()s, label maps, swatches, INPUT_STYLE
  onboarding-step-options.tsx SelectorGrid option builders + gender-independent option arrays
  useOnboardingFlow.ts      Step progression, completion
  useOnboardingForms.ts     Form field state per step
  onboarding-mappers.ts     Input → API request mappers
  create-look.tsx           Create look entry (uses CreateLookRequestForm; no split — entry-only)
  selfie-review.tsx         → re-exports SelfieReviewScreen
  SelfieReviewScreen.tsx    Selfie review UI
  useSelfieReview.ts        Image pick/upload + analysis state + camera handoff
  camera-capture.tsx        → re-exports CameraCaptureScreen
  CameraCaptureScreen.tsx   Camera viewfinder UI
  useCameraCapture.ts       Permission, timer/countdown, capture state
  trip-mode.tsx             → re-exports TripModeScreen
  TripModeScreen.tsx        Mode selection (guided / auto / manual)
  trip-anchors.tsx          → re-exports TripAnchorsScreen
  TripAnchorsScreen.tsx     Trip anchor selection screen (uses panel components)
  trip-anchors-types.ts     SelectedAnchor + AnchorMode types (shared with hooks)
  useTripAnchorData.ts      Trip draft + closet load + recommendation
  useTripAnchorSelection.ts Guided/auto/manual selection state + image picker
  useTripAnchorSubmit.ts    Save draft + nav to trip-results
  trip-results.tsx          → re-exports TripResultsScreen
  TripResultsScreen.tsx     Trip outfit results UI
  useTripResultsData.ts     Trip plan load + progressive day generation
  useTripResultsActions.ts  Save trip, regenerate day, love/hate feedback
  useTripSketchPolling.ts   Per-day sketch status polling
  trip-results-mappers.ts   Day → DTO + sketch URL helpers
  packing-list.tsx          Packing list screen (uses lib/trip-packing)
  auth/                     Unauthenticated screens (sign-in, sign-up, etc.)

components/
  cards/
    look-result-card.tsx    → re-exports LookResultCardView
    LookResultCardView.tsx  Canonical Outfit Details (uses GeneratedSketchPanel + outfit-anatomy PiecesGrid/StylistsNote)
    look-result-card-helpers.ts Pure: resolveMatch, buildLabeledPieces (re-exports LabeledPiece)
    outfit-result-card.tsx  Saved/history outfit card (uses saved-style-preview)
    saved-trip-card.tsx     Saved trip preview card (uses saved-style-preview)
    trip-day-card.tsx       Trip day outfit card (uses GeneratedSketchPanel + PiecesGrid, or OutfitItemThumbnailRow for closet-constrained days)
    WeekDayCard.tsx         Week-planner day row (unplanned + planned, 3-region layout, uses GeneratedSketchPanel)
    ClosetWeekDayCard.tsx   Week-planner day row for closet-only outfits (mirrors WeekDayCard)
    week-row-primitives.tsx Shared WeekDateColumn/WeekWeatherBadge/row-divider building blocks
    week-day-actions-sheet.tsx Discreet ellipsis-menu sheet for a Week day's actions (View/Change/Move/Save/Remove)
    (+ action, profile, mock cards)
  closet/
    closet-item-sheet.tsx   → re-exports ClosetItemSheetView
    ClosetItemSheetView.tsx Full item view/edit screen (safe-area-correct Modal, pinch-zoom hero, WardrobePropertyList)
    useClosetItemEditor.ts  15 form fields + AI autofill + getFields()
    useClosetItemSubmit.ts  updateItem, deleteItem HTTP calls
    save-to-closet-modal.tsx → re-exports SaveToClosetModalContainer
    SaveToClosetModalContainer.tsx Save flow coordinator (safe-area-correct full-screen Modal, auto-fires AI autofill on upload)
    SaveToClosetForm.tsx    Item-first capture/review UI (WardrobePropertyList, fragrance routing row)
    useSaveToClosetForm.ts  Form field state
    useSaveToClosetSubmit.ts HTTP submit
    wardrobe/
      WardrobePropertyList.tsx Shared Essentials/Styling details/Personal details grouped rows (used by Add to Closet review + Closet Item Detail view/edit)
      wardrobe-field-groups.ts Category-aware field gating (reuses closet-match-scoring.ts's garment-group taxonomy)
      ClosetItemImmersiveViewer.tsx Pinch-zoomable single-item viewer (reuses ZoomableImage)
    closet-picker-modal.tsx Item selection picker
    ClosetGrid.tsx          Grid row + item cells (used by ClosetScreenView)
    CategoryFilterModal.tsx Category filter modal sheet
    closet-form-mappers.ts  Field → API request mappers
    (+ picker components: color-family, fit-status, formality, pattern, season, silhouette, weight)
  forms/
    create-look-request-form.tsx → re-exports CreateLookRequestFormContainer
    CreateLookRequestFormContainer.tsx Request form coordinator — owns AppScreen/header/sticky footer, passes hook bags to view
    CreateLookRequestFormView.tsx  Request form UI (Formality / Number of looks / Closet-only — consumes startingPieces + lookForm hooks)
    StartingPiecesSection.tsx      Starting Pieces section — empty capture state or editorial grid, orchestrates the hook + sheets below
    StartingPieceTile.tsx          A single grid tile + the discreet "Add piece" tile
    StartingPieceDetailSheet.tsx   Inspect / edit description / replace photo / remove — one sheet for every starting piece
    starting-piece-entry-options.tsx Closet/Camera/Library/Describe rows, shared between the empty state and the add-piece menu
    starting-piece-draft.ts        Pure: shouldDiscardDraftItem (no RN runtime deps — directly unit-testable)
    useStartingPieces.ts           Starting Pieces state/mutations — dedicated to Style a Piece, NOT shared with useAnchorItemsForm below
    PreferencesSection.tsx         Season / Style / Accessories / Additional instructions, one disclosure
    AnchorItemCard.tsx      Single anchor row (image, description, save-to-closet) — "Ask a Stylist" only; Style a Piece uses the Starting Piece* components above instead
    look-form-primitives.tsx OptionalItemRow + ActionPill shared primitives
    useCreateLookRequestForm.ts Form state (formality/looks/closet-only/preferences; totalLookCount; remembered defaults)
    useAnchorItemsForm.ts   Anchor items field state — "Ask a Stylist" only (see useStartingPieces.ts above for Style a Piece)
    createLookRequest-mappers.ts Field → API mappers + buildAnchorItemsFromClosetParams
    profile-form.tsx        → re-exports ProfileFormView
    ProfileFormView.tsx     Profile form UI
    useProfileForm.ts       Profile form state
    useProfileFormSubmit.ts Profile HTTP submit
    profile-form-mappers.ts Field → API mappers
    prompt-composer.tsx     Freeform prompt input
    image-picker-field.tsx  Image pick/upload field
  generated/
    GeneratedSketchPanel.tsx Shared ready/pending/loading/failed sketch panel (large + compact modes)
  second-opinion/
    stylist-chooser-modal.tsx → re-exports StylistChooserModal
    StylistChooserModalView.tsx Modal shell + stylist grid
    StylistOpinionResultView.tsx Result display (quote card + reset)
    useSecondOpinionRequest.ts HTTP request, result state, clearResult
  trip-anchors/
    AnchorChip.tsx          Compact anchor row used by guided + manual panels
    SourcePickerSheet.tsx   Camera / library / closet bottom sheet
    GuidedPanel.tsx         Guided-mode slot list (uses AnchorChip)
    AutoPanel.tsx           Auto-mode AI-picked anchor cards with alternates
    ManualPanel.tsx         Manual-mode free-list with category hint chips (uses AnchorChip)
  ui/                       Shared primitives (AppText, AppScreen, PrimaryButton, etc.)
  weather/                  WeatherForecastModal
  week/                     WeekPickerModal

hooks/
  use-app-session.ts        Profile + session state (context wrapper)
  use-current-weather.ts    Weather fetch + formatting
  use-image-picker.ts       Image library / camera access
  use-uploaded-image.ts     Pick + upload composite (wraps use-image-picker)
  use-match-feedback.ts     Thumbs up/down feedback + re-match trigger
  use-match-sensitivity.ts  Reads closet match sensitivity from settings

lib/
  look-route.ts             buildLookRouteParams, parseLookInput, buildTierHref
  look-route-serializers.ts URL encode/decode helpers, legacy compat
  look-route-params.ts      Type definitions for route params
  trip-route.ts             buildTripModeHref / buildTripAnchorsHref / buildTripResultsHref / buildPackingListHref / parseTripAnchorMode
  trip-anchor-recommender.ts Recommends anchor slots from trip context (incl. context-aware bag slot)
  outfit-piece-display.ts   Shared LabeledPiece + trip categorisation + buildPieceMatchMap / buildTripDayLabeledPieces
  trip-packing.ts           buildPackingList aggregation across days
  saved-style-preview.ts    Discriminated SavedStylePreview (outfit | trip), country flags, date helpers
  closet-match.ts           findBestClosetMatch entry point
  closet-match-scoring.ts   Score calculation
  closet-match-fuzzy.ts     Fuzzy string matching
  closet-match-taxonomy.ts  Category/subcategory taxonomy
  closet-match-weights.ts   Field weight constants
  analytics.ts              trackEvent wrappers
  crashlytics.ts            recordError wrapper
  app-settings-storage.ts   Sensitivity + other app prefs (AsyncStorage)
  saved-outfits-storage.ts  Favourites CRUD (AsyncStorage)
  week-plan-storage.ts      Week plan CRUD (lib/db, local-first) + assignOutfitToWeekDay
  week-days.ts              Pure week date math (getNextSevenDays, formatWeekRange) — no lib/db import, unit-testable
  closet-storage.ts         Closet counters (AsyncStorage)
  weather-storage.ts        Cached forecast (AsyncStorage)
  match-feedback-storage.ts Match feedback (AsyncStorage)
  profile-storage.ts        Local profile cache (AsyncStorage)
  trip-draft-storage.ts     In-progress trip draft (AsyncStorage)
  trip-outfits-storage.ts   Generated trip outfits cache (AsyncStorage)
  outfit-utils.ts           formatTierLabel, weatherIconName
  temperature-format.ts     formatTemperatureRange, formatTemperatureRangeCompact (no repeated unit letter)
  stylists.ts               STYLISTS array + StylistId type
  camera-capture-result.ts  pub/sub for camera-capture screen → caller handoff
  supabase.ts               Supabase client
  api/api-client.ts         Authenticated fetch wrapper

services/                   API service layer (interface + api + mock per domain)
  closet/, outfits/, profile/ (+ closet-export, closet-fit-check, fragrances, haircut, outfit-chat, wardrobe-score, … — see services/)
  second-opinion/, selfie-review/, uploads/, usage/
  saved-trips/              Saved trip CRUD
  trip-outfits/             Trip outfit generation client
  trip-plans/               Trip plan persistence
  travel-climate/           Climate inference from destination + dates
  destination/              Destination autocomplete
  weather/                  current-weather-service, api client, parser, hints

types/                      Shared TypeScript types
  api.ts                    API request/response types
  closet.ts                 ClosetItem + option constants
  look-request.ts           LookRecommendation, OutfitPiece, etc.
  style.ts                  SavedOutfit, WeekPlannedOutfit, etc.
  media.ts                  LocalImageAsset, UploadedImageAsset
  weather.ts                WeatherContext, WeatherSeason
  profile.ts                Profile, PersistedSession

constants/
  theme.ts                  Design tokens (colors, spacing, fonts)
  themes.ts                 Light/dark theme definitions
  config.ts                 App-wide constants

contexts/
  auth-context.tsx          useAuth hook + AuthProvider
  theme-context.tsx         useTheme + AppearanceMode
  app-session-context.tsx   Session state shape
  app-session-provider.tsx  Session hydration + saveProfile
  useSupabaseAuth.ts        Supabase session listener
  useAuthSideEffects.ts     Post-auth side effects

domain/ai-prompts/
  base-stylist-rules.ts        Shared menswear/womenswear preamble
  outfits.prompts.ts           Generate + regenerate-tier prompts (incl. bag rule + optional-items rule)
  trips.prompts.ts             Trip generate + regenerate-day prompts
  trip-shared-rules.ts         Shared TRIP_DAY_BAG_RULE_LINES, TRIP_REGENERATION_BAG_RULE, temperature rules
  sketch-style-preamble.ts     HEADLESS_GUARD / STYLE_GUARD / STYLE_PREAMBLE / QUALITY_ADDENDUM(_2) — shared by tier + trip sketches
  sketch-piece-helpers.ts      isOuterwear / anchorIsMidLayer / shortenPieceName / pieceLabel
  sketch-anchor-color.ts       Anchor color word/hex tables + buildAnchorColorBlock helpers
  tier-sketch.prompts.ts       buildTierSketchPrompt — outfit tier sketch composer
  closet-item-sketch.prompts.ts Closet single-item sketch prompts (garment, accessory, sunglasses)
  closet-vision.prompts.ts     Footwear + garment vision JSON schemas + instructions (closet sketch flow)
  anchor-description.prompts.ts Anchor sketch vision JSON schema + instructions + user text
  trend-relevance.prompts.ts   Trend-relevance per-item analysis JSON schema
  analysis.prompts.ts, closet-analyse.prompts.ts, help-me-pick.prompts.ts, second-opinion.prompts.ts
  visualization-contract.ts    validateVisualizationRequest / validateSketchPromptText — the canonical request contract every sketch prompt builder must satisfy
```

## Key Conventions

### Modularization pattern
Every complex screen or component is split into three layers, created in this order:
1. **Hook(s)** (`use*.ts`) — all state, effects, and logic; no JSX
2. **View** (`*Screen.tsx` / `*View.tsx`) — pure UI; calls hooks and renders
3. **Entry** (`*.tsx` at the Expo Router path) — single re-export line

Entry files exist only to satisfy Expo Router's file-based routing. Never put logic in them.

A screen is considered **complex enough to split** when it has multiple pieces of state, async effects, or non-trivial handlers. Screens that are essentially declarative (one or two state slots, no async work, JSX wrapping a single sub-component) are left as single files — the pattern serves the code, not the other way around.

### Cross-hook coordination
When hook A needs to update state owned by hook B, the screen assembles a coordinator function. Hook B passes its state setter out; the screen wires them together. Hooks never import each other.

### State setter params
Hooks that perform mutations receive state setters as constructor params:
```ts
useWeekPlanActions({ setItems, setSavedOutfitIds, savedOutfitIds })
useClosetItemSubmit({ item, setError, setIsEditing, onSaved, onDeleted })
```

### getFields() snapshot pattern
Form hooks expose a `getFields(): FieldType` function that snapshots all field values at call time. The submit hook calls `handleSave(editor.getFields())` rather than holding a reference to the editor hook.

### useFocusEffect
Always use `useFocusEffect(useCallback(...))`, never `useEffect([isFocused])`. The latter fires on both focus gain and loss, causing concurrent hydration calls with racing isMounted closures.

### Rules of Hooks
All hook calls must appear before any conditional return. If a screen has an early return (`if (!data) return <ErrorState />`), every hook still executes above it.

### Mapper pattern
Field values → API request shapes are handled in dedicated `*-mappers.ts` files, not inline in submit hooks or form components.

### Service layer
Each domain has: `*-service.ts` (interface), `api-*-service.ts` (real impl), `mock-*-service.ts` (mock), `index.ts` (exports the active impl based on env flag).

### Static theme
`theme` is imported directly from `@/constants/theme` (static object). `useTheme()` is used only when the component needs to respond to appearance mode changes at runtime. The light palette is defined once, in `constants/theme.ts`'s `theme.colors`. `constants/themes.ts`'s `lightTheme.colors` derives from it, and `constants/__tests__/theme-tokens.test.ts` enforces that. Add a new colour token to `theme.colors` and `darkTheme.colors` only; never restate light values in `themes.ts`.

### Route builders
Trip nav uses `lib/trip-route.ts` builders (`buildTripAnchorsHref`, `buildTripResultsHref`, etc.) rather than inline `router.push({ pathname: '/...' })` strings. Look-flow nav uses `lib/look-route.ts` builders. Add new routes to the corresponding builder file rather than scattering pathname literals.

### Shared sketch panel
All ready/pending/loading/failed sketch UI goes through `components/generated/GeneratedSketchPanel`. Cards configure it with `mode='large' | 'compact'` and per-context labels. Do not reimplement the four-state branch inline.

### Shared outfit-piece list
Look results (every `LookResultCardView` caller, Tier Detail included) and non-closet-constrained trip days render their pieces through `components/outfit-anatomy/PiecesGrid` (+ `StylistsNote`); see "The Anatomy of a Look" at the top of this file and in DESIGN.md. The older `components/cards/OutfitPieceListView` (labeled / grouped / card modes) no longer exists. `PiecesGrid` hosts the matched-item `ClosetItemSheet` and the unmatched `SuggestedPieceSheet`, and takes `onMatchThumbsUp` / `onMatchThumbsDown` to enable rematch (omit them for view-only). Its input is the same `LabeledPiece[]` shape, built via `buildLabeledPieces` (look results) or `buildTripDayLabeledPieces` (trip days) and converted by `lib/outfit-anatomy.ts`'s `buildAnatomyPieces()`; the type lives in `lib/outfit-piece-display.ts`. Closet-constrained trip days keep `OutfitItemThumbnailRow` (multi-select for Swap/Variants). Do not reimplement piece rows or per-piece match resolution inline.

### Trip prompt rules
`domain/ai-prompts/trip-shared-rules.ts` is the single source of truth for the bag-type taxonomy and temperature-rule lines used by both trip generation and per-day regeneration. Do not duplicate these constants inline.

### Wardrobes (Collections)
User-defined wardrobes inside one closet (`lib/db/schema.ts`: `collections` + `collection_memberships`, migration 0005, `DB_SCHEMA_VERSION` 6; `lib/db/repositories/collections.repository.ts`; `lib/wardrobes/wardrobe-service.ts` — database as injectable first param, like the audit runner). UI word is "Wardrobes", code name `WardrobeCollection`; never reuse "Collection" (Clothing/Fragrances) for the feature. **One shared wardrobe store** — `hooks/use-wardrobes.tsx`'s `WardrobeProvider` (mounted once in `app/_layout.tsx`) owns the list and every mutation; all call sites are consumers. Never a per-mount list, never refresh-on-focus as a substitute. **Never derive a display name from a possibly-stale list with a false fallback** — a non-null active wardrobe id must NEVER render "All my closet"; a missing id renders a neutral placeholder while loading, and the parent's fallback effect resets the scope only after a confirmed fresh load. "All my closet" is a virtual view, not a collection — it has no id and can never be a bulk-assignment destination. Three sheets follow the SelectionSheet pattern (`WardrobePickerSheet` modes `browse` | `bulk-target`, `WardrobeManagerSheet`, `ItemWardrobesSheet`). Scoping is an upstream `items` filter in `app/(app)/closet.tsx` between `useClosetData` and `useClosetNavigation` (`scopeItemsToWardrobe`, `app/(app)/closet-scope.ts`) — never touch the crash-fixed gallery internals (`closet-grid-utils.ts` `rowKeyForIndex`, the rowKeyExtractor/viewability wiring, `ClosetGrid.tsx` internals, `useClosetData.ts` internals, thumbnails). While a wardrobe's member ids are loading or stale, the grid shows the skeleton, never the full list. **Bulk source is always the full inventory** — bulk-assignment mode selects from the whole closet, never from the browsing scope (an empty wardrobe's "Add items" opens onto the full closet); the destination (`bulkTargetWardrobeId`) stays fixed for the whole operation, and browsing/filtering/searching inside bulk mode never moves it. Bulk assignment is a separate uncapped selection state in `useClosetNavigation` — pairing's exactly-2 cap is load-bearing, never raise it. Existing members in bulk mode are marked ("Already in \<wardrobe\>") and non-selectable; select-all is scoped to the current view only; commit returns to the populated destination with the toast "Added N pieces to \<wardrobe\>."; Cancel exits without committing. The Closet's empty states are five distinct states (loading skeleton / load-failed with retry / entire closet empty / named wardrobe empty with a 0-piece count / filtered no-matches), never collapsed into one. Constrained styling filters the pool at the three choke points (`outfits-generation-service.ts`, `closet-outfit-generation-service.ts`, `trip-day-generation-service.ts`) via `lib/wardrobes/wardrobe-scope.ts` (`scopeClosetItemsToWardrobe` + `CollectionCannotSupportError`, classified as `insufficient-wardrobe`); a wardrobe that cannot support the tier throws before any paid AI call, never silently widens. `collectionId` rides `CreateLookInput` (+ `anchorClosetItemIds` for the Style-a-piece exception, `anchorOutsideCollection` on the response) and the trip draft/plan; Build-from-closet variations carry the same scope — a variation must never widen to the whole closet. Export covers wardrobes (`wardrobes.csv` + manifest); there is no restore path anywhere — export-only, do not imply backup coverage. Manual-first: no suggestion rule shipped; the audit engine is unwired and is not a dependency. Tests: `lib/wardrobes/__tests__/` (service, scope, C06 invariants, anchor-wardrobe-conflict), `lib/db/__tests__/collections.repository.test.ts`, `app/(app)/__tests__/use-closet-navigation-bulk.test.ts`, `app/(app)/__tests__/closet-wardrobe-bulk.test.tsx`, `app/(app)/__tests__/closet-screen-view-empty-states.test.tsx`, `components/closet/__tests__/closet-grid-bulk-members.test.tsx`, `components/closet/__tests__/wardrobe-selector.test.tsx`, `lib/__tests__/look-route-collection.test.ts`.

**Wardrobe-aware generation (Dec 2026) closed the former "C05 planning integration" gap** — every outfit-generation entry point now offers the same `WardrobeSelector` + `WardrobePickerSheet` scope, not just Build-from-closet/Style-a-piece/Trip-"From-My-Closet": Ask a Stylist (`useStylistOutfitForm.ts`'s `collectionId`/`selectCollection`, wired through `useAnchorItemsForm.ts`) and Trip's Guided/Auto/Manual anchor modes (`app/TripModeScreen.tsx`'s selector now renders for every mode, not just `fullCloset`; `app/useTripAnchorData.ts` scopes the anchor-candidate pool via the SAME `scopeClosetItemsToWardrobe` the generation services use, not a second filter). Each flow remembers its own last-used wardrobe (`lib/app-settings-storage.ts`'s `lastBuildFromClosetCollectionId`/`lastStylingCollectionId`/`lastStylistCollectionId`/`lastTripCollectionId`) — an explicit route-driven value (e.g. auto-selected from the wardrobe the user was already browsing in Closet, `app/(app)/closet.tsx`'s `activeWardrobeId` forwarded into both Build-from-closet and Style-a-piece) always wins over the remembered default, never the other way round. The Style-a-piece/Ask-a-Stylist anchor pickers (`useStartingPieces.ts`/`useAnchorItemsForm.ts`) now default to showing only the selected wardrobe's members, via the shared `components/forms/use-anchor-wardrobe-scope.ts` hook — a visible "Show all closet items" escape hatch (`components/closet/closet-picker-modal.tsx`'s `scopedWardrobeName`/`onShowAllCloset` props) keeps the already-shipped anchor-exception reachable, never silently removed. When the chosen anchor is outside the wardrobe, `components/closet/wardrobe/AnchorOutsideWardrobeNote.tsx` surfaces it as an inline, must-acknowledge confirmation BEFORE generation (gating the submit button), not just the prior post-hoc "Starting piece outside wardrobe" results tag — the acknowledgment resets automatically whenever the specific anchor+wardrobe pairing changes. An `insufficient-wardrobe` failure (`CollectionCannotSupportError`) now offers a "Try with your entire closet" retry (re-issuing the identical request with `collectionId: null`) at the three primary generation loaders (`GenerateOutfitsScreen`, `app/results/[requestId].tsx`, `TripResultsScreen`) — this was a real, named gap (`lib/generation-errors.ts`'s `insufficient-wardrobe` kind had no recovery ACTION anywhere, only a plain-English message naming the options) — not yet extended to `MultiLookResults.tsx`'s "retry all failed" state or to the as-yet-unwired Tier Detail regenerate path (no frontend caller exists for `regenerateTierLocally` today — a pre-existing, separate gap, not touched here). `GenerationLoader` (`components/ui/generation-loader.tsx`) gained an optional `wardrobeName` prop — a single muted caption directly beneath the status line, omitted entirely for "All my closet" — threaded from each loader call site's already-resolved `collectionId` (two call sites, `TripResultsScreen`/`TripDayVariantsScreen`, needed new plumbing since their wardrobe id isn't available until after the request starts).

## Notes

### Screens that intentionally aren't split
- `app/(app)/profile.tsx` — entry-only. One `isEditing` boolean and one save handler that delegates to `useAppSession.saveProfile`. The form's logic lives in `useProfileForm` / `useProfileFormSubmit`.
- `app/create-look.tsx` — entry-only. The form (including its own `AppScreen`/header/page title/sticky footer) is split via `CreateLookRequestForm` → container/view/hooks. The screen reads optional closet-item/swap route params via `buildAnchorItemsFromClosetParams`, derives `rememberDefaults` (true only for a genuinely fresh brief with no route-driven overrides), and renders the form.

### useLogout.ts
Currently a one-line wrapper around `signOut`. Intended as the placeholder for logout cleanup (AsyncStorage clear, cache wipe, analytics flush). Needs real content when logout flow expands.

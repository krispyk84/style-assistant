# VESTURE_MIGRATION_TRACKER.md

**Project Swiss — Phase 00 re-audit**
**Branch:** `project-swiss/phase-00-reaudit`
**Audit date:** 2026-12-07
**Baseline:** `local-first/migration` @ `cfe8fc66` (worktree `/home/hatch/workspace/vesture/style-assistant-swiss`)
**Method:** Read-only static audit via Claude Code (3 focused print passes: design-system baseline, screen inventory, duplication + defects). No app code modified. No visual/runtime verification — all classifications are from reading code.

---

## 0. THIS RE-AUDIT SUPERSEDES THE EARLIER WRONG-BRANCH AUDIT

An earlier Phase 00 audit ran against the wrong checkout (`~/workspace/vesture/style-assistant`, branch `migration/self-hosted-nas`, a shallow single-branch clone) and reported **49 surfaces, 0 complete, 0 partial, 43 legacy**, and that the Swiss Editorial design system "does not exist." **That was an audit of the old checkout, not this product. Disregard its counts and its headline finding.**

This re-audit ran against the correct authoritative baseline (`local-first/migration`), which DOES contain the Swiss Editorial system: DESIGN.md (874 lines), Switzer fonts in `assets/fonts/switzer/`, Vermilion `#C83B32`/`#D9534A`, Hugeicons, `components/ui/vesture-orbit.tsx`, commit `d97eed42` (garment-grid + editorial-copy). The corrected findings below replace the earlier audit entirely.

---

## 1. HEADLINE — the Swiss Editorial system IS implemented; adoption is thin and shared primitives break their own rules

Verified by grep and source reading:

| Swiss Editorial element | Present? |
|---|---|
| Switzer typography | **Yes.** Six `.otf` files in `assets/fonts/switzer/`, embedded via `expo-font` plugin (`app.config.ts:50-60`), PostScript names in `constants/theme.ts:11-18`. Only non-Switzer font is `Courier` at `app/_layout.tsx:172`, explicitly allowed by DESIGN.md. |
| Swiss Vermilion brand accent | **Yes.** `#C83B32` light / `#D9534A` dark (`theme.ts:63`, `themes.ts:68,93`). Used in wordmark, signature, Orbit, Linear, Week today-date, "Starting piece" caption, splash-shrink overlay — matching the approved list. |
| Hugeicons iconography | **Partial.** Path data embedded only in `components/outfit-anatomy/GarmentCategoryIllustration.tsx` (19 of 30 categories real Hugeicons/Tabler; rest hand-drawn originals). `AppIcon` is still entirely Streamline. No Hugeicons npm package. |
| Vesture Orbit loading animation | **Yes.** `components/ui/vesture-orbit.tsx`: 16/24/40pt sizes, 1500ms linear rotation, plain `View`s, honours Reduce Motion, `accessibilityRole="progressbar"`. Imported by 13 files. |
| Vesture Motion | **Defined, barely used.** Tokens at `theme.ts:133-169`. Only 3 files use them (`pressable-scale`, `zoomable-image`, `immersive-outfit-viewer`). ~60 hardcoded `duration:` literals elsewhere; sheets use `Easing.out(Easing.quad)` vs prescribed cubic; bouncy springs in `SourcePickerSheet`/`SwapOutfitChooserSheet`/`segmented-control`. Reduce Motion honoured in only 5 files + viewer/hint. |
| Vesture Editorial Realism | **Yes.** `domain/ai-prompts/sketch-style-preamble.ts` (`STYLE_PREAMBLE`, `buildIdentityReferenceInstruction`); backend `backend/src/ai/prompts/*` files are one-line re-export shims, so the two copies cannot drift. |
| `vesture.` wordmark | **Yes, with one duplicate.** `components/ui/wordmark.tsx:41-55`. Used only by Home + auth welcome; DESIGN.md also claims Settings/About + onboarding (neither imports it). `_layout.tsx:371-378` and `vesture-signature.tsx` re-implement it inline. |
| DESIGN.md | **Yes.** 874 lines, the single source of truth for the visual language. |

**Design-system baseline (what actually exists):**
- Colours: 15 tokens in `constants/themes.ts`, each with light/dark values. The light palette is written out twice (`theme.colors` and `lightTheme.colors`) and stays in sync only by convention.
- Spacing: 6 steps — `xs` 6, `sm` 10, `md` 16, `lg` 20, `xl` 28, `xxl` 36. Radius: `none` 0, `sm` 6, `md` 8, `lg` 16, `pill` 999.
- Type: `AppText` role table matches DESIGN.md exactly; plus `typography.button` / `typography.navigation`.
- Not tokenised: icon sizes (17 distinct `<AppIcon size>` values in practice); animation timings in most files.
- Hardcoded values bypass tokens widely: 113 raw `borderRadius: 999` + ~110 off-scale radius literals vs 98 `radius.*` token uses; old gold `#A56A1F` still in `packing-list.tsx:46` and `travel-date-picker.tsx:84`; backdrop opacities vary instead of `colors.overlay`; 521 raw `fontSize:` literals in 107 files.
- **Font weight drift (systemic):** `FONTS.sansMedium` points at Semibold, not Medium (`theme.ts:32`), referenced 192× in 73 files; 133 lines in 50 files add `fontWeight: '600'` on top — every legacy "medium" label renders in Semibold.
- **Dark mode:** tokens exist and default is `'system'`, but 45 files import the static light-only `theme`. Concrete bugs: `ScreenHeader` back chevron invisible in dark mode (`screen-header.tsx:5,21`); white-on-near-white selected pill (`closet-picker-modal.tsx:70,82`, `ClosetScreenView.tsx:204`).
- Loading: `VestureOrbit` (13 files), `LoadingState` (11), skeletons (3). Still 31–32 raw `ActivityIndicator` uses in 20–22 files. `BrandSplash` rotates messages every 2200ms, contradicting DESIGN.md's no-rotating-messages rule.
- `components/ui/` has 33 files. Gaps: `PrimaryButton` has no icon/compact/danger variant and no `accessibilityRole="button"`; `BottomSheetModal` has no drag handle, no swipe/tap-outside dismiss, no keyboard avoidance, no safe-area inset, no Reduce Motion, radius 28 instead of `radius.lg` (only 4 consumers); `ScreenHeader` has no subtitle/right-action/progress slot, title is an uppercase eyebrow with `letterSpacing: 2` overriding the 0.8 token, static theme; `EmptyState` is itself a bordered radius-28 card; `ErrorState` has no `onRetry` callback and no `failedDetail` fine print (DESIGN.md requires both).
- Primitives live outside `components/ui/` (so nobody finds them): `ActionPill`/`OptionalItemRow` in forms, `GeneratedSketchPanel` in generated, `PillPicker` in closet, `Card`/`FieldLabel`/`ChipGrid` in travel-planner primitives, `WeekDateColumn` in cards, `WeekPickerModal` in week, `SourcePickerSheet`/`AnchorChip` in trip-anchors.
- Stale docs: CLAUDE.md lists files that don't exist (`useClosetAnimations.ts`, `TravelPlannerNewTripForm.tsx`, `tier-detail-helpers.ts`, `check-piece.tsx` + hooks, `OutfitPieceListView.tsx`, `look-tier-detail-card.tsx`, `weather-card.tsx`, `AnimatedLoadingBar.tsx`, `use-home-preview.ts`, `services/compatibility/`); prompt-file locations point at `backend/src/ai/prompts/` but the real source is `domain/ai-prompts/`; DESIGN.md contradicts itself on `floatingBack`, pill buttons, "Explore the styling", wordmark usage, and Reduce Motion claims.

---

## 2. SCREEN INVENTORY — CORRECTED COUNTS

**Total: 69 surfaces. Complete 38 · Partially migrated 6 · Legacy 24 · Functionally defective 0 · Not verified 1.** (Closet gallery moved Legacy → Partial by the 02B pilot, Dec 7, 2026 — see §12. The three Phase 00 functionally-defective surfaces were fixed in Phase 04, Dec 7, 2026 — see §18: Week picker and Wardrobe Score moved Defective → Partial; new-trip itinerary cards moved Defective → Legacy. Phase 05, Dec 7–8, 2026 — see §19: Auth welcome, Sign in, Sign up, Forgot password, Settings, Looks library, and Fashion trend report moved to Complete; Haircut planner moved Legacy → Partial — its trend-report modal migrated, the planner screen itself not yet. **Phase 05B, Dec 8, 2026 — see §19.5–19.19: 18 surfaces migrated in code across 15 commits (Week picker, Profile menu sheet, Profile, Generation results, Multi-look results, Outfit Details, Create sheet, Crash screens, Outfit customization, Immersive Outfit Viewer, Item image viewer, Closet-match preview sheet, Build from closet config, Haircut planner, Wardrobe Score, Onboarding, Tier Detail, Second opinion) plus 12 tracker-only completions measured clean with no code change (Home, Week planner, Closet gallery, Style a piece, Outfit collection overview, Weather forecast sheet, Week day actions sheet, Suggested-piece sheet, Starting piece detail sheet, Closet item detail/edit, Launch splash, Tab bar/splash-to-Home).**)

- **Complete (38):** Loading states (shared `loading-state.tsx` / Orbit / Linear — zero hits); Auth welcome, Sign in, Sign up, Forgot password (Phase 05, Dec 7 — §19); Settings (Phase 05, Dec 7 — §19); Looks library (Phase 05, Dec 7–8 — §19); Fashion trend report (Phase 05, Dec 8 — §19); Week picker, Profile menu sheet, Profile, Generation results, Multi-look results, Outfit Details, Create sheet, Crash screens, Outfit customization, Immersive Outfit Viewer, Item image viewer, Closet-match preview sheet, Build from closet config, Haircut planner, Wardrobe Score, Onboarding, Tier Detail, Second opinion (Phase 05B, Dec 8 — §19.5–19.19); Home, Week planner, Closet gallery, Style a piece, Outfit collection overview, Weather forecast sheet, Week day actions sheet, Suggested-piece sheet, Starting piece detail sheet, Closet item detail/edit, Launch splash, Tab bar/splash-to-Home (Phase 05B, Dec 8 — §19.20, measured clean, no code change).
- **Partially migrated (6):** Generation loading (Style a piece / Ask a stylist), Build from closet loading, Build from closet lookbook, Outfit variants (closet), Add to closet, Confirmation dialogs (partial — native Alert is an approved exception, custom picker is legacy/defective).
- **Legacy (24):** Closet selection picker, Ask a stylist (form — DESIGN.md says deliberately left), Outfit chat, Full outfit selfie review, Camera capture, Closet search, Closet sort/category filter, Closet Options panel, Closet pair mode, Share-to-Vesture fit check, Fragrance management, Fragrance recommendation, Wardrobe analysis, Wardrobe recommendations ("Help me pick"), Travel Planner + saved trips, New-trip itinerary cards (update loop fixed in Phase 04 — §18; surface remains Legacy), Trip mode, Trip anchors, Trip results, Trip day variants, Packing list, Toasts, Empty and error states.
- **Functionally defective (0):** none — all three Phase 00 defective surfaces were fixed in Phase 04 (§18).
- **Not verified (1):** Notifications — no user-facing surface; only a permission helper (`lib/notification-permission.ts`).

**One systemic problem keeps almost everything out of Complete:** even the canonical shared components still contain ad-hoc `fontSize` on `AppText`, `fontWeight: '600'` on top of `theme.fonts.sansMedium` (already Switzer-Semibold), and plain `Pressable` where `PressableScale` is required. Fixing these shared components would move many rows from Partial toward Complete.

**Disagreements with `docs/design-migration-tracker.md`:** Home, Week, Create sheet, Style a piece, Profile, Profile menu, Tab bar are marked "Done" but still have legacy residue. Week picker was marked "Kept as-is" but was defective — fixed in Phase 04 (§18). Wardrobe Score was marked "In progress" but unreachable — reachable from Closet Options in Phase 04 (§18); its design-tracker row is updated in the same change. Looks is marked "Not started" but has been partially migrated. **Phase 05 (Dec 7–8, §19) updated the design tracker's Auth, Settings, Looks, and Haircut planner rows and added a Fashion trend report row. The design tracker's "Done" still requires on-device verification, so Phase 05-complete surfaces are recorded there as "In progress" with the code migration noted — the re-audit tracker (§2/§19) is the authoritative record of Phase 05 "Complete".**

**Routing leftovers:** stale `TripAnchorsScreen` tab registration (`(app)/_layout.tsx:301` — file lives at `app/TripAnchorsScreen.tsx`); test files under `app/**/__tests__` not hidden (may appear as routes/tabs); root-Stack duplicates (non-route files at app root reachable by deep link); `app/packing-list.tsx` holds the 313-line screen while `app/PackingListScreen.tsx` is a 3-line re-export nothing imports; `stylist-outfit.tsx` holds logic in its route file; dead components (`tier-card.tsx`, `prompt-composer.tsx`, `action-card.tsx`, `profile-card.tsx`, 7 `components/closet/*-picker.tsx`); `AutoPanel` is dead (trip mode never offers `'auto'`); `AppScreen`'s `floatingBack` prop has no callers; untyped route casts (`closet.tsx:187`, `lib/share-handoff.ts:405`, `LooksHistoryTab.tsx:69`, `packing-list.tsx:237`); user-visible debug UI (Settings → Debug section, closet-fit-check `ShareDiagnosticsPanel` at `ClosetFitCheckScreen.tsx:146`).

---

## 3. ARCHITECTURAL DUPLICATION MAP

| Area | Canonical going forward |
|---|---|
| Outfit Details | `components/cards/LookResultCardView.tsx:82`. Trip days (`trip-day-card.tsx`) and `TripDayVariantsScreen` are separate layouts with no trip adapter (trip data is `TripOutfitDay`, not `LookRecommendation`). `tier-card.tsx` dead. `closet-outfit-detail-modal` / `look-tier-detail-card` no longer exist (only in comments/CLAUDE.md). |
| Outfit generation | Shared prompt builders in `domain/ai-prompts/*` + on-device orchestration in `lib/*-ai`. Backend pipelines (`outfits`/`closet`/`trips` services) are parallel copies. **Context:** the app runs generation on-device first; each `services/*/index.ts` only falls back to the backend if `require()` of the on-device module throws at load (never happens at runtime). Backend routes are effectively unused by the app but still deployed and directly callable — so the backend security defects still matter. Drift: backend subject brief omits `hairColor` everywhere and `skinTone` for closet/trip sketches; backend accepts only `https://` reference images; on-device path skips style-guide RAG and seasonal trends. |
| Profile identity | On-device path is canonical: profile save stores `headshotImagePath` (`local-first-profile-service.ts:77`) → `localImageToDataUrl` → `data:` URI sent as `styleRefImageUrls` + `buildIdentityReferenceInstruction`. Backend chain exists (`outfits.service.ts:336,455` → `tier-sketch.service.ts:69`) but can never receive a headshot (D17). |
| Garment reference resolution | `findBestClosetMatch` (`lib/closet-match.ts:100`) fuzzy; `resolveClosetConstrainedPieces` (`lib/outfit-piece-display.ts:217`) id-constrained; backend `buildClosetIndex` (`closet-index.ts:15`). `toIndexItem` copied 4× (incl. `domain/outfits/closet-only-resolution.ts:42` which drops silhouette/season/brand); `resolveMatch` single copy but its fallback omits match sensitivity; inline ID lookups in 9+ places. |
| Garment grids | `PiecesGrid` (paired rows) for outfit pieces; `ClosetGridRow` for the closet. Picker modal re-implements the grid; `OutfitItemThumbnailRow` is a wrap row; `ClosetOutfitOverviewGrid` repeats the 48%-width wrap bug (D20). |
| Image viewers | `ImmersiveOutfitViewer` + `ZoomableImage` — canonical and real. One-off lightboxes remain in `OutfitChatScreen`, `HaircutGuideView`, `fashion-trend-report-modal`. |
| Loading indicators | `VestureOrbit` (18 uses), `LoadingState` (14), skeletons. Still 32 raw `ActivityIndicator` uses in 20 files. |
| Buttons | `PrimaryButton` (57 uses) + `ActionPill` (11). But 302 raw `Pressable`s in 102 files vs 18 `PressableScale`s in 11 files; `borderRadius: 999` appears 113× in 54 files. `PrimaryButton` has no icon/compact variant, so inline styles are the path of least resistance. |
| Selection controls | `SegmentedControl`, `SelectionSheet`, `SelectorGrid`/`SelectorCard`, `OptionalItemRow` (checkbox). Inline copies in Looks, Closet, travel primitives, HelpMePick, fragrance pickers. `SegmentedControl` uses its own spring, not `motion`. |
| Property rows | `PropertyRow` (`components/ui/property-row.tsx`) via `WardrobePropertyList` — wardrobe screens only. Copies: `LabelRow`, `DetailRow`, `OutfitFrameworkView`, `ProfileRow`, `DimensionRow`, `ClosetReadinessRow`, `ScoreRow`. |
| Bottom sheets | `BottomSheetModal` is the candidate but has only 4 consumers (no drag/tap-outside/keyboard/safe-area/motion). 30 raw `Modal` uses in 28 files, many hand-copying backdrop + `translateY` + `PanResponder` with hardcoded durations. `SelectionSheet` has the features but doesn't use `BottomSheetModal`. |
| Navigation headers | `ScreenHeader` (9 users) + `AppScreen backButton`. Inline headers on trip/onboarding/auth/packing/haircut screens. `ScreenHeader` has no right-action slot. 4 trip screens combine a permanent back arrow with `FloatingBackButton` (the combination CLAUDE.md bans, slipped past because it isn't `AppScreen`'s `floatingBack` prop). |
| Feedback actions | `useToast` (12 call sites) + `useUndoableRemove` canonical. `Alert.alert` only twice. Inline confirms in closet/fragrance sheets. Deletes use 4 patterns (Alert / inline confirm / undo toast / immediate with no undo). Toast provider itself is pre-Swiss. |
| Display-name formatting | `formatTierLabel`, `buildEditorialOutfitTitle`, `shortenGarmentDisplayName` canonical — but `TIER_LABEL` in `CreateLookRequestFormView` disagrees on case ("Smart casual" vs "Smart Casual"); backend/frontend tier names differ; `pieceLabel` has two meanings; `shortenGarmentDisplayName` flattens brand names ("common projects"); `trip-day-card.tsx:438` still says "Hate it" vs canonical "Not for me". |
| Outfit customization | Regenerate tier **unreachable** (`useResultsActions.ts:67` returned, never called). Trip regenerate drops the anchor (D10). Closet customize wired via sheet. `/closet/match` and closet-outfit-sync routes have no callers. |

**Why legacy copies keep bypassing improvements:** (1) canonical components lack features (`PrimaryButton` no icon/compact/danger; `BottomSheetModal` no drag/tap-outside/keyboard/safe-area; `ScreenHeader` no right-action slot); (2) big screens import almost nothing from `components/ui/`; (3) primitives live outside `components/ui/`; (4) two parallel orchestration layers (on-device `lib/*-ai` + backend) with no parity enforcement; (5) CLAUDE.md and the tracker are out of date in places.

---

## 4. FUNCTIONAL DEFECTS (verified on this baseline)

| # | Defect | Severity | Verified on this branch |
|---|---|---|---|
| D1 | No login check on outfit reads — `GET /outfits/:id` and sketch reads have no `requireAuth`, no user filter; sketch served `public, immutable`; 24 routers mounted without router-level auth | **High** | Yes |
| D2 | No login check on uploads — `POST /uploads` and `DELETE /uploads/:id` unauthenticated; `UploadedImage` has no owner column | **High** | Yes |
| D3 | `regenerateTier` has no ownership check — loads by `requestId` only | **High** | Yes |
| D4 | `regenerateTier` clears the owner — saves via `upsertGeneratedOutfit(undefined, …)` → `supabaseUserId: null`; look disappears from history, anyone can delete it | **High** | Yes |
| D5 | Another user's profile via client-supplied `profileId` — `findById` with no owner check; headshot can be pulled into prompts | **High** | Yes |
| D6 | Another user's upload via `imageId` — no owner check | Med | Yes |
| D7 | Takeover via client-supplied `requestId` on generate — upsert update branch sets caller as owner | Med | Yes |
| D8 | On-device `closetItemIds`/`framework` not persisted — lost on Tier Detail, reopening from history, refetch; closet-only looks show "Best closet match" captions | **High** | Yes |
| D9 | Backend read/poll drops fields — `mapToOutfitResponse` never reads `closetOnly`, `stylistId`, `hemisphere`, `region`, `closetItemIds`, `framework`; poll replaces whole response; per-tier generate overwrites `rawResponse` without merging | Med | Yes |
| D10 | Trip day regenerate drops the anchor (both paths) | Med | Yes |
| D11 | All reference images dropped silently — if any URL fails the check (backend `https://` only; device `https:`/`data:`), **every** reference is dropped, fallback to text-to-image, nothing logged | Med (backend) / Low (device) | Yes |
| D12 | Prompt and attachment disagree on identity photo — brief uses `Boolean(url)` while attachment requires `https`; an `http://` headshot strips the face description and sends no photo | Med | Yes |
| D13 | Skin-tone negatives contradict the identity photo — `buildNegativeInstruction` emits skin-tone "Do not render…" lines even when `hasIdentityReference` is true | Med | Yes |
| D14 | "Menswear" hard-coded in the shared sketch preamble — every womenswear outfit sketch gets "Editorial menswear illustration" | Med | Yes |
| D15 | On-device regenerate loses its sketch inputs — subject brief `''`, anti-drift and color lock `null`, wipes that tier's fragrance picks (latent: regenerate has no UI) | Med (latent) | Yes |
| D16 | Headshot stored as absolute `file://` path; silent generic fallback — `pathFromUri` exists but unused; missing file returns `null` with no log | Med | Yes |
| D17 | Backend headshot path unreachable — `headshot` is not an allowed upload category, so `UserProfile.headshotImageUrl` can never be filled from the app | Med | Yes |
| D18 | No runtime fallback to the backend — "fallback" decided only at module load; an on-device AI failure never tries the backend | Med | Yes |
| D19 | Week refresh overwrites planned outfits — each Week open deletes and re-inserts every planned day from the live outfit; a regenerated tier silently swaps the planned outfit; a remove/move during refresh can come back or duplicate | Med | Yes |
| D20 | Overview grid never shows two columns — `width: '48%'` tiles + `gap` only fit two per row at ≥~400pt, so iPhones get one tile per row | **High (UI)** | Yes (code; not checked on device) |
| D21 | Header back chevron invisible in dark mode | **High (UI)** | Yes (code; not checked in dark mode) |
| D22 | White on white in dark mode | Med | Yes (code) |
| D23 | "In your closet" shown for fuzzy matches | Med | Yes |
| D24 | `DELETE /outfits/:id` probably always fails — raw SQL against `saved_outfits`/`week_plan`, which code comments say aren't reachable on this connection | Med | Partly (needs runtime check) |
| D25 | Text cost ignores the model — text always priced at gpt-4o-mini rates; reference-path image cost booked under orchestrator model; unknown image model falls back to medium pricing; Gemini text calls record no usage | Med | Yes (live prices not checked) |
| D26 | Inconsistent sketch cache keys — generate vs read `?v=` differ, DB stores no version, all immutable; no key includes identity | Low | Yes |
| D27 | Regenerate can reset a sibling tier's sketch — rewrites all tier rows from a stale read | Low | Yes (static) |
| D28 | Closet delete asks twice; History delete has no confirm and no undo | Low | Yes |
| D29 | Favourites reload can restore a deleted item — every load upserts all favourites with `deletedAt: null` | Low-Med | Yes |
| D30 | Sketch-job polling has no user filter — `ClosetSketchJob` has no user column | Low | Yes |
| D31 | Reference-image request has no `tool_choice` — model text reply instead of image-tool call fails with `OPENAI_IMAGE_INVALID` | Low | Yes (frequency not verified) |
| D32 | Week rows stacking vertically | Unresolved | No defect found statically — row styles are structurally correct (`week-row-styles.ts:26-30`: `flexDirection: 'row'`, fixed-width date column, `flex: 1` content, fixed-width trailing column; no `flexWrap`, no percentage widths, no `gap`). Third independent static trace in Phase 04 (§18) again found no defect; files unchanged since the 02B pilot. Needs native verification (RN Inspector frames, confirm installed build contains the Phase 04 revision via Settings → Build Information, thumbnail sizing, large Dynamic Type). Procedure: `docs/week-planner-device-verification.md` (refined in Phase 04). |
| D33 | Week thumbnail may render empty — `width: '100%'` on inner node inside an `alignItems: 'center'` parent with no fixed width | Low | No (needs native check) |
| D34 | Dead code — `tier-card.tsx`, `action-card.tsx`, `profile-card.tsx`, `prompt-composer.tsx`, 7 `components/closet/*-picker.tsx`, `/closet/match`, closet-outfit-sync routes | Low | Yes |

### Identity/headshot pipeline — verdict
**Works on-device for first-time generation** (tier, closet, trip sketches attach the headshot as `styleRefImageUrls` with `buildIdentityReferenceInstruction`). Breaks at: the latent on-device regenerate path (D15), skin-tone negatives contradicting the photo (D13), the "menswear" preamble (D14), fragile `file://` storage with silent generic fallback (D16). **The backend likeness pipeline is complete in code but can never receive a headshot** (D17), and its closet/trip briefs still omit skin and hair. Photo is resized to ≤1600px JPEG 0.82 before storage — the original is never used. When no profile row exists, a generic `'slim neutral fashion figure'` is hard-coded. Outfit-chat and infer-tier are text-only (no identity).

### Security findings — do they hold on THIS baseline?
**Yes.** D1–D5 (unauthenticated outfit reads, unauthenticated uploads, `regenerateTier` no ownership + clears owner, profile access via client-supplied `profileId`) were all re-verified by reading the code on `local-first/migration`. They are real and High severity. Important context: the app itself runs generation on-device first, so the backend routes are effectively unused by the app — but they are deployed and directly callable by anyone, which is why the defects still matter. Exploitability was NOT traced (how client `requestId`s are generated, whether `/media` filenames are guessable). Per the reconciliation brief, these are P0 security defects to be verified against the deployed backend with controlled test accounts before any design-migration work that depends on the backend.

---

## 5. ORIGINAL CRAFT PASSES — STATUS AT RE-AUDIT

| Pass | Initiative | Status at re-audit |
|---|---|---|
| 01 | Immersive Outfit Viewer | **Partial.** Viewer has zoom, swipe between looks, nested SafeAreaProvider, detail sheet, wired from ~10 surfaces. Missing: `OutfitChatScreen` still has its own lightbox. |
| 02 | The Anatomy of a Look | **Partial.** `PiecesGrid`/`StylistsNote` in `LookResultCardView` and trip days. Missing: closet-built trip days and `TripDayVariantsScreen` still use `OutfitItemThumbnailRow`; trip rationale is plain text. |
| 03 | Unified Iconography | **Not started.** `AppIcon` is all Streamline; Hugeicons only in `GarmentCategoryIllustration`. |
| 04 | Contextual Long-Press Actions | **Not started.** No `onLongPress` in `app/` or `components/`; no context-menu library. |
| 05 | Swiss Editorial Calendar | **Complete in code; not verified on device.** Commits `be073711` + `d004ded7`; three-region row; `WeekDayActionsSheet` wired. No physical-device confirmation of the stacking fix. |
| 06 | Side-by-Side Outfit Comparison | **Not started.** No comparison screen or component exists. |
| 07 | Refined Notification System | **Not started.** Pre-Swiss `toast-provider.tsx` only; no notifications screen. |
| 08 | Adjustable Closet Density | **Not started.** `COLUMN_COUNT = 3` fixed (`closet-grid-utils.ts:3`). |
| 09 | Swiss Analytics Design | **Not started.** Wardrobe Score screen exists but is unreachable; Wardrobe analysis modal is Legacy. |
| 10 | Art-Directed Dark Mode | **Partial (palette only).** Dark palette exists; 45 files use static light `theme`; D21/D22 are concrete failures. |

**Bottom line:** the foundations are real (DESIGN.md, Switzer, Vermilion, Orbit, Motion tokens, Editorial Realism, wordmark, canonical Outfit Details, Immersive Viewer, Anatomy of a Look, Wardrobe Capture, Build-from-closet lookbook, Style-a-piece brief, Week planner rebuild), but adoption is incomplete: 32 of 69 surfaces are still Legacy, 32 more are only Partially migrated, and the shared primitives themselves break the rules they define. The remaining work is (a) fixing the shared primitives so they actually enforce the system, (b) migrating the 32 Legacy surfaces, (c) closing the Partial gaps, (d) the 5 High-severity security/functional defects, and (e) Craft Passes 03, 04, 06, 07, 08, 09 (not started) and 10 (palette only).

---

## 6. WHAT COULD NOT BE VERIFIED

- **Visual / runtime state.** No app run, no simulator/device screenshots. All classifications are static (code-reading) only.
- **Week planner row defect (D32).** Could not be reproduced statically; needs targeted native rendering verification.
- **TypeScript errors.** `tsc` could not run (`node_modules` not installed; only `node_modules.nosync`).
- **Generation-pipeline behaviour.** Verified by reading code, not by running a generation; the one focused live-generation validation (personal likeness) has not been performed in this phase.
- **Exploitability of the auth defects** (D1, D7, D30) — how client `requestId`s are generated, whether `/media` filenames can be guessed.
- **Live OpenAI pricing** (D25).
- **Pass definitions.** Passes 03, 04, 06–10 have no written definition in the repo; statuses are a reading of the code against the brief's titles.
- **Count precision.** Some hard-coded colours are legitimate (shadows, white overlays on photos); some static-`theme` importers may only use spacing/fonts, so dark-mode counts overstate the problem somewhat.

---

## 7. ESTABLISHED DEPLOYMENT MECHANISM (from CLAUDE.md)

- **Backend (production):** `git push origin main` → GitHub Actions runs typecheck → on green, fires `RENDER_DEPLOY_HOOK_URL` → Render builds + deploys `style-assistant-api`. Render auto-deploy is disabled; the GitHub Action is the sole deploy trigger.
- **Backend (dev):** `git push origin dev` → same, deploys `style-assistant-api-dev` (separate dev Supabase project).
- **CI:** `.github/workflows/deploy.yml` runs frontend `tsc --noEmit` and backend `prisma generate + tsc --noEmit` on every PR and every push to `main` / `dev`.
- **iOS (production):** `npm run deploy` → `expo prebuild --clean -p ios` then xcodebuild Release to the connected iPhone, installs as **Vesture** (`com.krispyk84.styleassistant`).
- **iOS (dev):** `npm run deploy:dev` → installs as **Vesture Dev** (`com.krispyk84.styleassistant.dev`) alongside production.
- **Note:** `ios/` is gitignored and regenerated by every prebuild. `node_modules` was not installed in the audit environment (only `node_modules.nosync`), so `tsc` could not be run during this audit.

## 8. RECOMMENDED NEXT STEPS (for the orchestrator)

1. **Fix the High-severity security defects first (P0):** unauthenticated outfit reads (D1), unauthenticated uploads (D2), `regenerateTier` ownership + owner-clearing (D3, D4), profile access via `profileId` (D5). Verify against the deployed backend with controlled test accounts before designing the fix; add regression tests for authorized/unauthorized access. Do not deploy an outdated revision merely to correct a security defect.
2. **Fix the shared primitives so they enforce the system:** `PrimaryButton` (icon/compact/danger variants, `accessibilityRole`), `BottomSheetModal` (drag handle, tap-outside, keyboard, safe-area, motion tokens), `ScreenHeader` (theme-aware, right-action slot, fix the uppercase-eyebrow title), `EmptyState` (drop the bordered card), `ErrorState` (`onRetry` + `failedDetail`), `PressableScale` (honour Reduce Motion), font-weight drift (`sansMedium` → Medium; remove the 133 `fontWeight: '600'` overrides), `BrandSplash` (stop rotating messages).
3. **Fix the 3 functional defects:** `WeekPickerModal` effect loop, New-trip itinerary update loop, wire up `/wardrobe-score` or explicitly de-scope it. Hide or remove the user-visible debug UI (Settings → Debug, fit-check `ShareDiagnosticsPanel`).
4. **Fix the likeness-pipeline breaks:** D13 (skin-tone negatives), D14 ("menswear" preamble), D15 (regenerate sketch inputs), D16 (`file://` storage + silent fallback), D17 (backend headshot upload category). Then perform the one focused live-generation validation.
5. **Migrate the 32 Legacy surfaces** (auth, closet, travel/trip flows, fragrance, haircut, settings, selfie review, second opinion, outfit chat) and close the Partial gaps on the 32 partially-migrated surfaces, starting with the flagship flows.
6. **Complete the remaining Craft Passes:** 03 (Iconography), 04 (Long-press), 06 (Comparison), 07 (Notifications), 08 (Closet density), 09 (Analytics), 10 (Dark mode).
7. **Update CLAUDE.md and `docs/design-migration-tracker.md`** to match the actual code (both are out of date and actively misleading in places), and keep the tracker updated in the same change that migrates each screen.
8. **Native verification for D32/D33** (Week row stacking, thumbnail sizing) before marking Craft Pass 05 verified.

## 9. AUDIT PROVENANCE

- Pass A (design-system baseline): Claude Code print run, 2026-12-07, 249 lines.
- Pass B (screen inventory): Claude Code print run, 2026-12-07, 170 lines, 69 surfaces.
- Pass C (duplication + defects): Claude Code print run, 2026-12-07, 354 lines; four parallel read-only sub-audits; highest-severity findings re-read by the run. The Pass C process was killed after ~25 min once its report was complete on disk (it had finished writing but not exited).
- Raw pass outputs: `~/workspace/vesture/reaudit/out-A-baseline.md`, `out-B-screens.md`, `out-C-dupdef.md`.
- Existing tracker updated in the same branch: `docs/design-migration-tracker.md` ("Phase 00 re-audit" section appended).
- No application code was modified. Only the two tracker documents were created/updated. Branch: `project-swiss/phase-00-reaudit`.

---

## 10. PHASE 01 — SECURITY (revised Dec 7, 2026: local-first only)

### 10.0 Architectural decision — local-first is the future; legacy Render is being decommissioned
Karim cancelled the production security hotfix (Phase 01A) on Dec 7, 2026. The legacy Render-hosted Vesture backend is being decommissioned that night. **Phase 01 is now local-first only.** Do not repair obsolete backend functionality that will no longer be used; flag it for retirement instead. Do not delete cloud data until Karim approves retirement and recovery is verified (see §10.5).

### 10.1 Phase 01A — CANCELLED, work preserved
The minimal production hotfix from `main` was completed before cancellation and is preserved, NOT deployed:
- Branch: `project-swiss/phase-01a-security-hotfix`, commit `f0d913e7`, worktree `~/workspace/vesture/style-assistant-hotfix`. Baseline `main` @ `1de6dbf0` (Nov 24).
- Fixed D1–D7 (backend only, 17 files, +842/−46): requireAuth + ownership on outfit reads/sketch/uploads, regenerateTier ownership + root owner-preservation fix, profile resolved from authenticated user, mime allowlist, owner column on UploadedImage (migration `20261207120000_add_uploaded_image_owner`).
- Verification: backend `tsc --noEmit` passes; Vitest 42 files, 391 passed, 1 skipped, 0 failed (19 new authorization regression tests). Migration not run against a live DB. No exploitation evidence found (no usable logs available).
- **Frontend follow-ups recorded (not yet implemented):** sketch images render via bare `<Image source={{uri}}>` and will 401 once auth is enforced — pass `Authorization: Bearer <token>` in the Image source; upload XHR (`services/uploads/api-uploads-service.ts`) sends no auth header and will 401. These matter only if the 01A hotfix is ever deployed; the backend is being retired instead.

### 10.2 Phase 01B — local-first security (branch `project-swiss/phase-01b-security`, commit `eda982a9`)
**Active-path determination (core finding):** only FOUR backend calls happen at runtime in the local-first app. Everything else is fallback-only (the `api-*` service is used only if `require()` of the local-first module throws at load — effectively never).
| Active call | Status |
|---|---|
| `GET /outfits/:id/sketch/:tier` | Fixed (D1): `requireAuth` + ownership check; cache header `public, immutable` → `private, max-age=3600`. |
| `POST /outfit-chat` | Fixed (D5): profile resolved via `findByUserId`; client `profileId` ignored. |
| `POST /trip-itinerary/extract` | Already `requireAuth`; service uses only `supabaseUserId`; no fix needed. |
| `GET /diagnostics/cloud-backup-status` | Already `requireAuth` + scoped to own `userId`; no fix needed. |

**App companion change (required):** new `lib/api/authenticated-image-source.ts` attaches the session Bearer token only to URLs under the app's own `apiBaseUrl`, applied in `GeneratedSketchPanel`, `RemoteImagePanel`, `ZoomableImage`. Without it, sketches would 401 after the backend fix. Token never sent to `file://` or third-party URLs (covered by tests).
**Flagged for retirement (NOT repaired):** `GET /outfits/:id`, `POST /outfits/generate` (D5/D6/D7), `POST /outfits/:id/regenerate-tier` (D3), `GET /outfits/history`, `DELETE /outfits/:id`, `POST /outfits/stylist/infer-tier`, `POST/DELETE /uploads` (D2), `GET/POST /profile`, `POST /stylist-brief/transcribe`, all other `api-*` fallback endpoints. D4's root defect (`upsertGeneratedOutfit` nulling `supabaseUserId`) is left in place — its only writers are fallback-only paths. Ownerless-record policy: never deleted, never bulk-reassigned; authenticated use of legacy rows allowed; writes claim rows for the caller.
**Files:** 7 modified + 4 new (backend `outfits.routes.ts`, `outfits.service.ts`, `outfits.repository.ts`, `outfit-chat.service.ts`, new `lib/ownership.ts`, 8 new auth tests; app `GeneratedSketchPanel.tsx`, `remote-image-panel.tsx`, `zoomable-image.tsx`, new `authenticated-image-source.ts` + test).
**Verification:** backend `tsc --noEmit` 0 errors; backend Vitest 44 files, 388 passed, 1 skipped (baseline had 12 pre-existing Prisma failures; +8 new tests pass); frontend `tsc` clean; frontend Vitest 76 files, 450 passed. No live Postgres/Supabase/Render check; sketches not verified on a real device.

### 10.3 Legacy dependency audit (Dec 7, 2026 — read-only)
**Verdict: the local-first app does NOT fully work without Render — core works, three features hard-fail.**
- Works without Render: all 17 local-first domains (generation, profile, closet, trips, saved trips, uploads, transcription, wardrobe score, usage) provided the BYOK OpenAI key is saved in Settings.
- Breaks without Render: (1) Outfit Chat, (2) PDF itinerary import, (3) closet ZIP export. Plus Settings-only losses: cloud-backup diagnostic, one-time cloud imports (profile/closet/favourites/week-plan migration buttons).
- Separate caveat — Supabase Auth is a hard gate for sign-in/new-device setup even though all data is local; retiring Render alone leaves sign-in intact. Supabase Storage is NOT used (zero `storage.from()` calls). OpenAI on-device (BYOK, Keychain) is the AI path; Gemini has a key slot but no client.
- **Recommended immediate restriction (NOT executed — needs Karim's explicit authorization):** suspend `style-assistant-api` (prod) and `style-assistant-api-dev` in the Render dashboard. Closes every D1–D5 endpoint at once, fully reversible in minutes (Resume), preserves all data (external Postgres untouched), breaks only the three Render-only features. Before suspending: run the three Settings one-time imports if not already done. Do NOT delete the services (irreversible). No proxy exists to block at; CORS tightening and key rotation do not close D1/D2.

### 10.4 CI triage (Dec 7, 2026 — run 47809423849 on `cfe8fc66`)
Three jobs fail; Frontend typecheck passes; Render deploy skipped. Diagnosis from local reproduction (clean `cfe8fc66` probe) + public run pages; GitHub API quota was exhausted so CI logs were not pulled.
| Failing job | Cause | Classification |
|---|---|---|
| Backend typecheck | `zod` unresolvable from `domain/` under the backend-only job (Phase 1 extract moved zod-importing modules to top-level `domain/`; backend job runs `npm ci` only in `backend/`, so no root `node_modules` exists there). Local probe: 245 errors; adding a `domain/node_modules/zod` symlink drops to 190 (all 16 TS2307 vanish, zero errors in `domain/`). | Shared contract/schema defect → FIX (packaging/CI config only; domain code is correct and actively consumed on-device). |
| Backend tests | Vitest/oxc `TSCONFIG_ERROR` transforming `domain/` files — oxc walks up to repo-root `tsconfig.json`, which extends `expo/tsconfig.base`, unresolvable in the backend-only job. 22 of 42 test files reach `domain/`. A minimal `domain/tsconfig.json` in the probe makes the transform succeed. | Legacy-only implementation with VERIFIED absence of consumers → retire or isolate (subjects are backend generation/matching/scoring services; the app never calls them). Exception: migration read paths (`GET /closet/items`, profile `loadSession`) are a migration/recovery defect → keep until migration is done, then retire. Do NOT simply delete the tests without that decision. |
| Frontend tests | `better-sqlite3` 13.2.0 segfaults under CI's Node 20 (declares `engines: node >=22`, ships N-API 10 prebuilt; Node 20 exposes N-API 9). Reproduced: suite passes 75/75 files under Node 24; under Node 20 exactly the 16 better-sqlite3-dependent files crash (Worker exited unexpectedly). Introduced by Phase 2 commit `24901f90` (Dec 5), not the extract work. | Active application defect → FIX (pin `better-sqlite3` to a Node-20-compatible 12.x, or bump CI to Node 22). No app code or test logic change. |

Uncertain: exact CI per-file failure lists (API quota exhausted; log-download untestable unauthenticated). The 22-file backend set and 16-file frontend set are inferred from faithful local reproduction, not CI logs — confirm from CI logs when quota returns. No failing test was found invalid; do not exclude or weaken any test.

**CI fixes applied (Dec 7, 2026 — branch `project-swiss/phase-01b-security`, commits `6e3ba602` + `68426c96`; nothing pushed):**
- Frontend tests: pinned `better-sqlite3` to `^12.11.1` in root `package.json` (lockfile updated). Chosen over a CI Node bump because production runs Node 20, so CI must stay on Node 20. Verified locally: full frontend suite 76 files / 450 tests pass under Node 20.19.5. Caveat: no published 12.x prebuilt for Node 20 linux-x64, so CI falls back to a node-gyp source build (~1–2 min per run).
- Backend typecheck: added an "Install shared domain dependencies" step (`npm ci` in `domain/`, using the existing `domain/package.json` + lockfile) before backend `npm ci` in both `typecheck-backend` and `test-backend` jobs. Verified in an isolated backend-only repro tree: 55 tsc errors incl. 16× TS2307 → 0 errors.
- Backend tests: NOT repaired (legacy-only, retire/isolate per triage); migration read paths left intact.
- **CI-green confirmation still requires a push + GitHub Actions run (not done). Known gap: `render.yaml`'s buildCommand runs `npm install` in `backend/` only and will hit the same missing-`zod` errors on Render, because npm does not install a `file:` dep's own dependencies — the domain install must also be added there before any future push to `main`/`dev`. Left untouched: the backend is being decommissioned, so no new Render deploy is planned; flag if a deploy is ever needed again.

### 10.5 Local-first qualifications (adopted Dec 7, 2026)
- **Offline vs online contract (to document):** offline — browse wardrobe, saved looks, existing illustrations, edit metadata, week plans, trips. Needs OpenAI — new styling/illustrations. App must degrade gracefully offline.
- **Credential handling (to verify):** how OpenAI credentials are provisioned/stored on-device; no developer-owned secret embedded in the bundle; check config committed to Git, bundles, diagnostic reports, local preferences, logs, unencrypted exports.
- **Data recovery is first-class:** before any cloud data deletion, establish a verified recoverable backup of wardrobe records, images, headshots, saved looks, schedules, trip data. Do NOT delete legacy cloud data until Karim approves retirement and recovery is verified.

### 10.6 Likeness — wording corrected (Dec 7, 2026)
Stop describing likeness as "works on-device for first-time generation." The observable behavior is still defective (generic blond model). Acceptance is three-level: (a) reference image attached, (b) identity conditioning effective, (c) recognizable likeness (Karim's acceptance). Do NOT enable a backend headshot upload category (backend being retired). Plan for a single canonical visualization request contract (identity, garment, composition, rendering inputs) across all active generation workflows. D13–D17 remain open (see §4).

---

## 10A. PHASE 02A — CONTRACTS (branch `project-swiss/phase-02a-contracts`)

Five passes, all on this branch, nothing pushed or deployed. Each pass has its own doc, which holds the detail; this section is the index.

| Pass | Commit | Doc | Contract established |
|---|---|---|---|
| 1 — Primitive audit | (docs, in pass 2's commit) | `docs/phase-02a-audit.md` §1–7 | Verified inventory of 33 `components/ui` files + 9 out-of-tree primitives; corrected tracker counts (§7 of that doc) |
| 2 — Typography | `722531ae` | `docs/phase-02a-typography-baseline.md` | `sansMedium` → Medium **and** 130 `fontWeight: '600'` pairs removed atomically (RN 0.81.5 iOS re-selects the face by weight); semantic roles, with new `label` (13/18) and `numeric` (22/26) variants; `textRoleStyle()` for `TextInput`; scores pinned to `fontFamilies.semibold` |
| 3 — Interaction | `f7476068` | `docs/phase-02a-interaction-contracts.md` | Interactive component hierarchy (scale is not mandatory); `PressableScale` Reduce Motion + `containerStyle`; `PrimaryButton` `danger` / `compact` / `icon` / a11y; `motion.press.opacityDisabled` 0.5; shared `useReduceMotionEnabled` |
| 4 — Modals & sheets | `b51ea7e6` | `docs/phase-02a-modal-contracts.md` | Presentation-by-purpose table; 9-point presentation checklist; `BottomSheetModal` rebuilt (handle, drag/tap/back/VoiceOver dismiss, nested `SafeAreaProvider`, keyboard, motion tokens, Reduce Motion, `onDismissed`); `ScreenHeader` theme-aware + `itemTitle` + `rightAction` + 44pt back; `EmptyState` card-less; `ErrorState` `onRetry`/`failedDetail`; 2 sheets converted |
| 5 — Remaining foundations | this pass | `docs/phase-02a-audit.md` §8 (+ addenda in the interaction/modal docs) | `BrandSplash` takes no message (rotation removed) and is theme-aware; light palette single-sourced (`lightTheme.colors` derives from `theme.colors`) with a sync test; radius tokens in the 02A primitive set; paired-row grid audit; icon-license re-verification; CLAUDE.md/DESIGN.md stale-entry corrections; 02D ratchet baseline |

**Pass 5 corrections made to the docs:**
- **CLAUDE.md:** removed 13 Repo Structure entries for files that don't exist (`useClosetAnimations.ts`, `tier-detail-helpers.ts`, the 6 check-piece files, `OutfitPieceListView.tsx`, `look-tier-detail-card.tsx`, `weather-card.tsx`, `AnimatedLoadingBar.tsx`, `use-home-preview.ts`) plus `services/compatibility/`. `TravelPlannerNewTripForm.tsx` → `TravelPlannerNewTripScreen.tsx`. `backend/src/ai/prompts/` is now marked as re-export shims over `domain/ai-prompts/`. The "Shared outfit-piece list" convention was rewritten around `PiecesGrid`. "Trip prompt rules" now points at `domain/ai-prompts/trip-shared-rules.ts`. Added the BrandSplash rule and the token single-source rule.
- **DESIGN.md:** the `floatingBack`-as-prevailing paragraph is marked superseded and reconciled with the code; "Explore the styling" → "Read more"; the `pill` radius row now lists every exemption in one place; the wordmark usage claim is fixed (Settings/About and onboarding don't use `Wordmark`); the Reduce Motion claim now lists what is and isn't covered; the Hugeicons stroke detail is corrected; the BrandSplash no-message rule, the radius-writing rule and the colour single-source rule are added.
- **Still stale, not corrected (can't be verified from code alone, or out of scope):** CLAUDE.md's Repo Structure still omits many files that exist (e.g. `HaircutPlannerScreen`, `WardrobeScoreScreen`, `ClosetFitCheckScreen`, `components/outfit-anatomy/`, `components/create/`, most of `services/`). It is incomplete rather than wrong, so it's a rewrite, not a targeted fix. CLAUDE.md's Deploy section still describes the Render backend as live (§10.0 says it's being decommissioned, an ops decision not visible in code). DESIGN.md's `ActionPill` / `PillPicker` / `SelectionSheet` sections describe the pre-02B state, which is accurate for now. `app.config.ts`'s "Helvetica Neue Medium" splash-PNG comment vs DESIGN.md's Switzer claim needs the PNG inspected (audit §6).

**Flagged, not fixed (pass 5):** `ClosetOutfitOverviewGrid` is a `flexWrap` grid of 48%-wide tiles plus a 16pt gap. That arithmetically overflows on every iPhone below 440pt, so it's a likely live one-per-row defect (interaction-contracts addendum). `HaircutPlannerScreen` favourites use the same forbidden construction but fit today. Four Trip screens combine `FloatingBackButton` with their own in-flow back row (modal-contracts addendum).

**Phase 02D ratchet baselines (post-02A, measured in `docs/phase-02a-audit.md` §8.3):** raw `fontSize` literals **435** (436 after pass 2, −1 during passes 3–4; = 421 call-site + 14 role/typography definitions); `borderRadius: 999` **105 in 48 files** (was 113); raw `<Pressable` **296 in 100 files** (was 302); `<ActivityIndicator` **31 in 22 files** (unchanged); raw `<Modal` **27 in 25 files**; off-scale radius **113 in 53 files**; `duration:` literals **51**.

---

## 10B. PHASE 02 — BUILD PROVENANCE (branch `project-swiss/phase-02-buildprov`, merged Dec 7, 2026)

Build Information in Settings + offline/online contract. Merged into `local-first/migration` (merge commit `876f918e`); nothing pushed or deployed.

- **Build Information section** (`lib/build-info.ts`, `app/(app)/BuildInfoSection.tsx` + `useBuildInfo.ts`, 4-line mount in `SettingsScreen.tsx`): app version + build, git revision (short 7-char; "Not recorded" when unknown), build date (UTC), design-system version (`DESIGN_SYSTEM_VERSION = '1'`, `constants/theme.ts`), generation architecture (`local-first`/`backend`/`mock`, from `services/outfits/index.ts`), data-schema version (`DB_SCHEMA_VERSION = 2`, pinned to the drizzle journal entry count by test), backend connectivity. Git revision is captured at build time: `app.config.ts` runs `git rev-parse HEAD` (5s timeout, 40-hex validated, `'unknown'` fallback — can never break prebuild) into `extra.buildGitRevision` + `extra.buildDate`; verified via `npx expo config --type public --json`. Both deploy scripts run `expo prebuild --clean`, so every build carries its own revision. Mounted after the existing App version card (untouched), so version appears twice — the section must stand alone as the provenance record.
- **Connectivity probe:** `GET {apiBaseUrl}/health`, 5s timeout; any HTTP response = reachable, network error/timeout = unreachable, no base URL = not-configured; never throws. Expected live result is **Unreachable** (Render suspended) — reported as a status, not fixed.
- **Copy diagnostics:** 10 allow-listed lines (version, revision full + short, build date, design system, generation, schema, backend status, variant, platform). Contains **no** API key, token, URL, or email; `stripSecrets()` second layer (redacts `sk-…`, Bearer tokens, `user:pass@` URLs), covered by hostile-input tests. New dep: `expo-clipboard ~8.0.8`.
- **Offline / online contract** (`docs/offline-online-contract.md`, documentation only, no behaviour changed): offline — browse wardrobe, saved looks, existing illustrations, edit metadata, week plans, trips; needs OpenAI — new styling/illustrations; weather Open-Meteo (Week swallows failure, Home proceeds without it); product import fetches supplied URL + OpenAI; session persists in AsyncStorage; Outfit Chat / PDF import / closet export hard-fail while Render is suspended. Not verified: exact copy/retry on a failed *text* generation; Home cached weather offline; saved-trips repo internals; no on-device offline run.
- **Verification:** frontend `tsc` clean; **23 new tests** (`lib/__tests__/build-info.test.ts`), full suite 77 files / 473 tests at branch time. No native/device verification — visual check on a physical iPhone still owed before Product acceptance (none claimed).

---

## 11. DECISION LOG

### 11.1 Advisory consultation — ChatGPT, "App UI Design Resources" (Dec 7, 2026)
Verdict: direction supported, with execution refinements. Adopted by Karim.
- **Phase 02 refined — vertical slices, not pure foundations-first:** 02A contracts → 02B five pilot surfaces (Home, Closet gallery, Style a piece, Outfit Details, Week planner) → 02C refine/stabilize → 02D ratcheting enforcement → 02E scale migration. Do not freeze shared component APIs until proven on real consumers.
- **Enforcement — ratcheting, not count-based.** No mandatory PressableScale everywhere, no universal BottomSheetModal. Canonical patterns by purpose. Baseline → prevent new violations → remove as surfaces migrate → documented exceptions.
- **CI triage classification:** active app defect → fix; shared contract/schema defect → fix; migration/recovery defect → fix; legacy-only with VERIFIED absence of consumers → retire or isolate; uncertain → investigate before excluding; invalid/outdated test → correct the test with documented justification. Do not simply exclude failing tests and call the repo healthy. (Applied in §10.4.)
- **Build provenance moves into Phase 02:** Settings → Build Information (app version, frontend Git revision, build date, design-system revision, active generation architecture, data-schema version, backend connectivity status).
- **Phase 02 additional acceptance criteria:** Dynamic Type, VoiceOver labels for icon-only controls, Reduced Motion, image containment, gesture arbitration, safe areas, keyboard handling, draft preservation, stable list identity, image memory management, theme readiness (semantic colours, not hardcoded light values), localization readiness (no fixed widths assuming short labels). Dark mode itself stays a later Craft Pass.
- **Likeness / wardrobe / functional fixes:** may proceed independently where they don't touch shared components — do not serialize them behind all of Phase 02.

### 11.2 Completion-state definitions (adopted Dec 7, 2026)
Use these five states in the tracker — do not mark native-dependent defects verified by static inspection alone:
**Implemented → Automated verification → Integration verification → Native verification → Product acceptance (Karim's physical iPhone).**

### 11.3 Phase 02 plan (revised Dec 7, 2026)
- 02A — Contracts: canonical component/service contracts proven on real consumers before freezing APIs.
- 02B — Five pilot surfaces: Home, Closet gallery, Style a piece, Outfit Details, Week planner.
- 02C — Refine/stabilize the pilot surfaces and shared primitives.
- 02D — Ratcheting enforcement (baseline → prevent new violations → remove as surfaces migrate → documented exceptions).
- 02E — Scale migration to the remaining 64 surfaces.


### 11.4 Phase 02A contract decisions (Dec 7, 2026, implementing agent, recorded for Karim's review)
- **Typography:** `fontWeight` is never set beside a Switzer family. On RN 0.81.5 iOS it re-selects the face, so it's not a no-op. Semantic roles map onto existing `AppText` variants, not a parallel API. `label` and `numeric` were the only new variants. A selection control keeps one role for both states. A `caption` role (~11/14) for dense grid captions is deferred to the 02B Closet/Outfit Details pilots.
- **Interaction:** feedback is chosen by control class (DESIGN.md → Interactive component hierarchy). Scale isn't mandatory, and raw `Pressable` stays legitimate for gesture surfaces, specialised interactions and performance. Primitives own Reduce Motion. Primitives never fire haptics. `ActionPill` is not folded into `PrimaryButton` until it gets a device check.
- **Presentation:** chosen by purpose. `BottomSheetModal` is the canonical sheet, not a universal `Modal` replacement. Native `Alert.alert` stays the confirmation dialog. Centered selection dialogs are legacy. Native presentations hand off from `onDismissed`.
- **BrandSplash:** no loading copy at all, chosen over one fixed line because the launch sequence passes through three `BrandSplash` instances and any per-instance text would visibly change. `VestureSignature`'s "the pulse alone is the signal" contract wins.
- **Design tokens:** the light palette is single-sourced in `constants/theme.ts`, and `lightTheme.colors` is a spread copy. Done rather than test-only, because the derivation touches only `themes.ts`: the 45 static `theme` importers see the same object with the same literal types, and there's no circular import (`themes.ts` already imported `theme.ts`). Enforced by `constants/__tests__/theme-tokens.test.ts`. No colour value changed.
- **Radius:** tokens only, even for on-scale numbers. Off-scale literals are a per-surface visual decision in 02B+, not a mechanical sweep. The 105 remaining `999`s are the 02D ceiling.
- **No API frozen yet** (per §11.1): `BottomSheetModal`, `PrimaryButton`, `ScreenHeader`, `EmptyState`/`ErrorState` and `PressableScale` contracts are proposals until they're proven on the 02B pilots.

### 11.5 Phase 02C decisions (Dec 7, 2026, coordinator, recorded for Karim's review)
- **`containerStyle` is mandatory for equal-width row buttons (item 1).** A `flex: 1` in `PressableScale`/`PrimaryButton` `style` lands on the inner animated node and does NOT equalise row buttons — confirmed live three times (Home hero buttons, `ActionPill fullWidth`, `PrimaryButton` wrappers). The rule is now in `docs/phase-02a-interaction-contracts.md` and on both components' props.
- **A disabled dim lives on `containerStyle`, never in `style` (item 1/7).** The inner node's opacity is `undefined` while disabled (PressableScale switches its interpolation off), which swallows a dim placed in `style` — the 02A-era `PrimaryButton` dim never rendered. Fixed in `PrimaryButton` (dim moved to `containerStyle`; loading now dims too, it already implied disabled) and in `ClosetItemSheetView`'s edit rows (0.45 → `motion.press.opacityDisabled` on `containerStyle`). Pinned by `primary-button.test.tsx`.
- **Floating action pill joins the `radius.pill` exemption list (item 2) — DECIDED YES.** The Closet gallery's scroll-triggered floating "Add" pill is the same class as the floating back pill: a floating control that must read as distinct from the content scrolling beneath it. Its shadow (same values as `FloatingBackButton`) is the functional separation for that class, not decorative elevation. DESIGN.md's `pill` row updated.
- **`StylistChooserModal` — DECIDED: bottom sheet (item 9).** The interaction is a short decision (pick 1 of N stylists, tap Ask, read the result inline); the result scrolls inside `BottomSheetModal`'s content. Full screen would be disproportionate for a 2–3 card selection. Conversion deferred to the Second Opinion surface migration (Phase 05): it touches the chooser's state and the view's static `theme` import, and the surface is Legacy. Recorded in `docs/phase-02a-modal-contracts.md`.
- **`ClosetItemSheetView` stays a full-screen Modal (item 9).** Deliberate per DESIGN.md's wardrobe capture/detail redesign — a real safe-area-aware full-screen presentation, not a rounded card sliding under the Dynamic Island. Only its interior was migrated to the canonical patterns.
- **`app.config.ts:46` `userInterfaceStyle: 'light'` — OPEN DECISION FOR KARIM (item 12, not changed).** The app is forced light, so D21 (header back chevron invisible in dark mode) and D22 (white on white in dark mode) are unobservable in production and cannot be verified as fixed — and Craft Pass 10 (Art-Directed Dark Mode) is meaningless until the style can change. Flipping to `'automatic'` would let system-dark-mode users see the dark palette, surfacing D21/D22 plus the 45 files on static light `theme` as visible defects at once. The call is his: keep `'light'` (safe, current) until Phase 07 lands the dark-mode work, or flip to `'automatic'` earlier and accept the visible defects as the migration backlog. No code change was made here.

### 11.6 Phase 03 decisions (Dec 7, 2026, coordinator, recorded for Karim's review)
- **D17 resolved by retirement, not by enabling a backend upload category.** The backend is being retired; no local-first path depends on its headshot. Residual: if the load-time service fallback ever selected the API service, its headshot could not be filled — load-time only, effectively never; noted as a known limitation, not fixed.
- **D26 assessed, no change.** Storage keys have no identity component, but overwrite semantics mean a regenerated sketch replaces the file at the same key, so the displayed image updates.
- **D12 noted, not repaired.** Backend prompt/attachment mismatch (`Boolean(headshotImageUrl)` vs `https://` check) is backend-only; the backend is retired. Do not repair dead code.
- **No `profile-headshot` image category.** The headshot stays in the existing `'haircut-headshot'` folder under `Paths.document`; changing the category would orphan existing headshot files.
- **Canonical visualization request contract established** (`domain/ai-prompts/visualization-contract.ts`): explicit identity / garment / composition / rendering inputs; `validateVisualizationRequest` + `validateSketchPromptText` are the pure checks; all three outfit-sketch prompt builders are pinned against it. Request correctness is not visual fidelity — likeness acceptance stays three-level, with (c) recognizable likeness being Karim's call on his iPhone.
- **Regenerate tier is latent — D15 fixed the implementation; the UI was NOT wired up in Phase 03.** `handleRegenerate` exists but no screen calls it. Wiring it up is a product/UI decision for a later phase, not a likeness fix.
- **Trip rationale staleness out of scope.** `UpdateTripDayAccessoriesParams` documents title/rationale as "left untouched"; threading rationale through would be a bigger change. Candidate for Phase 04/05.
- **Two adapter tests corrected with documented justification** (CI triage rule, §11.1): they pinned the fabricated anchor ("first key piece becomes the starting piece", title fallback). The new behavior — unanchored Build-from-closet outfits report `anchorItem: ''` — is the 03.6 requirement, not a regression.
- **One representative paid live-generation test is PENDING Karim's device.** No OpenAI key exists on this VM (checked — absent; value never printed) and his saved photograph + actual wardrobe live on his iPhone, not here. Do NOT run numerous paid generations. Do NOT mark likeness visually resolved because the code attaches a photograph.
- **Cost discipline held:** no additional paid generation stages (regenerate reuses the one vision call a fresh generation makes), no AI-generated garment placeholders, no automatic regeneration of historical outfits, no unbounded retries.

### 11.7 Phase 04 decisions (Dec 7, 2026, coordinator, recorded for Karim's review)
- **WeekPickerModal — memoize the day window per open, don't restructure the effect.** `getNextSevenDays()` builds a fresh array on every call; memoizing it with `useMemo(..., [visible])` is the minimal fix that keeps the hydrate effect's existing "clear the candidate on open" behavior. The alternative (removing `days` from the effect deps) would have hidden the staleness instead of fixing the identity.
- **Itinerary loop — fix both reinforcing causes, not one.** The stable-callback fix (card takes `(date, summary)` so the parent passes its `useCallback` directly) and the updater bail-out (return `prev` when unchanged) are both needed: either alone stops the infinite loop in the real app, but together they make the loop impossible even if a future caller passes an unstable callback (the bail-out lets React skip the re-render). No latest-ref indirection in the card — that would have diverged from `AnchorItemCard`'s established pattern (stable parent callback + callback in deps), which works because its parent passes a stable callback.
- **Itinerary card gains a prop→state sync.** The card's local text was initialised once from the prop with no sync, so a parent replace of the itinerary (new PDF upload) left stale text. The sync is safe against a loop only because of the updater bail-out — the two changes are one fix, not two.
- **Wardrobe Score entry point is a Closet Options row, not a tab.** No new top-level navigation tab (per the Phase 04 brief). The row sits next to Fit Check in the existing Options accordion, which already gates on `itemCount > 0`. The route stays `href: null` in the layout — hidden from the tab bar, reached by navigation, like `/closet-fit-check`.
- **No paid AI on opening Wardrobe Score — verified by code read, not assumed.** `wardrobeScoreService` resolves to the local-first service; `scoreTrendRelevanceLocally()` is a pure stub returning the fallback and makes no AI or network call; essentials/versatility are pure math. Pull-to-refresh (`force=true`) hits the same stub. The "Trend score updates every 4 hours" note on the screen refers to the retired backend path.
- **D32 — no speculative layout change.** A third independent static trace found no defect, and the row files are unchanged since the 02B pilot. The deliverable is the refined device procedure (`docs/week-planner-device-verification.md`), not another rebuild. Craft Pass 05 stays NOT verified.
- **D19 is NOT Phase 04 scope.** The Week-refresh-overwrites defect is a separate defect from the WeekPickerModal loop; it was not fixed here. Its status in the device procedure changed only in wording: it is now a regression check (fixed defects in Phase 04 are listed there as regressions, not known defects).

---

## 12. EXECUTION DASHBOARD

| Item | Status |
|---|---|
| Current phase | **Phase 05B (application-wide screen migration, continuation) on branch `project-swiss/phase-05b-migration` (15 commits, Dec 8) — NOT merged into `local-first/migration`; awaiting orchestrator review/merge. `local-first/migration` is 57 commits ahead of origin, unpushed; the Phase 05B branch is 57 + 15 ahead — push blocked on GitHub auth** |
| Phase 01A (production hotfix) | CANCELLED — work preserved on `project-swiss/phase-01a-security-hotfix` (`f0d913e7`), not deployed |
| Phase 01B (local-first security) | Implemented + automated verification (backend tsc clean, backend 388 passed, frontend 450 passed); native verification pending; not deployed — merged into `local-first/migration` (Dec 7) |
| Legacy dependency audit | Complete — core works without Render; Outfit Chat, PDF import, closet export hard-fail; Supabase Auth is a separate hard gate |
| Legacy endpoint restriction | **DONE Dec 7 ~16:33 EST — both Render services SUSPENDED (verified): production `style-assistant` and dev `style-assistant-api-dev` both show Manually suspended. Nothing deleted. Legacy backend closed. Do NOT re-enable.** |
| CI triage | Diagnosed + fixed locally — backend typecheck = shared-contract fix (domain `npm ci` step, commit `68426c96`); backend tests = retire/isolate (except migration read paths); frontend tests = active defect fixed (better-sqlite3 pinned to 12.11.1, commit `6e3ba602`; 450 tests pass under Node 20). CI-green confirmation requires a push + GitHub Actions run (not done — push blocked on GitHub auth). Known gap: `render.yaml` buildCommand also needs the domain install before any future Render deploy |
| Phase 02A — contracts | **Merged into `local-first/migration` (Dec 7).** Implemented + automated verification; native verification pending; Product acceptance pending. Branch `project-swiss/phase-02a-contracts` (722531ae, f7476068, b51ea7e6, 58318e72), 106 files, +2,668/−768. APIs explicitly NOT frozen until 02B pilots (§11.4). |
| Phase 02 — Build Provenance | **Merged into `local-first/migration` (Dec 7, merge `876f918e`).** Settings Build Information section + Copy diagnostics + offline/online contract doc (§10B). Branch `project-swiss/phase-02-buildprov` (d4b986b7, 85cf3f0e, b6343bd0). Automated verification only; native verification pending. |
| Merged baseline verification (Dec 7) | Frontend `tsc --noEmit` clean; backend `tsc --noEmit` clean; frontend Vitest **84 files / 518 tests passed** (76/450 at 01B + 83/495 at 02A + 77/473 at buildprov; combined 84/518). Note: `expo-clipboard` had to be installed in the main worktree after the buildprov merge (new dep) before tsc passed. **After all five 02B pilots merged (Dec 7, ~23:20 EST): frontend `tsc` clean, backend `tsc` clean, frontend Vitest 89 files / 551 tests passed** (84/518 + Week +7, Style +17, Closet +8, Outfit +1 net — Outfit's 2 caption tests removed at merge as redundant with Closet's, which pin the merged Medium definition). |
| Phase 02B — Week planner pilot | **Merged into `local-first/migration` (Dec 7). Implemented → Automated verification.** Frontend `tsc` clean; frontend Vitest 86 files / 525 tests passed. Native verification + Product acceptance pending. D32/D33/Craft Pass 05 NOT verified. Details §13. |
| Phase 02B — Home pilot | **Merged into `local-first/migration` (Dec 7). Implemented → Automated verification.** Frontend `tsc` clean; frontend Vitest 84 files / 518 tests passed. Native verification + Product acceptance pending. Details §14. |
| Phase 02B — Style a piece pilot | **Merged into `local-first/migration` (Dec 7). Implemented → Automated verification.** Frontend `tsc` clean; frontend Vitest 85 files / 535 tests passed. Native verification + Product acceptance pending. Detail: `PILOT_NOTES_STYLE.md`. |
| Screen migration | 69 surfaces: **38 complete, 6 partial, 24 legacy** (Phase 05B, Dec 8 — §19.5–19.20: 18 surfaces migrated in code + 12 tracker-only completions measured clean), **0 defective**, 1 not verified |
| Phase 02B — Closet gallery pilot | **Merged into `local-first/migration` (Dec 7). Implemented → Automated verification.** `caption` role added (11/14 Medium, DESIGN.md + `app-text.tsx`); gallery migrated to 02A contracts (typography roles, `PressableScale`/`PrimaryButton`/`SegmentedControl`/`EmptyState`, motion tokens, Reduce Motion, theme-aware colours, VoiceOver labels); 3 dark-mode bugs fixed; grid verified paired-rows + 2 tile defects fixed; `CategoryFilterModal` untouched (separate surface). Gaps recorded in `PILOT_NOTES_CLOSET.md` (no shared-primitive redesigns). Frontend `tsc` clean; Vitest **86 files / 526 tests passed** (84/518 at merge + 8 new). Native/integration verification pending; Product acceptance pending. |
| Phase 02B — Outfit Details pilot | **Merged into `local-first/migration` (Dec 7). Implemented → Automated verification.** Canonical `LookResultCardView` + Tier Detail migrated to 02A contracts (buttons → `PrimaryButton`, compact actions → `PressableScale` opacity-only, "Second opinion" 375pt overflow fixed, title `display` → `sectionHeading`). `caption` role: this pilot defined 11/14 Regular; the merge keeps the Closet pilot's 11/14 Medium as the single definition (see §15). Gaps recorded in `PILOT_NOTES_OUTFIT.md` (`PrimaryButton` has no `containerStyle`, `GeneratedSketchPanel` default radius 22 off-scale, `ClosetItemSheet` + `StylistChooserModal` untouched). Frontend `tsc` clean; Vitest **85 files / 521 tests passed** at branch time (89/551 after all five pilots merged). Native verification + Product acceptance pending. Details §15. |
| Craft Passes | 01/02 partial, 05 complete in code (not verified on device), 03/04/06/07/08/09 not started, 10 palette only |
| Functional defects | D1 (sketch) + D5 (outfit-chat) fixed on active paths; D2/D3/D4/D6/D7 flagged for retirement (fallback-only). **Phase 03 (Dec 7): D8 fixed (closetItemIds/framework persisted in the rawResponse snapshot); D11 fixed (on-device client warns on unattachable refs); D13 fixed (skin-tone negatives suppressed with identity reference); D14 fixed ("menswear" removed); D15 fixed (regenerate keeps its inputs — latent, no UI calls it yet); D16 fixed (relative headshot storage key, self-healing reads, warn on missing file); D17 resolved by retirement (no code change — do NOT enable a backend upload category); D31 fixed (`tool_choice: image_generation`). D12 noted, not repaired (backend-only, retired). D26 assessed, no change (overwrite semantics).** **Phase 04 (Dec 7, §18): all three Phase 00 functionally-defective surfaces fixed — WeekPickerModal effect loop (days memoized per open; replace confirmation stays until the user acts; 6 new regression tests), new-trip itinerary update loop (stable callback + updater bail-out + prop→state sync; 3 new tests), /wardrobe-score reachable from the Closet Options accordion (no paid AI on open, verified by code read). D32 third static trace found no defect — no speculative layout change; device procedure refined. D19 NOT in Phase 04 scope (still open).** D9/D10/D18–D34 unchanged except as noted in §17/§18. |
| Likeness | **Phase 03 (Dec 7): request-correctness fixes implemented + automated verification — D13–D17 closed (see §17). Observable behavior still defective until verified on device: the one representative paid live-generation test is PENDING Karim's device (no OpenAI key on the VM; his photo + wardrobe are on his iPhone). Three-level acceptance adopted (§10.6): (a) reference attached, (b) identity conditioning effective, (c) recognizable likeness (Karim's call). Do NOT mark likeness visually resolved because the code attaches a photograph.** |
| Phase 03 — verification (Dec 7) | **Implemented → Automated verification.** Frontend `tsc --noEmit` clean; backend `tsc --noEmit` clean (backend touched only via the D31 re-export shim); frontend Vitest full suite **100 files / 632 tests passed** (94/567 at 02C + 6 files, +65 tests — see §17). No tests weakened; two adapter tests corrected with documented justification (they pinned the fabricated anchor). Integration / Native / Product acceptance pending — no device access; likeness visual fidelity is Karim's call on his physical iPhone. |
| Phase 04 — defects (Dec 7) | **Implemented → Automated verification.** Frontend `tsc --noEmit` clean; frontend Vitest full suite **101 files / 641 tests passed** (100/632 at Phase 03 + 1 file, +9 tests: 6 new WeekPickerModal, +1 ItineraryDayCard, +2 hook bail-out — see §18). No tests weakened. No backend files touched; no shared design primitives modified; no user data deleted or reset. All three Phase 00 defective surfaces fixed; D32 third static trace found no defect (device procedure refined, not a code change). Native verification + Product acceptance pending — no device access. |
| Phase 05 — migration (Dec 7–8) | **Implemented → Automated verification.** Frontend `tsc --noEmit` clean; frontend Vitest full suite **101 files / 641 tests passed** (unchanged count — no new tests added, no tests weakened). 4 commits on `project-swiss/phase-05-migration` (§19): Auth group (4 surfaces), Settings, Looks library, Fashion + Hairstyle trend reports (Fashion trend report → Complete; Haircut planner → Partial). No backend files touched; no shared design primitives modified; no user data deleted or reset. Native verification + Product acceptance pending — no device access. **Phase 05B continuation (Dec 8, §19.5–19.20): 15 commits on `project-swiss/phase-05b-migration`, unmerged. Frontend `tsc --noEmit` clean after every batch; frontend Vitest full suite 101 files / 641 tests passed after every batch (unchanged count — no new tests added; one test file's mocks updated for the new BottomSheetModal presentation, no expectation changed — see §19.15). 18 surfaces migrated in code + 12 tracker-only completions measured clean. No backend files touched; one shared-primitive touch, minimal and noted (§19.18: `SelectorCard` `useTheme()` + radius token, required because the onboarding surface renders through it); no user data deleted or reset. Native verification + Product acceptance pending — no device access.** |
| Phase 02A — completion state (§11.2) | **Implemented → Automated verification** (all five passes). **Integration verification:** not done (no full app run in Simulator). **Native verification:** not done; no Mac mini or physical-device build in this phase, so nothing is marked native-verified. **Product acceptance:** pending (Karim's iPhone) |
| Phase 02A — automated verification (pass 5) | Frontend `tsc --noEmit` clean; frontend Vitest **83 files / 495 tests passed**; backend `tsc --noEmit` clean (0 errors; `prisma generate` couldn't re-download engines (ECONNRESET), so the client already generated in `backend/node_modules` was used) |
| Phase 02A — typography | Implemented + automated (`722531ae`). Native check pending: 5 pilots, viewer footer 15→17, Settings labels, iOS "Switzer" family grouping |
| Phase 02A — interaction | Implemented + automated (`f7476068`). Native check pending: SegmentedControl timing, `containerStyle` layout, danger buttons, disabled 0.6→0.5 |
| Phase 02A — modals/sheets | Implemented + automated (`b51ea7e6`). Native check pending: sheet slide/drag/keyboard, Week/Looks empty states, 2 converted sheets, dark-mode chevron |
| Phase 02A — foundations (pass 5) | Implemented + automated. Native check pending: splash in Light and Dark (now no copy), SourcePickerSheet settle without overshoot |
| Phase 02C — refinement | **Complete on branch (Dec 7), awaiting merge.** All 12 items executed (§16): `containerStyle` mandate + `PrimaryButton` containerStyle (incl. the swallowed disabled dim), floating-pill exemption, `AppText` a11y passthrough, `SegmentedControl` 44pt + icon slot + no pill shadow, `VestureOrbit` configurable label, `SkeletonBlock` motion tokens + `SkeletonGrid`, `GeneratedSketchPanel` radius 22 → `radius.lg`, `SelectionSheet` → `BottomSheetModal` + `ClosetPickerModal`/`ClosetItemSheetView` interiors, `StylistChooserModal` decided bottom sheet (conversion deferred to Phase 05), `AppScreen` footer above keyboard, `ClosetOutfitOverviewGrid` paired rows, `userInterfaceStyle: 'light'` recorded as an open decision for Karim (item 12, unchanged). Frontend `tsc` clean; frontend Vitest **94 files / 567 tests passed** (89/551 at the 02B baseline + 5 files, +16 tests). No backend files touched. Native verification + Product acceptance pending. |
| Phase 02D ratchet baselines | 02A (audit §8.3): `fontSize` 435 · `borderRadius: 999` 105/48 files · raw `Pressable` 296/100 · `ActivityIndicator` 31/22 · raw `Modal` 27/25 · off-scale radius 113/53 · `duration:` 51. Post-02B (all five pilots merged, Dec 7, same `rg` patterns/scope): `fontSize` 425 · `borderRadius: 999` 89/44 · raw `Pressable` 246/84 · `ActivityIndicator` 29/20 · raw `Modal` 26/24 · `duration:` 46 · `radius.pill` refs 25. **Post-02C (Dec 7, same patterns/scope): `fontSize` 407 (−18) · `borderRadius: 999` 87/42 (−2/−2 files) · raw `Pressable` 227/80 (−19/−4 files) · `ActivityIndicator` 28/19 (−1/−1) · raw `Modal` 25/23 (−1/−1) · `duration:` 38 (−8) · `radius.pill` refs 25 (unchanged — the picker pill gained one, the SelectionSheet handle lost one).** Every delta reconciles exactly to the 02C changes (§16). **Post-Phase 05 (Dec 8, same patterns/scope; `duration:` is now the numeric-literal pattern `duration: *[0-9]` — the bare `duration:` pattern also counts 29 legitimate `duration: motion.*` token refs, so it is not comparable): `fontSize` 311 (−96) · `borderRadius: 999` 71/34 (−16/−8 files) · raw `Pressable` 178/70 (−49/−10 files) · `ActivityIndicator` 19/13 (−9/−6 files) · raw `Modal` 24/23 (−1/−0 files) · `duration:` 38 (unchanged) · `radius.pill` refs 32 (+7).** Every delta reconciles to the Phase 05 changes (§19): the 14 migrated files contribute zero `fontSize` / `borderRadius: 999` / `ActivityIndicator` / numeric-`duration:` hits; the one remaining raw `<Pressable` in them is the documented Link-asChild exception in `outfit-result-card.tsx`; the 3 remaining raw `<Modal` in them are the two deliberate full-screen trend Modals + the fullscreen viewer; the +7 `radius.pill` refs are the new pill tokens (Looks filter pills 1, lifecycle badges 2, thumbs buttons 4). **Post-Phase 05B (Dec 8, same patterns/scope; `fontSize` excludes the 13 `app-text.tsx` role-table definitions, 264 including them): `fontSize` 251 (−60) · `borderRadius: 999` 64/28 (−7/−6 files) · raw `Pressable` 138/56 (−40/−14 files) · `ActivityIndicator` 12/10 (−7/−3 files) · raw `Modal` 17/16 (−7/−7 files) · numeric `duration:` 18 (−20) · `radius.pill` refs 40 (+8).** Deltas reconcile to the 05B changes (§19.5–19.19): the −7 raw `<Modal` are the seven sheet conversions (Week picker, Profile menu sheet, Create sheet, Outfit customization, Closet-match preview, Build from closet config, Stylist chooser); the −20 numeric `duration:` are the five hand-rolled sheet animations converted to motion tokens (Profile menu, Create, Outfit customization, Closet-match preview, Immersive detail sheet — 4 literals each); the −7 `<ActivityIndicator` are the haircut loadings (5) + Closet-match rematch spinner (1) + HaircutGuideView angle spinner (1); the +8 `radius.pill` refs are the new pill tokens (Week picker day rows 1, Closet-match thumbs 2, Haircut delete 1, Wardrobe Score trend pill 1, onboarding swatch 1, Stylist chooser + result headshots 2). Rule: no NEW violations in migrated surfaces; existing violations removed as their owning surfaces migrate; narrow documented exceptions allowed. No lint gate added yet — 02C/02D enforcement work continues in Phase 05. |
| Open 02A-adjacent defects (flagged, not fixed) | Trip screens' double back control; `CreateSheet`/`ProfileMenuSheet` outer-provider insets. **Fixed in Phase 04 (§18):** `WeekPickerModal` effect loop; itinerary update loop. **Fixed in 02C:** `ClosetOutfitOverviewGrid` wrap-grid overflow (paired rows). **New known gap (02C, flagged not fixed):** the overview grid's header uses a fixed `paddingTop` with no nested `SafeAreaProvider`, so it can sit under the Dynamic Island — for the surface migration. |
| Deployment | Nothing pushed or deployed in Phase 01/02/03/04/05 (push blocked on GitHub auth — no credential on this VM). `local-first/migration` is 57 commits ahead of origin (Phases 02C, 03, 04 merged into it, Dec 7). Branches: `project-swiss/phase-01a-security-hotfix` (`f0d913e7`), `project-swiss/phase-01b-security` (`eda982a9`), `project-swiss/phase-02a-contracts` (`58318e72`), `project-swiss/phase-02-buildprov` (`b6343bd0`), `project-swiss/phase-02c-refinement` (`23475b00`), `project-swiss/phase-03-likeness` (6 commits, Dec 7, merged), `project-swiss/phase-04-defects` (4 commits, Dec 7, merged), **`project-swiss/phase-05-migration` (4 commits, Dec 7–8 — `8d17c0ef`, `a2da6738`, `4a4a9bdf`, `fa37be9e`; unmerged, unpushed), `project-swiss/phase-05b-migration` (15 commits, Dec 8 — `9b37dc5c` through `91066f10`; unmerged, unpushed)** |

---

## 13. PHASE 02B — WEEK PLANNER PILOT (Dec 7, 2026)

Branch `project-swiss/phase-02b-week-planner`, commit `535dcdeb` (based on
`local-first/migration` @ `d12c1919`). Nothing pushed or deployed. Do NOT
merge without the orchestrator's decision.

**Week planner — Implemented → Automated verification.** Native verification
and Product acceptance NOT done (no Mac mini access, no physical-device
build in this pilot). **D32, D33 and Craft Pass 05 remain NOT verified.**

| Change | Detail |
|---|---|
| `WeekDayActionsSheet` → `BottomSheetModal` | Hand-rolled Modal/Animated/PanResponder replaced (hardcoded 180/280/150/200ms, `Easing.out(Easing.quad)`, bouncy snap-back, no nested SafeAreaProvider, no Reduce Motion). Chosen actions run from `onDismissed`, so "Move to another day" never presents `WeekPickerModal` over a dismissing sheet. Title `eyebrow` → `itemTitle`; action labels explicit `label` role; rows `PressableScale scaleOnPress={false}`. |
| `WeekScreen` | `heroSmall` → `pageTitle`; Today/prev/next raw `Pressable`s (no pressed feedback) → `PressableScale scaleOnPress={false}`. |
| `WeekDayCard` / `ClosetWeekDayCard` | Day rows opacity-only (`scaleOnPress={false}`) per the interaction hierarchy; `link`/`button` roles added; ellipsis `Pressable` → `PressableScale scaleOnPress={false}`. **Row structure unchanged** — no speculative layout changes (D32). |
| D32 regression tests | `week-row-primitives.test.ts` strengthened (explicit margins pinned, `alignItems: 'center'`, no `flexWrap`); new `week-day-card-structure.test.tsx` pins the three-region plain-`View` row with layout off the animated PressableScale node and no `gap` in the row subtree; new `week-day-actions-sheet.test.tsx` pins the deferred-action sequencing. |
| Device verification | Procedure written: `docs/week-planner-device-verification.md` (D32 row layout, D33 thumbnails, large Dynamic Type, VoiceOver, actions sheet, Reduced Motion, safe areas). This is the only path to closing D32/D33. |
| Pilot notes | `PILOT_NOTES_WEEK.md` (02A contract gaps found; see below). |

**02A contracts on this pilot:** typography held up (one legacy alias renamed,
no new role needed); interaction hierarchy held up (rows opacity-only is a
judgment call — confirm press feedback still reads on device); `BottomSheetModal`
proved sufficient for the sheet (no API gap — `onDismissed` already provided
the needed sequencing). Gaps recorded in `PILOT_NOTES_WEEK.md`: `WeekPickerModal`
still a centered legacy dialog with the effect-loop defect (Phase 04); Dynamic
Type risk on the fixed 48pt date column vs the 22pt numeral (unverified,
needs the device check); D19 out of scope (Phase 04); D33's feared
construction does not occur here on static read (thumbnail wrapper has a
fixed 56pt width) but still needs the native check.

**Verification:** frontend `tsc --noEmit` clean; frontend Vitest **86 files /
525 tests passed** (baseline 84/518 at `d12c1919`; +2 files, +7 tests). No
shared primitive in `components/ui/` was changed. No other surface touched
except the Week rows in `docs/design-migration-tracker.md` (Craft Pass 05
table, 02B row added in the same commit).

---

## 14. PHASE 02B — HOME PILOT (branch `project-swiss/phase-02b-home`, Dec 7, 2026)

**Status: Implemented → Automated verification.** Native verification + Product acceptance pending (no Mac mini / device build in this phase). Nothing pushed or deployed. Detail: `PILOT_NOTES_HOME.md` in this branch.

**Files migrated:** `app/(app)/HomeScreen.tsx`, `components/cards/HomeCards.tsx`, `components/weather/weather-forecast-modal.tsx`; `components/cards/__tests__/HomeCards.test.tsx` updated. `useHomeData.ts` / `useUpcomingWeekPreview.ts` read, unchanged. Wordmark usage verified correct (one of the two approved call sites; no change).

**02A contracts exercised — held, with two findings:**
- **Typography:** held. Zero raw `fontSize`/`fontWeight` remain in the three migrated files; roles used throughout (`editorialDisplay`, `itemTitle`, `body`, `secondaryBody`, `metadata`, `label`, `typography.button`). Legacy aliases `hero`/`sectionTitle` replaced with semantic names.
- **Interaction:** mostly held, one contract gap found — `PressableScale`'s `style` lands on the inner `Animated.View`, so `flex: 1` there does NOT make sibling buttons share a row equally (each hero button sized to its content, no side padding). The 02A typography doc's fit measurement ("Change today's plan" 139.2pt in a ≈162pt half-width button) assumed equal halves that never existed. Fixed locally with `containerStyle={{ flex: 1 }}` + `paddingHorizontal: spacing.md`; the interaction-contracts doc should name `containerStyle` as mandatory for equal-width row buttons, and the flagged `ActionPill fullWidth` item needs the same fix. Secondary label shortened "Change today's plan" → "Change plan" (139.2pt does not fit in the 128.5pt a padded half-width button allows on a 375pt screen; measured with fontTools — "Change plan" is 86.2pt).
- **Modals/sheets:** held. Weather forecast sheet was already on `BottomSheetModal`; it gained `LoadingState` (replacing a bare `ActivityIndicator`), `ErrorState` with `onRetry`, an `itemTitle` header, and a labelled 44pt close button.
- **Loading:** held — `LoadingState` + "Loading the forecast."; no bare indicators remain on Home.
- **Brand identity:** wordmark correct. New on-image colour tokens added (see below) because `inverseText` inverts the wrong way over a darkened photo — dark mode rendered black title/secondary-button text on a dark photo.
- **Motion:** held — image crossfade now uses `motion.duration.crossfade` instead of a hardcoded 300ms; press feedback is opacity-only on full-bleed imagery (`scaleOnPress={false}`).

**Shared change (additive only, for merge review):** six fixed-value on-image tokens in `constants/theme.ts` + `constants/themes.ts` (+ `AppTheme` type) + DESIGN.md Color table — `onImageText`, `onImageMutedText`, `onImageInk`, `onImageBorder`, `imageScrim`, `onImageCanvas` — same value in both appearances, following the `viewerCanvas` precedent. No existing token value changed. No `components/ui/` primitive was modified.

**Secondary hero button 14→15pt verification (02A watch item):** confirmed the label fits only after the fix — with genuinely equal halves + 16pt side padding, "Change today's plan" (139.2pt) exceeds the 128.5pt available on a 375pt screen, so the label was shortened to "Change plan" (86.2pt). Dynamic Type growth to ~1.5× still fits before the ellipsis engages.

**Verification:** frontend `tsc --noEmit` clean; frontend Vitest 84 files / 518 tests passed (baseline 84/518). No native/device verification — visible changes needing eyes on device: hero buttons pill → `radius.sm` with real side padding, white placeholder arrow circle, sentence-case hero copy, "Change plan" label, forecast sheet restyle.

**Out of scope (recorded, not done):** `FashionTrendReportModal` is its own Legacy surface (static light theme, safe-area hack, bare indicators, 16 raw sizes) — left for its own migration. `ProfileMenuSheet` outer-provider insets remain a known open item. `useHomeData`'s closet-carousel state is fetched but no longer displayed; left alone.

---

## 15. PHASE 02B — OUTFIT DETAILS PILOT (branch `project-swiss/phase-02b-outfit-details`, Dec 7, 2026)

**Scope:** Outfit Details (canonical `LookResultCardView`) + Tier Detail only. Nothing pushed or deployed. Do not merge without orchestrator decision.

**Merge note (coordinator, Dec 7):** this pilot defined `caption` as 11/14 Regular; the Closet gallery pilot had already defined it as 11/14 Medium and designated it the shared home for these captions. The merge keeps the single Medium definition (`app-text.tsx`, DESIGN.md) for both pilots' uses — one role, one definition. The GarmentTile provenance/anchor lines and fragrance reason line now render Medium; their distinction stays the colour, not the weight. `app-text.tsx` and DESIGN.md record this.

**Completion state (§11.2): Implemented → Automated verification.** Native verification and Product acceptance NOT claimed (no Mac mini / physical-device build in this phase).

**Files changed:** `components/ui/app-text.tsx` (new `caption` role), `components/cards/LookResultCardView.tsx`, `components/cards/OutfitFrameworkView.tsx`, `components/cards/FragranceRecommendationCard.tsx`, `components/outfit-anatomy/GarmentTile.tsx`, `components/outfit-anatomy/StylistsNote.tsx`, `components/outfit-anatomy/SuggestedPieceSheet.tsx`, `components/generated/GeneratedSketchPanel.tsx`, `components/cards/__tests__/LookResultCardView.test.tsx`, `components/ui/__tests__/app-text.test.tsx` (new), `DESIGN.md`, `PILOT_NOTES_OUTFIT.md` (new — full gap list), this tracker (§15).

**Contracts exercised — all held:**
- Typography: every remaining raw size on the surface is now a role; button labels through `typography.button` via `PrimaryButton`. Title `variant="display"` → `sectionHeading` (same resolved role, legacy alias dropped).
- Interaction: buttons → `PrimaryButton` (Save/Add-to-week/Customize/Use-for-trip-day/Review-my-outfit); compact actions → opacity-only `PressableScale`; love/hate `accessibilityState.selected`, "Read more" `accessibilityState.expanded`; 44pt floor via `hitSlop={13}` on small text actions.
- Modals/sheets: no change needed — `SuggestedPieceSheet` already uses `BottomSheetModal`.
- Loading: `GeneratedSketchPanel` crossfade now the `motion.duration.crossfade` token (220ms, was a 250ms literal).

**`caption` role — DECIDED (shared with the Closet Gallery pilot):** `caption` = 11/14, Switzer Regular — one step below `metadata`, for dense captions under 2–3-column thumbnails (`GarmentTile` provenance + "Starting piece" anchor caption, `FragranceRecommendationCard` reason line). `ClosetGrid`'s 11pt Medium titles deliberately NOT folded in (titles, separate Closet-pilot decision). Recorded in DESIGN.md's Typography section + `PILOT_NOTES.md`.

**02A-flagged items closed:**
- "Second opinion" 375pt overflow — FIXED by removing the chat icon from that cell only (label ~91.4pt fits the ~105pt cell; icon+gap+label needed ~113pt and wrapped). Label preserved verbatim; chat glyph remains on "Ask about this look" below.
- Immersive-viewer footer title 15→17 role-snap — code-verified: `itemTitle` with `numberOfLines={1}` truncates with an ellipsis rather than breaking layout. Native eyeball still owed.

**Verified by reading (not changed):** Tier Detail renders through the canonical card (no separate piece list, no tier eyebrow, back-only `ScreenHeader`, `onViewImage` wired with `openedFromLookIds`); Results / MultiLookResults / Build-from-closet all route through `LookResultCardView`; trip-day cards are the known exception (`PiecesGrid` directly, no adapter — out of scope); ownership is only ever derived from real matched `ClosetItem`s; no second viewer; no per-garment generation in the Anatomy path; grid is explicit paired rows.

**Gaps found in the shared primitives (recorded in `PILOT_NOTES.md`, NOT redesigned):** `PrimaryButton` has no `containerStyle` prop (wrapper `View`s used for the Save/Add row + "Use for this day"); `GeneratedSketchPanel`'s default `borderRadius` 22 is off-scale (not changed — shared default); `ClosetItemSheet` still carries raw `fontSize` literals + `borderRadius: 999` thumbs buttons (own pass needed); `StylistChooserModal` still a centered dialog (needs a design decision).

**Deliberate small visual changes (native check owed):** Saved button now dims to 0.5 (was full-opacity card bg); "Saving..." → "Saving" (Orbit replaces the ellipsis); fragrance thumb radius 10 → 8 (`radius.md`); framework heading 17 → 24 (`sectionHeading`); eyebrow letter-spacing/size overrides removed (true `eyebrow` role now).

**Verification:** frontend `tsc --noEmit` clean; frontend Vitest full suite **85 files / 521 tests passed** (baseline 84/518 at merge: +1 file, +3 tests — 2 `caption` role, 1 action-bar handler wiring). No native/device verification.

## 16. PHASE 02C — REFINEMENT (branch `project-swiss/phase-02c-refinement`, Dec 7, 2026)

**Scope:** the 12 refinement items from the 02B pilot notes and tracker §12/§13–15. Nothing pushed or deployed. Do NOT merge without orchestrator review.

**Completion state (§11.2): Implemented → Automated verification.** Native verification and Product acceptance NOT claimed (no Mac mini / physical-device build in this phase). D32/D33/Craft Pass 05 remain unverified.

**Commits (12):** `610aebb4` AppText a11y passthrough · `feb19dfe` PrimaryButton containerStyle + disabled dim · `f36347b6` VestureOrbit label + shared hook · `31e5286a` SkeletonBlock tokens + SkeletonGrid · `9ef8b35f` SegmentedControl 44pt + icon slot + no pill shadow · `73b5e4f0` GeneratedSketchPanel radius 22 → `radius.lg` · `e6d904db` items 1–2 (containerStyle mandate doc, floating-pill exemption) · `7405d623` SelectionSheet + ClosetPickerModal + ClosetItemSheetView interiors · `803fcc76` StylistChooserModal decision + modal-contracts update · `377efd36` AppScreen footer above keyboard · `36a4ef5e` ClosetOutfitOverviewGrid paired rows · `23475b00` test fixes (orbit/skeleton mocks, segmented-control icon name).

**Files changed (25, +935/−325):** `components/ui/app-text.tsx` + tests, `components/ui/primary-button.tsx` + tests, `components/ui/vesture-orbit.tsx` + tests, `components/ui/skeleton.tsx` + tests, `components/ui/segmented-control.tsx` + tests, `components/ui/selection-sheet.tsx` + tests, `components/closet/closet-picker-modal.tsx`, `components/closet/ClosetItemSheetView.tsx`, `components/closet/ClosetOutfitOverviewGrid.tsx`, `components/cards/LookResultCardView.tsx`, `components/generated/GeneratedSketchPanel.tsx`, `components/ui/app-screen.tsx`, `app/(app)/ClosetScreenView.tsx` (SkeletonGrid + FAB comment), `constants/theme.ts` (breathe + loading tokens), `DESIGN.md` (pill row, timing table), `CLAUDE.md` (AppScreen footer rule), `docs/phase-02a-interaction-contracts.md` (containerStyle mandate + 02C addendum), `docs/phase-02a-modal-contracts.md` (SelectionSheet converted, StylistChooserModal decided), this tracker (§11.5, §12, §16).

### Outcomes — the 12 items

| # | Item | Outcome |
|---|---|---|
| 1 | Mandate `containerStyle` for equal-width row buttons | **Fixed + documented.** Rule now in `docs/phase-02a-interaction-contracts.md` and on both components' props. The same defect had hit three times (Home hero, `ActionPill fullWidth`, `PrimaryButton` wrappers). Companion fix: a disabled dim must live on `containerStyle`, not `style` — the inner node's opacity is `undefined` while disabled, swallowing a dim in `style`. |
| 2 | Floating pill joins the `radius.pill` exemption list? | **Decided YES** (§11.5). Same class as the floating back pill; its shadow is functional separation, not decorative elevation. DESIGN.md `pill` row updated. |
| 3 | `AppText` needs `accessibilityRole` / `maxFontSizeMultiplier` | **Fixed.** Both props (plus `ellipsizeMode`, `accessible`, `testID`) forwarded to the underlying `Text`. Closet grid tile captions cap at 1.5×. New `app-text-props.test.tsx`. |
| 4 | `SegmentedControl` 42pt vs 44pt floor; no icon slot; decorative shadow | **Fixed.** Height 42 → 44; optional `icons` prop (16pt, label colour); pill shadow removed (separates by background colour already). New `segmented-control.test.tsx`. |
| 5 | `VestureOrbit` hardcoded "Loading" label | **Fixed.** `accessibilityLabel` prop (default "Loading"); callers can now name the work. Also moved onto the shared `useReduceMotionEnabled` hook (was a third copy of the listener). `REVOLUTION_MS` (1500) deliberately untouched — the 1.5s revolution is the Orbit's identity, not a transition. New `vesture-orbit.test.tsx`. |
| 6 | `SkeletonBlock` non-token timings, no grid composition | **Fixed.** `motion.duration.breathe` (2000ms full cycle) + `motion.loading.minOpacity` (0.6); timing unchanged (each leg still `breathe / 2`). Shared reduce-motion hook; `style` typed. New `SkeletonGrid` composition; Closet gallery inline rows now use it. DESIGN.md timing table updated. New `skeleton.test.tsx`. |
| 7 | `PrimaryButton` has no `containerStyle` prop | **Fixed.** Prop added and forwarded; the 3 `LookResultCardView` wrapper Views removed, plus the 2 `ClosetItemSheetView` delete-row buttons that used `style={{ flex: 1 }}` (same trap). Bonus fix: the 02A disabled dim moved from `style` to `containerStyle` — it never rendered (see #1); loading now dims too. Pinned by `primary-button.test.tsx`. |
| 8 | `GeneratedSketchPanel` default `borderRadius` 22 off-scale | **Fixed.** Default is now `radius.lg` (16). Affects every large-mode caller without an explicit radius (WeekDayCard, ClosetWeekDayCard, trip-day-card); `LookResultCardView` passes `radius.md` explicitly and is unaffected. Native eyeball owed — a cross-surface visual change. |
| 9 | `SelectionSheet` + `ClosetPickerModal` + `ClosetItemSheet` raw `Modal`; `StylistChooserModal` decision | **Fixed / decided.** `SelectionSheet` is now on `BottomSheetModal` (public API unchanged — the 3 call sites needed no changes; local `visible`, `onClose` from `onDismissed`). `ClosetPickerModal` was already on `BottomSheetModal` — its interior was migrated (title → `itemTitle`, 44pt close, pills → `PressableScale` + `label` role + `inverseText` + `radius.pill`, tiles → `caption` role + 1.5× cap + `radius.lg`). `ClosetItemSheetView` stays a deliberate full-screen Modal — interior migrated (backdrop fade → `crossfade` token, header icons/Cancel → `PressableScale` at 44pt, hero/photo states → `PressableScale`, `ActivityIndicator` → `VestureOrbit`, dots 999 → 3, sizes → roles, dims 0.45 → token on `containerStyle`). `StylistChooserModal` **decided: bottom sheet** (§11.5); conversion deferred to the Phase 05 Second Opinion migration. Raw `Modal` count 26 → 25 (see §12). |
| 10 | `AppScreen` footer under keyboard in creation flows | **Fixed.** Footer now sits in a `KeyboardAvoidingView` (iOS `padding`, gated on the same `avoidsKeyboard` opt-in as the ScrollView's own adjustment, so a screen with no text input can't inherit a phantom keyboard inset). Style a piece is the only footer caller and already opts in. Native check owed: open the keyboard on Style a piece and confirm the Create button stays reachable. |
| 11 | `ClosetOutfitOverviewGrid` wrap-grid overflow | **Fixed — was a live defect.** 2×48% + 16pt gap overflowed on every iPhone narrower than 440pt, so each tile rendered alone. Now explicit paired rows (two `flex: 1` cells + gap, spacer for an odd tile). Interior migrated too (tiles/close/retry → `PressableScale`, fade → `crossfade` token, sizes → `caption`/`label`). Full-screen presentation unchanged (deliberate). **Known gap flagged, not fixed:** the header uses a fixed `paddingTop` with no nested `SafeAreaProvider`, so it can sit under the Dynamic Island — for the surface migration. |
| 12 | `app.config.ts:46` `userInterfaceStyle: 'light'` | **Recorded as an open decision for Karim, NOT changed** (§11.5). D21/D22 are unobservable while the app is forced light; Craft Pass 10 is meaningless until the style can change. Flipping to `'automatic'` would surface D21/D22 + the 45 static-light files as visible defects at once. |

### Verification
Frontend `tsc --noEmit` clean (one error caught during the pass: the new segmented-control test used icon name `'grid'`, not a valid `AppIconName` — fixed to `'tag'`). Frontend Vitest full suite **94 files / 567 tests passed** (89/551 at the 02B baseline; +5 files, +16 tests — app-text-props 2, primary-button 2, vesture-orbit 3, skeleton 2, segmented-control 4, selection-sheet 3). Two new tests failed on first run and were fixed as test bugs, not component bugs (orbit mock captured the wrong node; skeleton `toEqual` too strict about extra keys) — no test expectation was weakened. No backend files touched, so no backend `tsc` run. No native/device verification; nothing is marked native-verified or product-accepted.

### Deliberate small visual changes (native check owed)
- `SegmentedControl` 42 → 44pt tall; pill shadow removed.
- `GeneratedSketchPanel` default radius 22 → 16 on WeekDayCard, ClosetWeekDayCard, trip-day-card.
- `PrimaryButton` disabled/loading buttons now actually dim to 0.5 (the 02A dim never rendered) — including the Save button's disabled state and the ClosetItemSheetView delete-row buttons.
- `ClosetItemSheetView` delete text 13 → 14 (`secondaryBody`), action-row labels 14 → 13 (`label`), hints/errors 12 → `metadata`; picker pill labels 12 → 13 (`label`); overview titles 13 → `label`, numerals 11 → `caption`.
- `ClosetPickerModal` title eyebrow → `itemTitle`; `SelectionSheet` option rows gain press feedback they lacked (opacity-only).

---

## 17. PHASE 03 — LIKENESS + GENERATION ARCHITECTURE (branch `project-swiss/phase-03-likeness`, Dec 7, 2026)

**Scope:** 03.1 generation-path map; 03.2 likeness defects D13–D17; 03.3 identity-reference storage; 03.4 generation-input preservation (D8 + D15); 03.5 validation (mocked/controlled + one live test pending Karim's device); 03.6 wardrobe integrity. Nothing pushed or deployed. Do NOT merge without orchestrator review.

**Completion state (§11.2): Implemented → Automated verification.** Native verification and Product acceptance NOT claimed (no Mac mini / physical-device build in this phase). Likeness visual fidelity is Karim's call on his physical iPhone — request correctness is not visual fidelity.

**Commits (6):** `9d6289c4` D13 + D14 · `be7c5afb` D31 + D11 · `6bd60559` D16 · `2045849e` D15 + D8 · `68236349` 03.6 wardrobe integrity · this commit (canonical contract + `docs/generation-paths.md` + tracker/DESIGN.md/AGENTS.md updates).

**Process note:** Claude Code print mode cannot write in this VM environment (permission refused on every edit). Claude was used for read-only recon/investigation (two passes, Dec 7 ~23:48 EST; raw outputs `/tmp/phase03-recon-paths.log`, `/tmp/phase03-recon-defects.log` — ephemeral, capture the substance in `docs/generation-paths.md` and this section), and all changes were implemented directly. Do not waste time retrying Claude writes.

### 03.1 Generation-path map

Full map: `docs/generation-paths.md`. Summary:

| Path | Reachable? | Generation | References attached | Persistence |
|---|---|---|---|---|
| 1 Style a piece | Yes | On-device (backend fallback) | Headshot only | Awaited result + SQLite row |
| 2 Build from closet | Yes | On-device (backend fallback) | Headshot only | In-memory job registry, polled by UI |
| 3 Ask a stylist | Yes | Path 1 with `stylistId` | Headshot only | As path 1 |
| 4 Weekly planning | **No generation path exists** — reuses path 1 via navigation | — | — | — |
| 5 Travel | Yes (day text + sketches) | On-device (backend fallback) | Headshot only | In-memory job map + AsyncStorage/saved-trips |
| 6 Variants | Yes, all three kinds | Parent path | Parent path | Parent path |
| 7a Regenerate tier | **No — code exists, no UI calls it** | On-device (fixed in Phase 03, §17 D15) | Headshot | As path 1 |
| 7b Accessory toggles | Yes (closet + trip) | Deterministic, no AI text call | — | As parent path |
| 8 Explicit re-sketch | Yes for trip day, closet outfit, closet item. **No for tier/look results** (`GeneratedSketchPanel` has no `onAction`) | Parent path | Parent path | Parent path |

Service selection is a one-time choice at module load (mock → local-first → API fallback); no path retries on the backend after an on-device call fails at runtime. No outfit path attaches garment images to the image call — only the closet *pair* sketch uses item images as style references. The headshot chain is written out three times on-device (fresh per call; cached per session; fresh inline). There is no single shared request *format* — the canonical **contract** is `domain/ai-prompts/visualization-contract.ts` (see below); the three prompt builders keep their own input shapes.

### D13–D17 outcomes

| Defect | Outcome |
|---|---|
| D13 skin-tone negatives contradicting the photo | **Fixed** (`9d6289c4`). `buildNegativeInstruction` takes `hasIdentityReference` and skips the skin-tone branch when true; physique negatives stay. All call sites already thread the flag into `buildSubjectRenderingBrief`. Tests: all six skin tones suppressed with a reference; physique negatives survive. |
| D14 hardcoded "menswear" in the shared sketch preamble | **Fixed** (`9d6289c4`). "Editorial menswear illustration" → "Editorial fashion illustration"; "luxury menswear style board" → "luxury fashion style board". Same-class unconditional occurrences also fixed (`closet-vision.prompts.ts:86`, selfie-review + compatibility schema descriptions). Gender-branched menswear/womenswear text is correct and untouched. Backend `gemini-prompt-builder.ts` occurrences left alone (backend, retired — do not repair dead code). |
| D15 regeneration losing original sketch inputs | **Fixed** (`2045849e`), latent — no UI calls it yet. `regenerateTierLocally` now reuses `generateSketchesForOutfit`'s preamble (vision-derived anchor description + anti-drift + colour lock, real subject brief with `hasIdentityReference`, headshot) instead of `null, null, ''`; fragrances re-scored from the original request's inputs instead of wiped to `[]`; `buildRegenerateTierInstructions` takes the stored `stylistId` and applies the persona rules. Only the regenerated tier is sketched. The regenerated outfit is a new composition — it does NOT carry forward the old tier's `closetItemIds`/`framework` (D8 persistence is what makes them survive reload). |
| D16 fragile `file://` headshot storage + silent generic fallback | **Fixed** (`6bd60559`). Profile service stores the relative storage key (`pathFromUri`), never the uploads service's absolute `file://` URI; `imageUriFor`/`pathFromUri` self-heal old absolute paths at read time (extraction only rewrites remainders starting with a known image category, so unrelated URIs are never rewritten). `localImageToDataUrl` warns on a missing/unreadable file instead of returning null silently; `data:` URIs are never logged. Headshot stays in the existing `'haircut-headshot'` folder under `Paths.document` (durable, not Caches); no new category, no re-save of existing files. |
| D17 backend headshot unreachable (not an allowed upload category) | **Resolved by retirement — no code change** (§11.6). Do NOT enable a backend upload category. Residual: if the load-time service fallback ever selected the API service, its headshot could not be filled — load-time only, effectively never; noted, not fixed. |

Related, fixed in Phase 03: **D31** (`tool_choice: { type: 'image_generation' }` in the shared domain request builder; the backend gets it via its re-export shim); **D11** (on-device client warns when style-ref URLs fail the `https:`/`data:` check instead of silently dropping every reference). Related, assessed, no change: **D26** (storage keys have no identity component, but overwrite semantics mean a regenerated sketch replaces the file at the same key); **D12** (backend prompt/attachment mismatch — backend-only, retired, not repaired).

### 03.3 Identity-reference storage (D16 — see above)

Profile references survive restarts (relative key under `Paths.document`, rebased at read time), navigation, profile updates (subject-brief cache reset is wired on profile-save success), regeneration (headshot resolved fresh per call / per session with reset), and upgrades (no container path persisted). No upload to any additional service. No silent fallback to a generic model when personalization is expected — a missing file now warns, and the generic brief is used only when no profile row exists at all.

### 03.4 Input preservation (D8 + D15)

- **D8 fixed** (`2045849e`): `closetItemIds`/`framework` were on the `LocalTierRecommendation` type but in no column and not in the rawResponse snapshot, so they vanished on Tier Detail, history reopen, refetch, and regenerate. They are now carried in the rawResponse snapshot per tier (no schema migration — same mechanism as `fragranceRecommendations`) and read back by `mapToOutfitResponse`; the per-tier merge preserves siblings. Round-trip + sibling-preservation tests.
- **D15 fixed** (see above): regenerate keeps anchor vision inputs, subject brief, headshot, stylist persona, and fragrance picks.

### Canonical visualization request contract

`domain/ai-prompts/visualization-contract.ts` — one contract, three separated responsibilities: **identity** (the photo determines WHO appears — an identity reference, not a style reference), **garment** (the wardrobe determines WHAT that person is wearing — the authoritative outfit composition), **composition** (exactly one subject, full figure, Vesture Editorial Realism). `validateVisualizationRequest` (request shape) + `validateSketchPromptText` (prompt text) are the pure checks. All three outfit-sketch builders are pinned against it by `domain/ai-prompts/__tests__/visualization-contract.test.ts` — with an identity reference present (identity instruction present, no skin-tone negatives, no "menswear", no generic-appearance fragment) and absent (generic brief present, no identity instruction). DESIGN.md's illustration-style section points at the contract; AGENTS.md's headshot rule is extended with the contract pointer + the D13/D16 rules.

### 03.6 Wardrobe integrity

| # | Check | Result |
|---|---|---|
| 1 | Build from closet uses only actual wardrobe identifiers | PASS (unchanged) |
| 2 | Directly selected items need no approximate matching | **Fixed.** `OutfitPieceMeta.closetItemId` (types + domain contract), set by both piece synthesizers; display resolves by direct id first (100% confidence — a certainty, not a scored guess), fuzzy only as fallback; stale id falls through to fuzzy. Trip slots carry no id, so trip behavior is unchanged. |
| 3 | Starting-piece labels require explicit user-selected anchors | **Fixed.** No anchor row without real anchor text; generic fallbacks ("Anchor item not provided") no longer leak through as display text. |
| 4 | Unanchored outfits get no fabricated anchor-based titles | **Fixed.** Adapter reports `anchorItem: ''`; `buildEditorialOutfitTitle` returns the outfit's own title as-is (regex fallback removed). |
| 5 | Garment imagery resolves from actual wardrobe records | **Fixed** (Build from closet) — by #2/#3/#4: no anchor row, every piece resolves by direct id, anatomy tiles show the real photo. No LookbookPage change needed. |
| 6 | Optional outfit roles may stay empty | PASS (unchanged; caveat: `ensureFootwearPresent` still deterministically adds footwear when missing) |
| 7 | Layering physically coherent | PARTIAL (structural only — one item per slot, suit dual-role normalization, duplicate-id rejection, weather-gated slots; no cross-slot physical-compatibility check; out of scope) |
| 8 | Styling commentary matches the selected garments | **Fixed.** Shared pure `amendWhyItWorksForItemChange` (additions append "Finished with the X."; removals "Worn without the X."); `ensureFootwearPresent` amends when it appends footwear; `updateOutfitAccessoriesLocally` amends for hat/bag toggles. No AI call. Trip rationale staleness out of scope (documents title/rationale as "left untouched"). |
| 9 | Outfit illustrations don't invent extra visible pieces | PASS at prompt level only (exclusivity rule, QUALITY_ADDENDUM "do not add…"; no post-generation image check) |
| 10 | Redundant textual outfit frameworks removed | **Fixed.** `<OutfitFrameworkView>` render + import removed from `LookResultCardView`; component deleted. Framework data is still persisted (D8) and still drives composition; only the redundant textual breakdown is gone. |

Two adapter tests were corrected with documented justification (CI triage rule, §11.1): they pinned the fabricated anchor. The accessories amendment is covered at the helper level (`amendWhyItWorksForItemChange` + `ensureFootwearPresent` tests); no DB-backed test exists for `updateOutfitAccessoriesLocally` itself.

### 03.5 Validation

- **Mocked/controlled:** unit tests pin the three prompt builders against the visualization contract, the D13/D14/D16/D31/D11 fixes, the D8 round-trip, the D15 regenerate inputs, and the 03.6 behaviors (test list below).
- **One representative paid live-generation test: PENDING Karim's device.** `OPENAI_API_KEY` is absent on this VM (checked Dec 7 — existence only, value never printed) and there is no `~/.config/openai`; Karim's saved photograph and actual wardrobe items live on his iPhone (local-first DB), not on the VM. Do NOT run numerous paid generations. Do NOT mark likeness visually resolved simply because the code attaches a photograph. If the configured model cannot adequately preserve likeness, document the limitation and available alternatives — Karim verifies the resulting likeness himself.

### Verification

Frontend `tsc --noEmit` clean; backend `tsc --noEmit` clean (backend touched only via the D31 re-export shim). Frontend Vitest full suite **100 files / 632 tests passed** (94/567 at 02C + 6 files, +65 tests). No tests weakened.

New/changed tests by commit:
- `9d6289c4` (D13+D14): `body-type-severity.test.ts`, `tier-sketch.prompts.test.ts`, new `closet-vision.prompts.test.ts` — 19 tests.
- `be7c5afb` (D31+D11): new `openai-request-builder.test.ts`, new `lib/ai/__tests__/openai-client.test.ts` — 6 tests.
- `6bd60559` (D16): `image-paths.test.ts` additions — 17 tests.
- `2045849e` (D15+D8): `outfits.repository.test.ts` (round-trip + sibling-merge), `outfits.prompts.test.ts` (stylistId in regenerate instructions) — 4 new tests.
- `68236349` (03.6): updated `closet-outfit-to-recommendation.test.ts` (anchor tests corrected + metadata-id test), new `look-result-card-helpers.test.ts` (5 tests: direct-id-beats-exact-title-match, stale-id fallback, real anchor row, no anchor row for generic fallback, unanchored end-to-end with real photo), new `outfit-utils.test.ts` (5 title tests), `closet-outfit-resolution.test.ts` (+7: amend helper 5 + footwear amendment 2), `LookResultCardView.test.tsx` (framework mock removed; new test asserting the framework breakdown never renders).
- Docs/contract commit: new `visualization-contract.test.ts` — 17 tests (request-shape validator 6, prompt-text validator 5, builder conformance 6 across all three builders × identity present/absent).

### Known limitations left open (not Phase 03 scope)

- D12 backend prompt/attachment mismatch (backend-only, retired).
- On-device `generateOutfits` ignores the abort signal.
- No concurrency limit on trip-day sketches on-device (closet limited to 3).
- Trip and closet sketch job state is in-memory only — after a relaunch, a pending trip job reports `failed`.
- No re-sketch for tier/look results from the UI (`GeneratedSketchPanel` has no `onAction`).
- No week-specific generation path — Week reuses path 1 through navigation (by design).
- Trip rationale staleness (see 03.6 #8).
- D17 residual: load-time API-service fallback cannot fill a headshot.

## 18. PHASE 04 — CORRECT THE THREE FUNCTIONALLY DEFECTIVE SURFACES (branch `project-swiss/phase-04-defects`, Dec 7, 2026)

**Scope:** 04.1 WeekPickerModal effect loop; 04.2 new-trip itinerary update loop; 04.3 /wardrobe-score unreachable; 04.4 Week planner rendering investigation (D32/D33). Nothing pushed or deployed. Do NOT merge without orchestrator review.

**Completion state (§11.2): Implemented → Automated verification.** Native verification and Product acceptance NOT claimed (no Mac mini / physical-device build in this phase). D32/D33 and Craft Pass 05 are explicitly NOT verified — see 04.4.

**Commits (4):** `e99db2b4` 04.1 · `273dc493` 04.2 · `da99aa39` 04.3 · `675313c4` 04.4 (device procedure).

**Process note:** Claude Code print mode cannot write in this VM environment (permission refused on every edit) — same as Phase 03. Claude was not used in this phase; the defects were investigated and fixed directly from the code (the investigation findings were already on record from the Phase 04 scoping read). Do not waste time retrying Claude writes.

### 04.1 WeekPickerModal effect loop — FIXED (`e99db2b4`)

Root cause: `getNextSevenDays()` builds a fresh array on every call, and that array was a dependency of the hydrate effect (`week-picker-modal.tsx`), so the effect re-ran on every render while the modal was open and `setReplacementCandidate(null)` cleared the "Replace planned outfit?" confirmation the instant it opened. Fix: `const days = useMemo(() => getNextSevenDays(), [visible])` — the 7-day window recomputes only when the modal opens, so the effect runs once per open and the confirmation stays until the user acts. The effect's "clear the candidate on open" behavior is unchanged (still correct).

Replace semantics verified at the storage layer (no change needed): `performAssignToWeek` → `assignOutfitToWeekDay` → `upsertWeekPlanItemForDay` deletes ONLY the week-plan row for that dayKey and inserts the new one — it does NOT touch saved outfits (separate table). Confirming a replace cannot delete the saved outfit. `handleMoveToDay` assigns to the new day, removes the old day's row, updates state, shows a "Moved to …" toast.

Regression tests — new `components/week/__tests__/week-picker-modal.test.tsx` (6 tests): confirmation appears on an occupied day; confirmation stays visible across re-renders until the user acts (the core regression — on old code it would never be visible); Yes calls `onSelectDay` with the occupied day; No returns to the day list without selecting; an open day selects directly with no confirmation; Cancel closes without selecting. Test-mock note: `Pressable` is mocked as a `<button>` that stops propagation (RN only fires the innermost Pressable; DOM events bubble), and `AppText` is mocked as a `<span>` per text (not a fragment — sibling texts would otherwise merge into one text node and `getByText` could never match either string).

### 04.2 New-trip itinerary update loop — FIXED (`273dc493`)

Two reinforcing causes, both fixed:
1. The parent passed an inline arrow per row (`onChangeSummary={(summary) => updateItineraryDaySummary(day.date, summary)}`) — a new function identity on every parent render — and the card's push-up effect depended on the callback, so it re-fired on every parent render.
2. `updateItineraryDaySummary` always returned a new array via `.map`, even for an identical value, so the parent always re-rendered.

Fix: (a) the card's `onChangeSummary` prop now takes `(date, summary)`, letting the parent pass its already-stable `useCallback` `updateItineraryDaySummary` directly; (b) the updater returns `prev` when the day is missing or the value is unchanged, so React skips the re-render. Either alone stops the loop in the real app; together they make it impossible even if a future caller passes an unstable callback. No latest-ref indirection in the card — that would diverge from `AnchorItemCard`'s established pattern (stable parent callback + callback in deps), which works because its parent passes a stable callback (see §11.7).

Also fixed in the same change (state ownership, same component): the card's local text was initialised once from the `summary` prop with no sync, so a parent replace of the itinerary (new PDF upload via `replaceItineraryDays`) left stale local text. A prop→state sync effect (`setText(summary)` on `[summary]`) was added — safe against a loop only because of the updater bail-out; the two changes are one fix, not two.

Regression tests: `ItineraryDayCard.test.tsx` — the edit test now asserts the `(date, summary)` call, and a new test pins the prop→state sync (parent replace updates the displayed text). `useTravelPlannerForm.itineraryDays.test.ts` — two new tests pin the same-array bail-out for an unchanged value and for an unknown date (both fail on the old `.map`-always code).

### 04.3 Wardrobe Score unreachable — FIXED (`da99aa39`)

The screen was built and routed (`app/(app)/_layout.tsx` registers `/wardrobe-score`, hidden from the tab bar with `href: null`) but nothing navigated to it. It now has a discoverable entry point: a "Wardrobe Score" `ClosetOptionRow` in the Closet Options accordion (`app/(app)/ClosetScreenView.tsx`), next to Fit Check, wired via a new `onWardrobeScorePress` prop from `app/(app)/closet.tsx` as `() => router.push('/wardrobe-score' as never)` — mirroring `onFitCheckPress`. The accordion itself only renders when the closet has items, so the row is gated the same way. No new top-level navigation tab. The route stays `href: null` (hidden, reached by navigation, like `/closet-fit-check`).

**No paid AI on open — verified by code read, not assumed.** The screen loads via `wardrobeScoreService.getScore(false)` → `computeWardrobeScoreLocally(db, { forceTrendRefresh: false })` → `computeWardrobeScoreShared(..., () => scoreTrendRelevanceLocally())`, and `scoreTrendRelevanceLocally()` (`lib/wardrobe-score-ai/trend-relevance-service.ts`) is a pure stub returning the fallback (`score: null`, `hasFallback: true`, `fallbackReason: 'Upload a style guide to enable trend relevance scoring.'`) — it makes no AI call and no network call (no `generateImage`/`openai`/`fetch` anywhere in the wardrobe-score lib/domain files). Essentials and versatility are pure math. Pull-to-refresh (`loadScore(true)`) hits the same stub, so it cannot trigger a paid call either. The "Trend score updates every 4 hours" note on the screen refers to the retired backend path. The runtime service resolves to the local-first implementation (`services/wardrobe-score/index.ts` — API fallback only if the `require()` throws).

No dedicated render test for the wiring (no `ClosetScreenView` test exists; the change is two lines verified by `tsc` — the new required prop fails the build if the coordinator forgets to pass it). The design-tracker Wardrobe Score row is updated in the same change (see below).

### 04.4 Week planner rendering (D32/D33) — investigated, no code defect found, procedure refined (`675313c4`)

**Third independent static trace found no defect.** Re-verified Dec 7, 2026: `components/cards/week-row-styles.ts` — `WEEK_DAY_ROW_STYLE` is `flexDirection: 'row'`, `alignItems: 'center'`, `width: '100%'`; date column fixed 48pt, `flexShrink: 0`; content `flex: 1`, `minWidth: 0`; trailing `flexDirection: 'row'`, `alignItems: 'center'`, `flexShrink: 0`; thumbnail wrapper fixed 56pt. `weekRowDividerStyle` returns only borderBottomColor/borderBottomWidth. No `gap` or `flexWrap` anywhere in `WeekDayCard.tsx`, `ClosetWeekDayCard.tsx`, or `week-row-primitives.tsx`. `ClosetWeekDayCard` mirrors the same structure. `WeekScreen.tsx:42` memoizes days correctly (`useMemo(() => getNextSevenDays(weekOffset), [weekOffset])`) and renders rows via `days.map(...)` inside `AppScreen scrollable` with a `View style={{ gap: spacing.lg }}` wrapper (vertical gap between rows only). **The row files are unchanged since the 02B pilot (`535dcdeb`).** No speculative layout change was made.

**Limitation documented:** the Atlas VM has no Mac, iOS Simulator, or physical device, so no native iOS check could be run here. The deliverable is the refined device procedure, `docs/week-planner-device-verification.md`: branch updated to `project-swiss/phase-04-defects` (pilot merged); D19 and the WeekPickerModal loop are now fixed in Phase 04, so a planned outfit changing/duplicating/returning after a remove — or a replace confirmation vanishing — is now a **Phase 04 regression**, not a known defect; §6 gains the occupied-day move regression check (confirmation must stay visible until Yes/No; a replace must not delete the saved outfit — verify in Looks); the RN Inspector fallback now names the evidence it must produce (RN Inspector frames for one stacked row + the installed revision from Settings → Build Information).

**Do NOT mark D32, D33, or Craft Pass 05 verified.** They close only when every check in that procedure has been run on a physical iPhone and its result recorded there.

### Verification

Frontend `tsc --noEmit` clean. Frontend Vitest full suite **101 files / 641 tests passed** (100/632 at Phase 03 + 1 file, +9 tests: 6 new WeekPickerModal, +1 ItineraryDayCard, +2 hook bail-out). No tests weakened. No backend files touched (backend tsc not run). No shared design primitives modified. No user data deleted or reset.

### Design-tracker updates (same change)

`docs/design-migration-tracker.md` — Wardrobe Score row: "In progress | Color sweep done (monochrome score tiers); information-design layout (rings, dimension bars) not yet rebuilt per Swiss information-design direction." → reachable from Closet Options in Phase 04 (§18); visual rebuild still for Phase 05.

### Known limitations left open (not Phase 04 scope)

- D19 (Week refresh overwrites planned outfits) — NOT fixed here; separate defect.
- D32/D33 — no code cause found in three static traces; native verification pending on Karim's iPhone.
- No dedicated render test for the Wardrobe Score wiring (see 04.3).

---

## 19. PHASE 05 — APPLICATION-WIDE SCREEN MIGRATION (branch `project-swiss/phase-05-migration`, Dec 7–8, 2026)

Migrate every remaining surface (35 partial + 32 legacy at start) to the Swiss Editorial design system, in priority order: highest-traffic first (main tabs and primary screens), then remaining partial surfaces, then legacy surfaces. One surface (or a small logical group) per commit. Do NOT merge into `local-first/migration` — the orchestrator reviews/merges. Do NOT push, deploy, or delete cloud data.

### 19.0 Phase 05 "Complete" criteria (coordinator, recorded for Karim's review)

A surface is **Complete** in the §2 inventory when it fully complies with the 02A contracts (no raw `fontSize`/`fontWeight`, interaction hierarchy applied, modal/sheet patterns applied, theme tokens, no off-scale radius except documented exceptions), the Phase 02 acceptance criteria are addressed in code (Dynamic Type, VoiceOver labels, Reduced Motion, image containment, gesture arbitration, safe areas, keyboard handling, draft preservation, stable list identity, image memory management, theme readiness, localization readiness), no known gaps remain in the surface's scope, and `tsc` + tests pass. Native verification and Product acceptance remain separate §11.2 states pending Karim's iPhone; they do not block "Complete" in the inventory. Do NOT mark anything Native verification or Product acceptance (no device access). Do NOT mark Craft Pass 05 complete.

### 19.1 Auth group — 4 Legacy → Complete (`8d17c0ef`)

Auth welcome, Sign in, Sign up, Forgot password. 5 files, +112/−252. All submit/social buttons (hand-rolled Pressable pills, 999 radius, 54pt, bare ActivityIndicator, sansMedium 15 labels) → `PrimaryButton` (primary/secondary, icon, loading with Orbit + present-continuous label: "Signing in" / "Creating account" / "Sending reset link"; social labels stay static since the Orbit replaces the icon). `SocialButton` deleted; Apple/Google now PrimaryButton icon buttons (Apple's hardcoded `theme.dark` hex is exactly text/inverseText, so PrimaryButton primary renders identically). Eyebrows: `letterSpacing: 2` override removed → true eyebrow role (11pt Semibold, +0.8, uppercase); color override dropped (`accent` == `text`). `heroSmall` → `pageTitle`. Errors 13 → `secondaryBody` (the error-message role). Links 14 → `secondaryBody`. "Other sign-in options" 13 → `label`. Divider "or" 12 and footer fine print 11 → `metadata`. Body lineHeight overrides dropped. Back chevron + text links: raw Pressable → PressableScale with accessibilityRole/label, 44pt targets, layout in `containerStyle` (02C rule). Shared `TextInput`: password reveal toggle raw Pressable → PressableScale with "Show password"/"Hide password" label, 44pt target via hitSlop 13. Buttons 54pt pill → PrimaryButton regular 50pt `radius.sm`. Auth `_layout.tsx` `animation: 'fade'` left untouched — the design tracker records it as a deliberate, recently-tuned exception (lateral sign-in/sign-up switcher, not a hierarchical push). No behavior change: validation, auth calls, navigation identical.

### 19.2 Settings — Partial → Complete (`a2da6738`)

2 files (`app/(app)/SettingsScreen.tsx`, `app/(app)/BuildInfoSection.tsx`), +140/−371. All 18 hand-rolled Pressable buttons → PrimaryButton: API-key Save (primary) / Remove (**danger** — destructive credential removal, per the 02A danger precedent for "Remove" actions); model Save (primary) / Reset (secondary); Validate Models + all 9 migration/export/debug actions (secondary, loading with Orbit + present-continuous label, ellipsis dropped per the button-processing rule); View Auth Event Log / Clear row (containerStyle flex: 1 on the first). Buttons 48pt → PrimaryButton regular 50pt; disabled 0.6 opacity is now the canonical 0.5 dim. Appearance options: raw Pressable → PressableScale with accessibilityRole/state (selected) and label; `flex: 1` moved to `containerStyle` (02C equal-width rule); option label 13 sansMedium → `label` role; description 10 → `metadata` (no role defines 10pt). Section titles: `sectionTitle` legacy alias → `itemTitle` (same resolved role, semantic name); screen title `heroSmall` → `pageTitle`. Slider endpoints + status messages 12 → `metadata`; slider value boxes 13 → `label`; field labels 13 sansMedium → `label`. Bare RN TextInputs (API key + 5 model fields, `fontSize: 14` literal) → shared TextInput component (body-role typed text, focus border, password reveal toggle on the API-key field); `fieldInputStyle` deleted. BuildInfoSection: its two PressableScale buttons carried the 02C `flex: 1`-in-`style` trap (never equal) → PrimaryButton secondary "Check connectivity" (loading) + primary "Copy diagnostics", both containerStyle flex: 1; copyMessage 12 → `metadata`. Card-per-section structure kept (each is a genuinely self-contained functional unit, per the design tracker). No behavior change: all hooks, handlers, copy identical. `SensitivitySlider` and `PropertyRow` were already migrated (verified by grep — no raw violations). No Settings screen tests exist.

### 19.3 Looks library — Partial → Complete (`4a4a9bdf`)

5 files (`app/(app)/LooksScreen.tsx`, `LooksFavouritesTab.tsx`, `LooksHistoryTab.tsx`, `LooksFilterPills.tsx`, `components/cards/outfit-result-card.tsx`), +53/−74. Hand-rolled Favourites/History tab switcher → `SegmentedControl` (44pt, sliding pill, displayLabels "Favourites"/"History"; container 14→radius.sm, pill 11→radius.sm); `heroSmall` → `pageTitle`; unused `theme`/`staticTheme` removed from LooksScreen. Filter pills: raw Pressable → PressableScale with accessibilityRole/state (selected) + label; `borderRadius: 999` → `radius.pill`; label 12 sansMedium + letterSpacing 0.3 → `label` role (13/18 Medium); stale comment corrected — `theme.accent` is ink (= text), NOT "(orange)". Favourites tab: `sectionTitle` → `itemTitle` ("From your closet"). History tab: RetentionNotice 12 → `metadata`; "All looks loaded" 12 + letterSpacing 0.5 → `metadata`. Outfit result card: card radius 28 → `radius.lg` (on-scale; deliberate visual change, native check owed); date 12 → `metadata`; delete Pressable → PressableScale, accessibilityRole="button", hitSlop 12 (20pt icon → 44pt), minHeight/minWidth 36 removed; title `display` legacy alias → `sectionHeading` (same resolved role); eyebrow redundant `accent` color dropped; "Add to week" quiet button (999 pill, 46pt) → PrimaryButton secondary compact with calendar icon. The `Link asChild` Pressable around the title is kept as a **documented exception** (expo-router's Link asChild requires a pressable child to clone its onPress into; the tap navigates, so navigation itself is the feedback) — it is the only remaining `<Pressable` in the five Looks files. `ClosetOutfitFavouriteCard` was already clean (no violations). No behavior change: filters, tabs, viewer wiring, delete/add-to-week handlers identical.

### 19.4 Fashion + Hairstyle trend reports — Fashion trend report Legacy → Complete; Haircut planner Legacy → Partial (`fa37be9e`)

2 files (`components/cards/fashion-trend-report-modal.tsx`, `components/haircut/HairstyleTrendReportModal.tsx`), +179/−135. Static light-only `theme` import → `useTheme()` in every component (main, InfoModal, TrendRow, FeedbackButtons, FullscreenFeedbackButtons, ColorSwatchRow, ColorSwatchCard). `heroSmall` → `pageTitle`; formality/classification badges and the "Season's Hottest Colors" eyebrow drop their letterSpacing/color overrides → true eyebrow role; trend/style names 15 sansMedium → `itemTitle`; summaries 13 → `secondaryBody`; stale note 12 italic → `metadata` (keeps the Switzer-Italic font file, the correct way to get italics); "Scroll for more" 11 → `metadata`. InfoModal (centered dialog, radius 28, maxWidth 440) → canonical `BottomSheetModal` with itemTitle header + PressableScale close (the closet-picker-modal header/ScrollView pattern); sub-headings 14 sansMedium → `itemTitle`, bodies 13/19 → `secondaryBody`. All ActivityIndicators → VestureOrbit (small) / LoadingState for the full-screen loading state (label ends in a period per the loading-language rule; the colours "…" becomes "…together."). The white spinner on a colour swatch becomes a white Orbit. All raw Pressables → PressableScale with role/label/selected state: info + close buttons, thumbnail/swatch taps (labelled "View <name> illustration"), thumbs up/down (selected state). Radius: thumbnail 12 → `radius.lg`, swatch 14 → `radius.lg`, lifecycle badge + circular thumbs 999 → `radius.pill` token. Fullscreen viewer: close icon + entry name + feedback chrome move from `inverseText` (black in dark mode, invisible on the black canvas) to `onImageText` (fixed white in both appearances); entry name 15 → `itemTitle`. The viewer stays a deliberate full-screen Modal, not the Immersive Outfit Viewer: it shows a single-item sketch (`contain`), and trend sketches have no outfit-detail destination to wire the viewer with. Outer Modals stay deliberate full-screen presentations (a report is not a sheet). The `Math.max(insets.top, 50)` safe-area fallback is kept as-is: the nested-SafeAreaProvider fix needs a device check before the fallback can be dropped. No behavior change: feedback, prev/next, info sheet, loading/error/stale branches, colour "Best for you" marking identical. **Haircut planner is Partial, not Complete:** only its trend-report modal migrated; `app/(app)/HaircutPlannerScreen.tsx` (342 lines) still carries raw Pressables, ActivityIndicators, raw fontSizes, a 999 radius, and a static `theme` import — the planner screen itself is a separate remaining surface.

### 19.5 Week picker — Partial → Complete (`9b37dc5c`)

Centered legacy dialog → canonical `BottomSheetModal` (maxHeight 82% of screen, ScrollView list, closet-picker-modal pattern); day rows raw Pressable pill (999 radius) → `PressableScale` + `radius.pill` with role/label; static theme → `useTheme()`; confirmation card radius 22 → `radius.lg`; `sectionTitle` legacy alias → `itemTitle`; Yes/No PrimaryButtons `style flex: 1` → `containerStyle` (02C equal-width rule). No behaviour change. Test mocks updated for the new presentation (BottomSheetModal/PressableScale/theme-context); the 6 regression tests pin unchanged behaviour.

### 19.6 Profile menu sheet — Partial → Complete (`c0f29785`)

Hand-rolled Modal + Animated + PanResponder (hardcoded 200/280/160/220ms, Easing.quad, bouncy spring, no Reduce Motion, insets read outside the sheet's own native window) → canonical `BottomSheetModal`, which also fixes the known open item (insets could sit under the Dynamic Island; BottomSheetModal carries its own nested SafeAreaProvider). Rows raw Pressable with hand-rolled pressed background → `PressableScale` opacity-only with role/label. Navigation runs from `onDismissed` after the sheet exits (WeekDayActionsSheet pattern). No behaviour change. No ProfileMenuSheet test exists.

### 19.7 Profile — Partial → Complete (`86977b33`)

`ProfileSummaryCard` imported the static light-only theme object for one border colour; now resolves through `useTheme()`. Profile screen, ProfileSummaryCard and ProfileForm are now violation-free, so the Profile surface is Complete. No behaviour change.

### 19.8 Generation results + Multi-look results — both Partial → Complete; Outfit Details closed (`56e161ac`)

`app/results/[requestId].tsx` static theme → `useTheme()`; Cancel + Add-item-to-closet raw Pressables → `PressableScale` with role/label; 11pt dot badge 999 → `radius.pill`. `app/results/MultiLookResults.tsx`: last static theme uses → themeCtx (already on `useTheme()`); 'Look N of M' eyebrow letterSpacing 1.6 overrides removed → true eyebrow role (0.8 token). 29 MultiLookResults characterization tests pass. This also closes the Outfit Details surface: LookResultCardView + TierDetail were already violation-free (02B pilot + 02C fixes); the only remaining violations on that surface lived in the Results screen. No behaviour change.

### 19.9 Create sheet — Partial → Complete (`0c9b8f4f`)

Hand-rolled Modal + Animated + PanResponder → canonical `BottomSheetModal`. Rows raw Pressable with hand-rolled pressed background → `PressableScale` opacity-only with role/label; disabled dim on `containerStyle` (02C rule). Row title sansMedium 16 → `itemTitle`; description 13/18 literal → `secondaryBody` muted; sheet header `sectionTitle` → `itemTitle`. Navigation runs from `onDismissed` after the sheet exits, so the Generate Outfits modal never presents over a leaving sheet. No behaviour change. No CreateSheet test exists.

### 19.10 Crash screens — Partial → Complete (`9cd5a7a9`)

The ErrorBoundary fallback's hand-rolled Retry "button" was a View with `onTouchEnd` — no press feedback, no accessibility role, and a 16pt sansMedium label outside any role — replaced with `PrimaryButton` (label "Retry", onPress={retry}). Static theme import removed. The one remaining `fontSize` hit in `app/(app)/_layout.tsx` is the splash-shrink wordmark's animated size interpolation (the Wordmark's documented formula constant, not a role). The tab bar itself was already clean (typography.navigation labels, theme tokens). No behaviour change.

### 19.11 Outfit customization — Partial → Complete (`d8dca37f`)

Hand-rolled Modal + Animated + PanResponder (hardcoded 180/280/150/200ms, Easing.quad, bouncy spring, no Reduce Motion) → canonical `BottomSheetModal`. Hat/bag toggle rows raw Pressable with inline opacity dim → `PressableScale` with disabled + dim on `containerStyle` (02C rule) and selected state; hint 13pt literal → `secondaryBody` muted; row padding 12pt arithmetic → `spacing.md` (canonical row pattern). 'Generate variants' runs from `onDismissed` after the sheet exits. No behaviour change.

### 19.12 Immersive Outfit Viewer detail sheet — Partial → Complete (`a37a91ee`)

The sheet itself deliberately stays hand-rolled: it renders inside the viewer's own core-RN Modal, and a nested `BottomSheetModal` would open a second native window with its own backdrop, breaking the viewer's gesture arbitration. What changes: 'Outfit details' hand-rolled filled Pressable → `PrimaryButton` with icon; action rows raw Pressable with pressed background → `PressableScale` opacity-only with role/label; hardcoded 180/280/150/200ms + Easing.quad + default spring → motion tokens mirroring BottomSheetModal's own values (crossfade/modal, cubic out, inOut ease on exit, spring.standard). The backdrop stays a plain Pressable — the same as BottomSheetModal's own backdrop, which also carries no press feedback. No behaviour change.

### 19.13 Item image viewer — Partial → Complete (`5e174ca0`)

Title 15pt literal + hardcoded `#1C1C1E` → `itemTitle` role + `onImageInk` token (the fixed-ink token the Home pilot added for exactly this: chrome over a fixed canvas); close control raw Pressable → `PressableScale` opacity-only with role/label. The core-RN Modal stays deliberate — same pattern as the Immersive Outfit Viewer (Modal + nested SafeAreaProvider + GestureHandlerRootView, since insets inside a Modal's own native window can't be read from the outer provider). The `#F4F3F0` canvas stays a fixed value by design (same in both appearances). No behaviour change.

### 19.14 Closet-match preview sheet — Legacy → Complete (`d0ea608c`)

Hand-rolled Modal + Animated + PanResponder-free timed enter/exit (220/300/180/240ms, Easing.quad) → canonical `BottomSheetModal` with the local visible + `onDismissed` pattern (parent mounts conditionally and unmounts in `onClose`; exit animation plays before teardown, the WeekDayActionsSheet pattern). Rematch spinner ActivityIndicator → `VestureOrbit` standard; thumbs pills raw Pressable 999 → `PressableScale` `radius.pill` with role/label/selected state; close → `PressableScale` 44pt hitSlop 11; eyebrows letterSpacing 1.6/1.8 overrides → true eyebrow role; suggestion 14pt → `secondaryBody`; captions 12pt → `metadata`; confidence % 13pt Medium → `label` role; confidence-bar radius 4 → `radius.sm` (clamps to fully rounded on the 6pt bar); image frame radius 20 → `radius.lg`; LabelRow value 15pt → `body`. No behaviour change.

### 19.15 Build from closet config — Partial → Complete (`f32f442e`)

Centered legacy dialog (Modal + fade + 440pt maxWidth card, outer backdrop Pressable, inner tap-swallowing Pressable) → canonical `BottomSheetModal` (maxHeight 88%), which owns motion, Reduce Motion, drag-to-dismiss, safe-area insets, keyboard avoidance and backdrop. Formality rows raw Pressable with pressed background → `PressableScale` opacity-only with role/label/selected state, padding 12pt arithmetic → `spacing.md` (canonical row pattern); labels 13pt → `label` role; title `sectionTitle` legacy alias → `itemTitle`; hint 13/19 → `secondaryBody`; preferences TextInput 16pt literal → role-derived `INPUT_TEXT` (body), the same pattern the shared TextInput uses — the shared TextInput is single-line shaped, so the multiline 88pt field keeps the bare RN TextInput. Navigation stays close-then-navigate immediately, exactly as before: the destination is a pushed screen, not a modal stacked over this sheet, so there is no stacking risk to defer around (and the existing tests pin that immediate navigation). The old 440pt maxWidth is gone; the canonical sheet is full-width. Test mocks updated for the new presentation (BottomSheetModal mock per the established week-picker pattern; `textRoleStyle` stub) — **no test expectation changed; all 8 tests pass.** The first version of this commit deferred navigation to `onDismissed` (the CreateSheet pattern) and broke the test file — the unmocked real BottomSheetModal module failed to load under the test's partial react-native mock, and the deferred navigation contradicted the tests' pinned immediate-navigation contract. Reverted to immediate navigation (the behavior-preserving choice) and mocked the presentation instead.

### 19.16 Haircut planner — Partial → Complete (`462cec54`)

3 files (`app/(app)/HaircutPlannerScreen.tsx`, `components/haircut/HaircutGuideView.tsx`, `components/haircut/HaircutSwipeDeck.tsx`). HaircutPlannerScreen: static theme → `useTheme()` (screen + the three card/chevron sub-components); `heroSmall`/`sectionTitle` legacy aliases → `pageTitle`/`itemTitle`; trend link raw Pressable → `PressableScale` with `link` role; saved-sessions + delete spinners ActivityIndicator → `VestureOrbit` small; the three full-stage loadings (generating, more-loading, guide-loading) → `LoadingState`, with the real ready/total counts as its progress prop (the counts move off the label line into the progress line, per the loading-language rules); swipe hint 13pt → `secondaryBody`; error 13pt → `secondaryBody` danger; export message 12pt → `metadata`; BackChevron raw Pressable → `PressableScale` hitSlop 10; SavedHaircutCard raw Pressable → `PressableScale`, radius 16 → `radius.lg`, delete pill 999 → `radius.pill` with dim on `containerStyle` (02C rule); option/save labels 12–13pt Medium → `caption` role (tile captions). HaircutOptionCard grid: the `flexWrap` + 47%-width tile pattern is the prohibited layout from AGENTS.md (same regression the 02C ClosetOutfitOverviewGrid fix addressed) → explicit paired rows with an invisible `flex: 1` spacer for an odd final option; cards `flex: 1`, radius 20 → `radius.lg`. HaircutGuideView: static theme → `useTheme()` in all four components; eyebrow letterSpacing 1.6/2.4 overrides → true eyebrow role; bullets 13/19 + section bodies 14/20 + maintenance 13/19 → `secondaryBody`; angle labels 10pt → `caption`; angle tiles raw Pressable → `PressableScale` with role/label/selected state, radius 14 → `radius.lg`, pending spinner → `VestureOrbit` small; main image radius 20 → `radius.lg`; fullscreen Modal stays deliberate (the Immersive Outfit Viewer pattern) with its close → `PressableScale` and `'#fff'` → `onImageText`; the `Math.max(insets.top, 50)` fallback kept as-is per the Phase 05 first-batch note. HaircutSwipeDeck: static theme → `useTheme()`; card radius 24 → `radius.lg`; title `sectionTitle` → `itemTitle`; summary 13/18 → `secondaryBody`. The PASS/LIKE overlay stamps keep their 26pt Bold literals as a documented exception: they are rendered by react-native-deck-swiper itself, not AppText, and no role fits a stamp; their colours still come from the theme. No behaviour change. No haircut tests exist.

### 19.17 Wardrobe Score — Partial → Complete (`5bb48bfc`)

Static theme import removed everywhere: the module-level `BAND_COLOR` map becomes `bandColor(band, theme)`; TrendLabel, the stats row and the expand/try-again links all resolve colours through `useTheme()`. Local `Eyebrow` (10pt Medium, 1.6 tracking) → true eyebrow role; `heroSmall` → `pageTitle`; callout/highlight/fallback texts 13/19 → `secondaryBody`; expand links 12pt Medium → `label` role accent; 'Try again' 14pt Medium → `link` role accent; trend pill 999 → `radius.pill` with its label → eyebrow role; stat counts 18pt Medium → `itemTitle`; stat labels 10pt uppercase → eyebrow role; stat cells radius 12 → `radius.md`; item titles 13pt Medium → `label` role; rationales 12/17 → `metadata`; band description 13/19 + summary 14/21 → `secondaryBody`; metadata line 10pt uppercase → eyebrow role; refresh note 11pt → `metadata`; section and hero cards radius 20/24 → `radius.lg`; dimension-bar track radius 2 → `radius.sm` (clamps fully rounded on the 4pt bar); loading view → `LoadingState` ('Reviewing your wardrobe.'); the three raw Pressables (expand links, try-again) → `PressableScale` with role/label. No behaviour change. Three `fontSize` literals remain as documented exceptions: the ScoreRing numeral is proportional to its ring (0.3× its size, not a fixed role); the DimensionBar score value names `fontFamilies.semibold` explicitly per the `constants/theme.ts` rule for headline scores; the band name is a serif editorial word at 22 with no fitting sans role.

### 19.18 Onboarding — Partial → Complete (`9d328972`)

8 files (`app/OnboardingScreen.tsx`, `OnboardingStepName.tsx`, `OnboardingStepGender.tsx`, `OnboardingStepMeasurements.tsx`, `OnboardingStepNotes.tsx`, `onboarding-assets.tsx`, `onboarding-step-options.tsx`, `components/ui/selector-card.tsx`). OnboardingScreen: static theme → `useTheme()`; back Pressable → `PressableScale` with role/label; step counter 12pt → `metadata`; progress bar radius 99 → `radius.pill`; title `hero` legacy alias → `editorialDisplay` (the lineHeight 44 override was the role's own value, so it drops). StepName/StepMeasurements/StepNotes: static theme → `useTheme()` for placeholder colours. StepGender: non-binary raw Pressable → `PressableScale` with role/label/selected state; its 14pt underline text → `link` role, one role for both states with colour (not a weight swap) signalling selection, per the label-role rule. StepMeasurements: 'feet'/'inches' 11pt → `caption` role. onboarding-assets: swatch circle 999 → `radius.pill`; the module-level `ONBOARDING_INPUT_STYLE` const (static light-only theme, radius 18, 16pt literal) becomes the `useOnboardingInputStyle()` hook — theme-resolved, `radius.lg`, text from the role-derived body `INPUT_TEXT`. onboarding-step-options: `HAIR_OPTIONS` / `SKIN_OPTIONS` were module-level consts baking a light-only border fallback at import time → `buildHairOptions(theme)` / `buildSkinOptions(theme)`, called per render from OnboardingScreen. `SelectorCard` (shared primitive, touched because the onboarding surface renders through it): static theme → `useTheme()`; card radius 20 → `radius.lg`. No behaviour change. Two `fontSize` literals remain as documented exceptions: the role-derived `INPUT_TEXT.fontSize` in the onboarding input hook, and SelectorCard's decorative 36pt Bold placeholder initial (not text in any role). No onboarding tests exist.

### 19.19 Stylist chooser — Partial → Complete; Tier Detail + Second opinion closed (`91066f10`)

The 02C-deferred conversion: centered dialog (Modal + fade + 440pt maxWidth card, radius 28, backdrop Pressable + tap-swallowing inner Pressable) → canonical `BottomSheetModal` (maxHeight 88%), which owns motion, Reduce Motion, drag-to-dismiss, safe-area insets and backdrop. The pixel-based maxHeight note went with the old card — the sheet is a View-based presentation, so the percentage maxHeight bounds the ScrollView correctly (closet-picker-modal pattern). Stylist cards raw Pressable → `PressableScale` with role/label/selected state, radius 22 → `radius.lg`, headshot circle 48 → `radius.pill`; names `sectionTitle` → `itemTitle`; keywords 11pt + 0.2 tracking → `caption` role; subtitle 13pt → `secondaryBody`; error 13pt → `secondaryBody` danger; loading text 13pt → `secondaryBody`; close → `PressableScale` 44pt hitSlop 11. Result view: static theme → `useTheme()`; headshot circle 28 → `radius.pill`; name `sectionTitle` → `itemTitle`; 'Second Opinion' 12pt → `metadata`; quote card radius 16 → `radius.lg` (exact token match). The whole `components/second-opinion/` directory is now violation-free. This closes Tier Detail (the chooser was its last gap) and the Second opinion surface. No behaviour change. No second-opinion tests exist.

### 19.20 Tracker-only completions — measured clean, no code change (Dec 8, 2026)

The following surfaces were measured violation-free in the 05B pass and are marked Complete in the §2 inventory with no code change — their files already comply with the 02A contracts (roles, interaction hierarchy, modal/sheet patterns, theme tokens, on-scale radius) from the 02B pilots, 02C, and Phase 04:

- **Home** — `HomeScreen.tsx`, `HomeCards.tsx`, `weather-forecast-modal.tsx` all zero violations (the forecast sheet is a Home sub-surface, also Complete).
- **Week planner** — `WeekScreen.tsx`, `WeekDayCard.tsx`, `ClosetWeekDayCard.tsx` all zero violations. D32/D33 and Craft Pass 05 remain unverified (native verification still owed — see Known limitations).
- **Closet gallery** — `ClosetScreenView.tsx` (its one `fontSize` hit is the role-derived `SEARCH_TEXT.fontSize` from `textRoleStyle('body')` — a false positive) and `ClosetGrid.tsx` zero violations.
- **Style a piece** — `CreateLookRequestFormView.tsx`, `StartingPiecesSection.tsx`, `StartingPieceTile.tsx` zero violations; `starting-piece-entry-options.tsx` has one raw Pressable, the entry-option rows, which the 02B pilot documents as a legitimate specialised interaction (pressed-background feedback; converting would double the feedback). `StartingPieceDetailSheet.tsx` has one `fontSize` hit, the role-derived `INPUT_TEXT.fontSize` — also Complete as its own surface.
- **Outfit collection overview** — `ClosetOutfitOverviewGrid.tsx` zero violations except the one deliberate full-screen Modal (02C decision, documented).
- **Week day actions sheet** — `week-day-actions-sheet.tsx` zero violations.
- **Suggested-piece sheet** — `SuggestedPieceSheet.tsx` zero violations.
- **Closet item detail/edit** — `ClosetItemSheetView.tsx` zero violations except the one deliberate full-screen Modal (02C decision, documented).
- **Launch splash** — `brand-splash.tsx`, `splash-shrink-overlay.ts` zero violations.
- **Tab bar/splash-to-Home** — `app/(app)/_layout.tsx` has one `fontSize` hit, the splash-shrink wordmark's animated size interpolation (the Wordmark's documented formula constant, not a role — see §19.10); the tab bar itself is clean (typography.navigation labels, theme tokens).

### Verification

Frontend `tsc --noEmit` clean after every batch. Frontend Vitest full suite **101 files / 641 tests passed** after every batch (unchanged count — no new tests added, no tests weakened). No backend files touched. No shared design primitives modified. No user data deleted or reset. Ratchet baselines (§12): `fontSize` 407 → 311, `borderRadius: 999` 87 → 71, raw `<Pressable` 227 → 178, `<ActivityIndicator` 28 → 19, raw `<Modal` 25 → 24, numeric `duration:` 38 (unchanged), `radius.pill` refs 25 → 32 — every delta reconciles to the Phase 05 changes (see §12).

**Phase 05B verification (Dec 8):** frontend `tsc --noEmit` clean after every batch; frontend Vitest full suite **101 files / 641 tests passed** after every batch (unchanged count — no new tests added; one test file's mocks updated for the new BottomSheetModal presentation, no expectation changed — see §19.15). No backend files touched. One shared-primitive touch, minimal and noted (§19.18: `SelectorCard`). No user data deleted or reset. Ratchet baselines (§12): `fontSize` 311 → 251 (excluding the 13 `app-text.tsx` role-table definitions; 264 including them), `borderRadius: 999` 71/34 → 64/28, raw `<Pressable` 178/70 → 138/56, `<ActivityIndicator` 19/13 → 12/10, raw `<Modal` 24/23 → 17/16, numeric `duration:` 38 → 18, `radius.pill` refs 32 → 40 — every delta reconciles to the Phase 05B changes (see §12).

### Known limitations left open (not Phase 05 scope)

- **30 surfaces remain:** 6 Partial + 24 Legacy (§2). Priority order for the continuation: the remaining partial surfaces first (Generation loading, Build from closet loading, Build from closet lookbook, Outfit variants (closet), Add to closet, Confirmation dialogs), then the legacy groups (Travel Planner ×7, Outfit chat, Closet selection/search/sort/Options/pair, Fragrance ×2, Wardrobe analysis/recommendations, Toasts, Empty/error states, Ask a stylist form, Camera capture, Selfie review). Remaining Partial: Generation loading, Build from closet loading, Build from closet lookbook, Outfit variants (closet), Add to closet, Confirmation dialogs. Remaining Legacy: Closet selection picker, Ask a stylist (form), Outfit chat, Full outfit selfie review, Camera capture, Closet search, Closet sort/category filter, Closet Options panel, Closet pair mode, Share-to-Vesture fit check, Fragrance management, Fragrance recommendation, Wardrobe analysis, Wardrobe recommendations ("Help me pick"), Travel Planner + saved trips, New-trip itinerary cards, Trip mode, Trip anchors, Trip results, Trip day variants, Packing list, Toasts, Empty and error states.
- D19 (Week refresh overwrites planned outfits) — still open; not in Phase 05 scope.
- D32/D33 and Craft Pass 05 — still unverified; need the physical-device procedure in `docs/week-planner-device-verification.md`.
- The trend modals' `Math.max(insets.top, 50)` safe-area fallback — kept as-is; the nested-SafeAreaProvider fix needs a device check.
- The trend fullscreen viewer is NOT wired to the Immersive Outfit Viewer (no outfit-detail destination exists for trend sketches) — a product/architecture question, not a Phase 05 gap.
- No native/device verification exists anywhere in Phases 02–05. Physical-device acceptance remains Karim's step.

### Design-tracker updates (same change)

`docs/design-migration-tracker.md` — Auth screens row, Settings row, Looks row, Haircut planner row updated with the Phase 05 migration (recorded as "In progress" there, since that tracker's "Done" requires on-device verification; the re-audit tracker §2/§19 is the authoritative record of Phase 05 "Complete"); a Fashion trend report row added; the loading-language sweep parenthetical updated (auth buttons and trend modals no longer use bare ActivityIndicator).

**Phase 05B design-tracker updates (same change):** Week day picker modal row (was "Kept as-is" — now "In progress" with the BottomSheetModal migration noted), Look results row (Multi-look results + Tier Detail closures noted), Closet item detail/edit sheet row (violation-free except the deliberate Modal, noted), Wardrobe Score row (information-design rebuild now done in code, noted), Second opinion / stylist chooser row (was "Not started" — now "In progress" with the chooser migration noted), Haircut planner row (planner screen + guide view + swipe deck now migrated in code, noted), Onboarding row (was "Not started" — now "In progress" with the migration noted), Closet row (gallery measured clean, noted); the loading-language sweep parenthetical updated (haircut loadings and the Wardrobe Score loading are now `LoadingState`; the Closet-match rematch spinner is now `VestureOrbit`). Rows already "Done" there (Home, Week, Profile, Profile/menu sheet, Create sheet, Tab bar / root layout / splash) needed no change — the re-audit tracker §2/§19.20 records their Phase 05B completion.

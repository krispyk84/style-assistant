# Vesture Device QA — Bug Log

Bugs found via the e2e/device-qa Appium/XCUITest harness, tracked here so findings don't just live in chat scrollback. FIXED entries name the commit; NEEDS-TRIAGE entries are auto-logged on a step failure and are NOT confirmed bugs until the referenced screenshot/page-source is actually reviewed (in chat, not by a separate API call).

<!-- ENTRIES BELOW — newest first -->

## [FIXED] 2026-12-10 — Stylist recommended a dress shirt AND a turtleneck in the same look

**Found**: user-reported with screenshot — a generated look included both "Blue dress shirt" and "Navy turtleneck" as separate pieces.

**Root cause**: the only existing related rule was closetOnly-gated (so the default free-invention path had no neckwear rule at all) and directional (only fired for one specific slot assignment).

**Fix**: `fbe3b1e3` — new buildNeckTreatmentConflictRule(), called unconditionally for every generation mode; broadened the closet-feature and trip-planner flows' existing rules too. Single source of truth in domain/ai-prompts/, covering both backend and on-device generation paths.

**Caveat**: backend fallback path only gets this once these commits reach main/dev via the normal deploy pipeline — this branch isn't merged yet. On-device (primary) generation gets it on the next app deploy.

**Verified**: tsc clean (frontend + backend), full suite 201/1597 passing, 3 new tests. Not yet verified against a real generation call (requires an actual AI request to confirm the model honors the new rule).


## [FIXED] 2026-12-10 — Removed rotating-feeling quote from per-look pending sketch cards

**Fix**: `e18d89e8` — removed the static Sartorial Wit quote draw from GeneratedSketchPanel's pending state entirely (it wasn't a rule violation — each card drew one static quote once per mount, no timer — but reading as "rotating" across a multi-look carousel was unwanted regardless).


## [FIXED] 2026-12-10 — Closet Item Detail image carousel: swipe read as tap-to-zoom (fixes the previously-logged OPEN defect)

**Root cause**: a native horizontal ScrollView nested inside the tap-to-zoom PressableScale — JS-responder-vs-native-gesture-recognizer conflict, no distance/velocity gate. Same bug class SaveToClosetForm.tsx's own carousel already solved (PanResponder instead of nested ScrollView), though that carousel has no competing tap target.

**Fix**: `26010785` — replaced the ScrollView with a pure-JS PanResponder (dx>dy, |dx|>8 to claim), which negotiates correctly against the outer Pressable's responder claim via RN's standard termination-request protocol.

**Verified**: 15 tests (5 new, exercising the real gesture-gating logic directly — tap/vertical-scroll never claims, horizontal swipe claims, release advances/clamps the page). tsc clean, full suite 201/1594 passing. Deployed; on-device re-verification pending.


## [OPEN] 2026-12-10 — Closet Item Detail image carousel: swipe to next image zooms into immersive viewer instead

**Found**: user-reported live, with screenshot (Edit item screen, New Balance 204L Sneakers, 2-image paging carousel).

**Symptom**: swiping left/right across the item's image carousel to page to the second image instead triggers the tap-to-open-immersive-viewer gesture — the touch is being interpreted as a tap/zoom rather than a horizontal swipe, so the carousel can't be paged by touch.

**Status**: this is the previously-deferred `e5`/gesture-conflict item from the "Vesture — Sketch Synchronization & Image Gesture Fixes" report (horizontal swipe vs. tap-to-open-immersive-viewer in garment detail view), explicitly deferred until the wardrobe-aware generation work was finished. Not yet investigated or fixed — needs its own root-cause pass (gesture arbitration between the paging ScrollView and the tap-to-zoom handler), not a quick patch.


## [FIXED] 2026-12-10 — Stray 6th bottom tab ("closet-sco...")

**Found**: visible in every F01 screenshot's tab bar; independently spotted live by the user.

**Root cause**: `app/(app)/closet-scope.ts` is a plain utility module (`scopeItemsToWardrobe`), not a screen, sitting directly in Expo Router's route directory with no hidden `<Tabs.Screen href:null>` entry — Expo Router auto-registered it as an unlabeled 6th tab. Same bug class as an earlier `BuildInfoSection`/`useBuildInfo` fix on a different branch.

**Fix**: moved to `lib/wardrobes/closet-scope.ts`; updated its 3 import sites (no hidden-tab-entry band-aid — the file simply no longer lives in the route directory).

**Verified**: tsc clean, full test suite passing (201 files / 1586 tests). Not yet re-verified on-device (pending redeploy).


## [FIXED] 2026-12-10 — Bulk-add-to-wardrobe button overflows the viewport with a long wardrobe name

**Found**: F01 device run, screenshot review of `04-bulk-mode-full-closet.png` (run `2026-12-10T19-02-54`).

**Root cause**: `app/(app)/ClosetScreenView.tsx`'s bulk-commit button repeated the destination wardrobe's full name in its label ("Add N to <wardrobe>"), already shown once directly above it; `PrimaryButton`'s label `<Text>` had no truncation/shrink, so the button's width was unbounded by the wardrobe name's length.

**Fix**: `d6471d33` — concise "Add N piece(s)" label that never repeats the destination name, plus defensive `flexShrink`/`numberOfLines` hardening added to `PrimaryButton` for every caller, not just this one.

**Verified**: a dedicated long-name regression run, screenshot visually inspected (destination wraps across two lines, Cancel + commit both fully on-screen, no overlap), plus a permanent geometry hard-assertion now runs in every F01 pass.


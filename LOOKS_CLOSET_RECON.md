# Looks & Closet Recon — Project Swiss

**Worktree:** `~/workspace/vesture/style-assistant-swiss`, branch `local-first/migration` @ `c7dd72ab` (Phase 05 complete, 68/69 surfaces).
**Method:** read-only source trace at `c7dd72ab`. No source file modified. No device verification claimed anywhere in this report.
**Sources:** repo evidence below; ChatGPT advisory spec "Project Swiss — Looks, Closet & Local-First Wardrobe Intelligence" (canvas document in the "App UI Design Resources" thread, Dec 8, 2026); Karim's device report and screenshots (7 images, not available to this recon — the spec text is quoted where it grounds a claim).
**Contributors:** Looks map and Wardrobe Score deep-dive by parallel recon subagents (read-only, same worktree/commit); Closet map and root-cause trace by the coordinator.

## 0. Verdict up front

1. **The error Karim quoted is not from "Analyse my closet."** The string `Could not assemble outfits from your closet. Please try again.` is thrown only by the outfit-*assembly* path — "Generate 5 outfits" (Build from closet) — at `lib/closet-ai/closet-outfit-generation-service.ts:283` (local-first) and its backend twin `backend/src/modules/closet/closet-outfits.service.ts:374`. "Analyse my closet" fails with a *different* message in local-first mode (see §1.2). Karim's screenshot shows the assembly error, so the feature he actually hit was Build from closet — or he used that name for the whole Options area. Either way there are **two distinct broken features**, not one, and the fix plan must cover both.
2. **"Analyse my closet" is unported, not broken-by-regression.** In local-first mode it is delegated to the mock service, which unconditionally returns `UNAVAILABLE` (`services/closet/mock-closet-service.ts:268`). It never reaches any real computation. The backend implementation it would need is fully LLM-scored (`backend/src/modules/closet/closet-wardrobe-analysis.service.ts`), which is also the source of the score-fluctuation complaint.
3. **The assembly failure is a validation cliff, not a network or key failure.** The AI call succeeds and its response parses cleanly; `resolveChoiceOutfits` then drops *every* returned outfit, and the code throws instead of degrading. The strongest single suspect is a real shortlist overlap: on the default `smart-casual` tier, `knitwear` is offered for **both** `secondaryTop` and `thermalLayer`, so the model can pick the same sweater for two slots and every outfit that does so is rejected as an "illegitimate duplicate" (§1.4). Static reading cannot prove the runtime trigger; §1.5 lists exactly what instrumentation will.
4. **Wardrobe Score is already local-first and deterministic** — it is the wrong place to look for the fluctuation. Its composite is pure math over closet metadata (`domain/wardrobe-score/composite-score.ts`, weights 0.40 / 0.35 / 0.25, config v1.0.0) with the trend dimension permanently stubbed on-device. The fluctuating score is the *analysis* score (`ClosetAnalyseResponse.total_score`), which the LLM invents fresh on every uncached run (§4).
5. **Wardrobe Score and Analyse my closet are genuinely distinct today** — different data, different math, different UI — but they overlap enough that unification is a real product decision, not a foregone conclusion (§4.5, WP4).

---

## 1. Root cause — the closet-analysis failure

### 1.1 The two features, precisely

Both live in the Closet Options accordion (`app/(app)/ClosetScreenView.tsx:376-434`, gated on `itemCount > 0`; the first three rows additionally gated on `eligibleItemCount >= 10`):

| Row (UI label) | Hook / entry | Service call | Live behaviour at `c7dd72ab` |
|---|---|---|---|
| Analyse my closet | `useClosetAnalyzer.open()` (`components/closet/useClosetAnalyzer.ts:14`) → `ClosetAnalyzerModal` | `closetService.analyseCloset()` | **Always fails** — mock `UNAVAILABLE` (§1.2) |
| Generate 5 outfits | `useGenerateOutfits.open()` (`components/closet/useGenerateOutfits.ts:9`) → `GenerateOutfitsModal` → `router.push(/generate-outfits)` | `closetService.generateOutfits()` | **Fails with the quoted error** when resolution yields 0 outfits (§1.3) |
| Help me pick an anchor | `useHelpMePick.open()` → `HelpMePickModal` | `closetService.helpMePick()` | Ported local-first (`lib/closet-ai/closet-help-me-pick-service.ts`) — not in scope of the failure |
| Does this work in my closet? | Fit Check | `closetService` fit-check path | Not in scope |
| Wardrobe Score | `router.push('/wardrobe-score')` (`app/(app)/closet.tsx:188`) | `wardrobeScoreService.getScore()` | Works — fully local-first, deterministic (§4) |
| Pair two items | pair-select mode → `closetService.createPairedItem()` | local-first | Not in scope |

Wiring is in `app/(app)/closet.tsx:184-188,225-226`: `onAnalysePress={closetAnalyzer.open}`, `onGenerateOutfitsPress={generateOutfits.open}`, `onWardrobeScorePress={() => router.push('/wardrobe-score')}`, with `<ClosetAnalyzerModal hook={closetAnalyzer} />` and `<GenerateOutfitsModal hook={generateOutfits} />` mounted.

### 1.2 Feature A — "Analyse my closet": unported, mock-delegated

Service resolution (`services/closet/index.ts:12-21`): if `!canUseRealApi()` → `mockClosetService`; else try `require(local-first-closet-service)` → `localFirstClosetService`; on require failure → `apiClosetService`. `canUseRealApi()` (`lib/api/api-client.ts:78`) is `!appConfig.useMockServices && Boolean(appConfig.apiBaseUrl)` — true on Karim's phone (the Render URL is configured, even though Render is suspended), so the live service is `localFirstClosetService`.

`localFirstClosetService` (`services/closet/local-first-closet-service.ts`) spreads `...mockClosetService` and overrides CRUD, analyzeItem, classifyItemKind, matchItems, sketches, helpMePick, generateOutfits, generateOutfitVariations, updateOutfitAccessories, setOutfitFeedback, importProductFromUrl. It does **not** override `analyseCloset`. Its header comment states this explicitly (lines 12-15):

> Delegated to mockClosetService, not yet ported: analyseCloset (the Wardrobe Score feature — a separate AI flow built on domain/wardrobe-score/*, out of scope for this closet-outfit-generation cutover).

(Note: that comment is itself slightly misleading — the Wardrobe Score feature *is* ported, via its own service; what is unported is the *analysis* flow. See §4.5.)

The mock implementation (`services/closet/mock-closet-service.ts:268-270`):

```ts
async analyseCloset(): Promise<ApiResponse<ClosetAnalyseResponse>> {
  return { success: false, data: null, error: { code: 'UNAVAILABLE', message: 'Closet analysis is not available right now.' } };
}
```

`useClosetAnalyzer.handleAnalyse()` (`components/closet/useClosetAnalyzer.ts:29-37`) surfaces `response.error?.message` verbatim into the modal's error view (`ClosetAnalyzerModal.tsx` `ErrorView`, "Try again" → `refresh()` → same call → same failure, indefinitely). So "Analyse my closet" in local-first mode **cannot succeed**; its user-visible error is `Closet analysis is not available right now.` — not the string Karim quoted.

What the port would need to replace: the backend analysis (`backend/src/modules/closet/closet-wardrobe-analysis.service.ts:26`, route `POST /closet/analyse`, `backend/src/modules/closet/closet.routes.ts:27`, client `services/closet/api-closet-service.ts:175-179`). It loads all items, requires ≥10 non-accessory/non-shoe items (`ANALYSE_EXCLUDED_CATEGORIES`, lines 17-21), builds an item index, computes a `closetHash`, and either reuses a cached snapshot (hash match → advisory-only LLM call) or runs a full LLM analysis (`runFullAnalysis`, 2 attempts, feature `closet-analyse`) that returns `total_score`, five `sub_scores`, `summary`, `deficient_category`, `excess_category`, and per-stylist (`vittorio`, `alessandra`) recommendations. The response type is `ClosetAnalyseResponse` (`types/api.ts:640-660`), which also carries `delta` (vs previous snapshot) and `closet_hash`. The local DB already has the matching table `closet_analysis_snapshots` (`lib/db/schema.ts:131-150`: `closetHash`, `itemCount`, `totalScore`, five sub-scores, `summary`, `deficientCategory`, `excessCategory`, `itemSignatures` JSON, `createdAt`) — but it is referenced **nowhere else** in `lib/`, `app/`, `services/`, or `components/`: no repository, no reader, no writer. Dead schema prepared for a port that never happened.

Saved analysis results: none exist locally (nothing ever writes the snapshot table on-device). On the retired backend, snapshots lived in Postgres (`closetAnalysisRepository`); whether Karim's historical snapshots survive there was not verified in this recon and must be checked before any migration claim. Do not assume they are recoverable.

### 1.3 Feature B — "Generate 5 outfits": the quoted error, exact failing path

Full call chain for the error Karim's screenshot shows:

```
Closet Options → "Generate 5 outfits" (onGenerateOutfitsPress)
  → GenerateOutfitsModal (components/closet/GenerateOutfitsModal.tsx)
    → "Create N looks" → router.push(buildGenerateOutfitsHref(formality, additionalDetails, count))
      → /generate-outfits (app/generate-outfits.tsx)
        → useGenerateOutfitsResults.loadOutfits() (app/useGenerateOutfitsResults.ts:44-62)
          → closetService.generateOutfits({ formality, weatherContext, trendiness, fragranceVariety, hemisphere, region, additionalDetails, count })
            → localFirstClosetService.generateOutfits (services/closet/local-first-closet-service.ts)
              → generateOutfitsLocally(request, db, recordAiUsage) (lib/closet-ai/closet-outfit-generation-service.ts:199)
                → getClosetItems(db); MIN_WARDROBE_SIZE = 10 guard (line 204)
                → buildOutfitSlotShortlists(...) + buildAccessoryShortlist(...) (domain/closet/closet-outfit-builder.ts:264)
                → required-slots guard: footwear + bottoms + primaryTop must be present (lines 232-234)
                → openAiClient.createStructuredResponse({ schema, jsonSchema, instructions, userContent, model: gpt-4o-mini (default, Settings-overridable) })
                → resolveChoiceOutfits({ outfits: aiResult.outfits, idsBySlot, ... }) (domain/closet/closet-outfit-resolution.ts:54)
                → if (resolved.length === 0) throw new Error('Could not assemble outfits from your closet. Please try again.')  ← line 283
              → toErrorResponse('CLOSET_OUTFITS_INVALID', error) → { success: false, error: { code, message } }
            → useGenerateOutfitsResults: setError(response.error?.message) + setStage('error') (lines 56-59)
              → /generate-outfits error stage renders the message verbatim with a retry
```

The backend twin is identical in structure: `backend/src/modules/closet/closet-outfits.service.ts:374` throws `HttpError(502, 'CLOSET_OUTFITS_INVALID', 'Could not assemble outfits from your closet. Please try again.')` on the same `resolved.length === 0` condition. The backend path cannot be live on Karim's phone (Render is suspended; an API fallback would fail with a network error, not a 502 from the backend), so the local-first throw site at `lib/closet-ai/closet-outfit-generation-service.ts:283` is the one that produced the screenshot.

What the throw site **rules out**:
- Missing BYOK key, network failure, OpenAI outage, timeout, retired model: `createStructuredResponse` (`lib/ai/openai-client.ts:147-180`) throws its own distinct errors for those (`OPENAI_TIMEOUT` / `OPENAI_UNAVAILABLE` / `OPENAI_REQUEST_FAILED` with HTTP status / `OPENAI_IMAGE_*`), and `parseStructuredResponse` (`lib/ai/openai-response-parser.ts:29-66`) throws `OPENAI_INVALID_RESPONSE` (empty) or `OPENAI_SCHEMA_MISMATCH` (shape). None of those messages is the quoted string. The quoted error is reachable **only** after a successful AI call whose response parsed cleanly against the zod schema.
- Missing wardrobe items: the `< 10 items` guard (line 204) and the missing-required-slots guard (lines 232-234) throw different messages (`Add at least 10 closet items…`, `Your closet needs footwear, bottoms, and a top…`).
- Sketch failures: sketches are attached progressively and independently (`attachSketchesProgressive`, lines 160-197); a failed sketch degrades one outfit to `sketchStatus: 'failed'`, never aborts the batch.

So the failure is strictly: **the model returned ≥1 well-formed outfit (schema `minItems: 1`), and `resolveChoiceOutfits` dropped every single one.**

### 1.4 Why `resolveChoiceOutfits` can drop everything — the four rejection conditions

`resolveChoiceOutfits` (`domain/closet/closet-outfit-resolution.ts:54-108`) drops an outfit when:

1. **No chosen entries** — every `chosenIds` value is `null`. Ruled out in practice: the JSON schema (`domain/closet/closet-outfit-schemas.ts:72-113`, `buildClosetOutfitsChoiceJsonSchema`) is sent with `strict: true` (`domain/ai-prompts/openai-request-builder.ts:32-57`, `response_format: { type: 'json_schema', json_schema: { strict: true, ... } }`), and required slots are non-nullable enum strings. The model cannot return all-null under strict mode.
2. **An ID not in its slot's valid set** — `validIdSets.get(slot)?.has(id)` fails. Ruled out in practice for the same reason: each slot's enum is exactly `idsBySlot[slot]`, the same object the resolver checks against.
3. **Illegitimate duplicate** — the same non-suit item ID chosen for two different slots. **Not prevented by the schema.** Each slot's enum is independent; nothing stops the model from picking item X for both `secondaryTop` and `thermalLayer` when X is in both enums. This is the only rejection condition the schema does not already rule out — and it is reachable by construction on the default tier (below).
4. **Exact-duplicate outfit set** — same final item set as an earlier outfit. Cannot produce 0 on its own: the first copy always survives.

**The concrete overlap.** `SLOT_GROUPS` (`domain/closet/closet-taxonomy.ts:150-161`) is slot-disjoint across slots except `suit` (bottoms + secondaryTop, handled by the suit dual-role normalization in the resolver, lines 74-82). But `TIER_SLOT_RULES` (`domain/closet/closet-taxonomy.ts:207-245`) widens groups per tier, and for **`smart-casual`** — the default formality (`useGenerateOutfits.ts:6`, `open()` resets to `'smart-casual'`, line 11; `GenerateOutfitsModal` defaults likewise) — `secondaryTop` allows `['blazer', 'knitwear']` (line 224, with the comment "A thin sweater can stand in as the secondary top itself") while `thermalLayer` allows the base `['knitwear', 'cardigan', 'hoodie', 'overshirt', 'vest']` (line 155). A knitwear item (thin sweater) is therefore offered in **both** slots' enums. The model picks the same sweater for both slots — a natural, even prompt-endorsed choice — and the resolver drops the outfit. If the wardrobe has few blazers/knitwear options, or the model systematically prefers the same sweater, all 5 outfits can be dropped the same way. `business` has no such overlap (secondaryTop `['blazer']`, thermalLayer `['knitwear']`); `casual` has none either (secondaryTop base `['blazer','suit']`). The defect is specific to the default tier, which is consistent with Karim hitting it on a first/default attempt.

**Contributing gap (defense-in-depth).** The zod parse-time schema (`closetOutfitsChoiceResponseSchema`, `closet-outfit-schemas.ts:37-42`) is looser than the generation-time JSON schema: `chosenIds: z.record(z.string(), z.string().nullable())` enforces neither enum membership nor required-slot non-null. The JSON schema constrains the model; the zod schema is the only parse-time validator; the resolver is the only place ID validity is enforced — and it fails **closed** (drop the outfit) rather than repairing (e.g. dropping the duplicated slot and filling it deterministically via the existing `fillMissingRequiredSlots`, `closet-outfit-builder.ts:386`). A single model deviation therefore destroys the whole batch instead of one outfit.

**Count nuance.** The modal offers count 1 / 3 / 5 (`useGenerateOutfits.ts:7`). With count 1, a single rejected outfit produces the error; with count 5, all five must be rejected. The recon could not determine which count Karim used — if it was 1, the bar for reproducing this is much lower than "the model failed five times."

### 1.5 What would prove the trigger (instrumentation, not speculation)

Static reading cannot distinguish between the remaining hypotheses (systematic cross-slot duplicate vs. a strict-mode enforcement gap on the device's model/config vs. a degenerate shortlist). Before or alongside the fix, log on the failure path in `generateOutfitsLocally` (and the backend twin): the raw `aiResult.outfits`, the `idsBySlot` map, and a per-outfit rejection reason (empty / invalid-id / duplicate / duplicate-set). That turns the next failure into a one-line diagnosis. Do not ship a fix that merely retries the same request — a deterministic model preference will fail identically on retry, at Karim's expense.

### 1.6 What was previously server-side vs. local (analysis + assembly)

| Operation | Previously server-side | Now on-device at `c7dd72ab` |
|---|---|---|
| Outfit assembly (shortlists, AI choice, resolution) | `backend/.../closet-outfits.service.ts` | Ported: `lib/closet-ai/closet-outfit-generation-service.ts` + shared `domain/closet/*` |
| Outfit sketches | Backend image generation | Ported: `lib/closet-ai/closet-outfit-sketch-service.ts` (progressive, concurrency 3) |
| Analyse my closet (scores + stylist text) | `backend/.../closet-wardrobe-analysis.service.ts` (LLM-scored) | **Not ported** — mock `UNAVAILABLE` (§1.2) |
| Wardrobe Score | `backend/.../wardrobe-score/*` | Ported: `lib/wardrobe-score-ai/*` + shared `domain/wardrobe-score/*` (§4) |
| Help Me Pick | Backend | Ported: `lib/closet-ai/closet-help-me-pick-service.ts` |
| Item analyse / classify / match / sketches | Backend | Ported: `lib/closet-ai/closet-ai-service.ts`, `closet-sketch-service.ts` |
| Closet CRUD | Backend (Postgres) | Ported: SQLite `closet_items` via `lib/db/repositories/closet-items.repository.ts` |

---

## 2. Looks implementation map

(Source: parallel recon subagent, verified against the worktree at `c7dd72ab`.)

### 2.1 Structure

- **Route:** `app/(app)/history.tsx:1` re-exports `LooksScreen`; registered as the `history` tab titled "Looks" (`app/(app)/_layout.tsx:264-266`). Tab/section files are hidden from routing (`_layout.tsx:291,313-315`, `href: null`).
- **Shell:** `app/(app)/LooksScreen.tsx` — `AppScreen scrollable` (line 113), `pageTitle` "Looks" (line 117). On every focus it resets to Favourites and reloads (`useFocusEffect`, lines 66-76).
- **Tabs:** shared `SegmentedControl` (`components/ui/segmented-control.tsx`, 44pt, sliding pill), wired at `LooksScreen.tsx:120-126`, options `['favourites','history']` → "Favourites" / "History". History loads lazily on first tap (lines 78-84); infinite scroll via `handleScroll` (lines 86-103, 300px from bottom, `loadMore()`).
- **Filter pills:** `app/(app)/LooksFilterPills.tsx` — generic horizontal `ScrollView` of `PressableScale` pills (`radius.pill`, `label` role). Two rows (`LooksScreen.tsx:128-141`), each tab keeping **independent** filter state (lines 39-44, 106-109):
  - Formality: `TIER_FILTER_OPTIONS` (lines 27-30): All + `business` / `smart-casual` / `casual` (`types/look-request.ts:7`), labels via `formatTierLabel` (`lib/outfit-utils.ts:19-25`).
  - Season: `SEASON_FILTER_OPTIONS` (lines 32-38): All Seasons, Spring, Summer, Fall, Winter.
  - Filtering is client-side, in-memory: Favourites `LooksFavouritesTab.tsx:38-41` (`recommendation.tier` + `input.weatherContext?.season`); History `LooksHistoryTab.tsx:56-60` (same, with an untyped `(c.input as any)` cast at line 58). Closet-generated favourites have no season, so only the tier filter applies (`LooksFavouritesTab.tsx:71-75`).
  - Empty states: "No matches" vs "No saved outfits" / "No generated looks" with a "Create a look" CTA to `/create-look`. History shows a retention notice (lines 20-28): only the 50 most recent generated looks are kept.

### 2.2 Cards and actions

- **Favourites tab** (`LooksFavouritesTab.tsx`): AI favourites → `OutfitResultCard` (`components/cards/outfit-result-card.tsx`, lines 96-108); closet favourites → `ClosetOutfitFavouriteCard` (`components/cards/ClosetOutfitFavouriteCard.tsx`) under a "From your closet" `itemTitle` heading (lines 112-124).
- **History tab** (`LooksHistoryTab.tsx:126-150`): `OutfitResultCard` only, `dateLabel="Created <Mon D>"`, delete disabled while that request is deleting.
- **`OutfitResultCard` shows:** tier eyebrow + season, date line, sketch via `RemoteImagePanel` (`contain`, minHeight 400), editorial title + 1-line subtitle. Actions: **Delete** (trash icon top-right → `onDelete`); **View details** (title `Link` → Tier Detail; sketch tap → Immersive Outfit Viewer via a swipeable `viewerLooks` collection, e.g. `LooksFavouritesTab.tsx:51-66`); **Add to week** (`PrimaryButton` secondary compact, calendar icon → `onAddToWeek`). **No Compare, no Customize, no Save** on this card (grep-verified zero hits; "Save" is absent because the card only renders already-saved/history items).
- **`ClosetOutfitFavouriteCard` shows:** compact row — 56px 3:4 sketch thumb, editorial title, "Tier · from your closet". Actions: trash "Remove from favourites" only (line 59); tapping the row opens the Immersive Viewer directly — **no Outfit Details route exists for closet outfits** (header comment, lines 14-18: "the pieces ARE the real closet items already").
- **Handlers:** Favourites delete → `useFavouritesData.handleDelete` / `handleDeleteClosetFavourite` (`useFavouritesData.ts:73-96`, optimistic removal with undo, commit via `deleteSavedOutfit(id)` / `deleteSavedClosetOutfit(id)`). History delete → `useHistoryData.handleDelete` (`useHistoryData.ts:127-144`): `outfitsService.deleteOutfitFromHistory(requestId)` — removes **all tier cards of that request**. Add to week (both tabs) → `useHistoryActions.setWeekPickerItem` → `WeekPickerModal` (`LooksScreen.tsx:146-150`) → `handleAssignToWeek` (`useHistoryActions.ts:13-26`) → `assignOutfitToWeekDay(...)` (`lib/week-plan-storage.ts:93`).

### 2.3 Data sources (all local-first)

- **Favourites:** local SQLite via `lib/saved-outfits-storage.ts` → `lib/db/repositories/saved-outfits.repository.ts`, table **`savedOutfits`** (`lib/db/schema.ts:240`). AI favourites `source='create-a-look'`; closet favourites same table, `source='closet-only'` (`lib/closet-outfit-storage.ts:1-11`). One backend-adjacent wrinkle: favourites whose sketch was still `pending` at save time are hydrated via `outfitsService.getOutfitResult(requestId)` and written back (`useFavouritesData.ts:47-60`); sketch URLs are otherwise rebuilt as `${apiBaseUrl}/outfits/${requestId}/sketch/${tier}` when not in mock mode (`saved-outfits-storage.ts:34-41`) — inert while Render is suspended.
- **History:** `outfitsService.getOutfitHistory({page, limit})` (`useHistoryData.ts:63`), page size 5, flattened one card per tier (`flattenToHistoryCards`, lines 23-37; id = `${requestId}:${tier}`). Service resolution (`services/outfits/index.ts:21-38`): local-first primary (`local-first-outfits-service.ts:160-176` → `findOutfitHistory`, `lib/db/repositories/outfits.repository.ts:320-346`, tables **`outfitResults` + `outfitRequests` + `tierResults`**, newest first); API fallback if the local module fails to load; mock if no real API is configured. Delete likewise: local `deleteOutfit` deletes the `outfitRequests` row (`outfits.repository.ts:346-350`); API path is `DELETE /outfits/{requestId}`.
- **Week assignment:** local SQLite table **`weekPlanItems`** (`lib/db/schema.ts:256`).

### 2.4 Routes to canonical Outfit Details

`buildTierHref(tier, requestId, input, recommendation)` (`lib/look-route.ts:96-124`) returns `{ pathname: '/tier/[tier]', params: {...} }` — full input + recommendation travel as route params (no fetch on arrival). `app/tier/[tier].tsx` re-exports `TierDetailScreen`, which renders the canonical `LookResultCardView` with **no** `onSave`/`onAddToWeek`/`onCustomize` props (`app/tier/TierDetailScreen.tsx:106-139`) — only Second Opinion, love/hate feedback, match thumbs, and `onViewImage` with `openedFromLookIds`. Two entry points from Looks use the same href: the card title `Link` and the Immersive Viewer's `detailHref`. Closet favourites have no detail route (§2.2). `LookResultCardView` (320 lines): editorial title + tier metadata; `GeneratedSketchPanel`; Save / Add to week only when the caller passes them; "Customize look" only when `onCustomize` is passed (only Build from closet wires it today); `PiecesGrid` + `StylistsNote`; Love it / Not for me + Second opinion; "Ask about this look" → `/outfit-chat`; "Review my outfit" → selfie-review.

### 2.5 Legacy vs migrated

Tracker status: **Looks library is Complete** (`VESTURE_MIGRATION_TRACKER.md:51,53`; §19.3, lines 703-705: Phase 05 `4a4a9bdf` — hand-rolled tab switcher → `SegmentedControl`; `heroSmall` → `pageTitle`; filter pills raw Pressable → `PressableScale` + `radius.pill` + `label`; card radius 28 → `radius.lg`; delete → `PressableScale` hitSlop 12; "Add to week" 999-pill → `PrimaryButton` secondary compact). `ClosetOutfitFavouriteCard`'s 3 violations were fixed in the 05C straggler sweep (§19.28).

Remaining residue (grep-verified): **one raw `<Pressable>`** — `outfit-result-card.tsx:86`, the `Link asChild` title wrapper, a documented exception (expo-router requires a pressable child). **Zero** `fontSize`, `borderRadius: 999`, `ActivityIndicator`, or raw `<Modal>` hits across all six Looks files. Pre-Swiss copy still present: History retention notice (`LooksHistoryTab.tsx:22-26`) and the untyped `(c.input as any)` cast at line 58.

**Why Karim still sees "old design language" despite "Complete":** Phase 05 migrated the *tokens* (typography roles, radii, controls, sheets) but did not change the *information architecture* — the oversized vertically stacked cards, 400pt-minimum sketch, repeated per-card "Add to week" buttons, two rows of pill filters, and prominent red delete icon are all still there, now rendered with compliant tokens. ChatGPT spec §1 names exactly these as the remaining problems. "Complete" in the tracker means "complies with 02A contracts", not "redesigned". The Looks gallery redesign (WP2) is a new design pass, not a migration cleanup.

### 2.6 Backend calls from Looks paths

Normal operation makes **zero** backend calls. The API service is only a fallback if the on-device module fails to load (`services/outfits/index.ts:27-36`); its paths are `GET /outfits/history`, `DELETE /outfits/{requestId}`, `GET /outfits/{requestId}` (`services/outfits/api-outfits-service.ts:60-107`). `getOutfitHistory`/`getOutfitResult` fall back to the mock service on HTTP/NETWORK/NOT_FOUND errors; `deleteOutfitFromHistory` has no mock fallback. No Supabase calls from any Looks path.

---

## 3. Closet implementation map

### 3.1 Structure (top to bottom)

Outer shell `app/(app)/closet.tsx` (coordinator) renders `ClosetScreenView.tsx` (view). Order on screen:

1. **Clothing / Fragrances segmented control** — `closet.tsx:28`, `CLOSET_SECTION_OPTIONS = ['Clothing','Fragrances']`; a pure render switch (`closet.tsx:38-41`). Fragrances render via `FragranceClosetSection` (`app/(app)/FragranceClosetSection.tsx`).
2. **"My Closet" heading** — in `ClosetScreenView` header content (with item count). Per ChatGPT spec §2 it sits *beneath* the collection selector — one of the hierarchy complaints.
3. **Search** — toggle + `TextInput` (body role), single-column search-results list (brand/title rows) when open (`ClosetScreenView.tsx:302-312,460-490`). Searching scores **brand + title only** (`lib/closet-search.ts`, tokenised prefix/word-boundary/substring weighting) despite the placeholder reading "Search brand or description"; empty query → no results. The list type swaps on `searchOpen`, not on query length, so the keyboard doesn't flicker.
4. **Sort segmented control + type filter pill** — `SegmentedControl` `['recent','category']` → "Recent" / "Type" (`ClosetScreenView.tsx:324-349`); in Type mode a filter pill opens `CategoryFilterModal` (`components/closet/CategoryFilterModal.tsx`, converted to `BottomSheetModal` in 05C).
5. **Options accordion** — `ClosetScreenView.tsx:352-448`. Header row "Options" with animated chevron; when open, the rows are (§1.1 table): Help me pick an anchor; Analyse my closet; Generate 5 outfits (the three gated on `eligibleItemCount >= 10`, with the "Add N more tops, bottoms, or outerwear to unlock…" message otherwise, lines 396-403); Does this work in my closet? (Fit Check, available as soon as any items exist); Wardrobe Score (next to Fit Check, gated by the accordion itself); Pair two items (when `itemCount >= 2`; toggles pair-select mode, "Tap two items below, or cancel"). When expanded this section consumes nearly a full screen before the wardrobe appears — ChatGPT spec §3's central complaint.
6. **Garment gallery grid** — explicit paired rows, **3 columns fixed** (`COLUMN_COUNT = 3`, `app/(app)/closet-grid-utils.ts:3`; `chunkIntoRows`, line 14). Tiles: 3:4 aspect (`components/closet/ClosetGrid.tsx:90`, `aspectRatio: 3/4`), sketch/photo with caption; tiles with both a sketch and an uploaded photo show a horizontal `pagingEnabled` ScrollView with 2 pages and two static dark dots at bottom-centre (`ClosetGrid.tsx:100-127`) — **the dots are not scroll-synced (no `onScroll` handler), so they never indicate the current page**. There is no grid-level pagination. Rendered as `FlatList<ClosetRow>` (Recent) or `SectionList` grouped by category (Type), `windowSize={5}`, `maxToRenderPerBatch={5}`, `initialNumToRender={6}` (`ClosetScreenView.tsx:505-580`). Loading state is `SkeletonGrid` (3 cols × 2 rows) matching tile aspect/radius. Rows keyed by joined item ids (stable across sketch-poll updates). Data polling: `useClosetData` refetches on focus and polls every 5 s **only while any `sketchStatus === 'pending'`** (`POLL_INTERVAL_MS = 5000`).
7. **Floating Add button** — appears over content once the header scrolls off screen (`ClosetScreenView.tsx:582+`, `Animated.View`, pill + shadow per the 02C floating-pill decision); opens `SaveToClosetModal` (`components/closet/save-to-closet-modal.tsx` → `SaveToClosetModalContainer` + `SaveToClosetForm`). ChatGPT spec §2 flags it as overlapping garment imagery while scrolling.
8. **Item detail/edit** — tap a tile → `ClosetItemSheetView` (`components/closet/ClosetItemSheetView.tsx`, full-screen Modal with nested SafeAreaProvider, pinch-zoom hero via `ClosetItemImmersiveViewer`, shared `WardrobePropertyList`).

### 3.2 Data sources

- Items: local SQLite via `useClosetData` (`app/(app)/useClosetData.ts`) → `getClosetItems(db)` (`lib/db/repositories/closet-items.repository.ts`), table **`closet_items`** (`lib/db/schema.ts:92-129`). Fields: `id, title, brand, size, category, subcategory, primaryColor, colorFamily, material, formality, silhouette, season, weight, pattern, notes, fitStatus, lensShape, frameColor, uploadedImagePath/MimeType, sketchImagePath/MimeType, sketchStatus, timesAnchored, lastAnchoredAt, matchCount, savedAt, createdAt, updatedAt, deletedAt` (soft delete). Indexes on category and deletedAt.
- Navigation/filter/sort state: `useClosetNavigation` (`app/(app)/useClosetNavigation.ts`) — selected category, sort mode (`recent` | `category`), search, pair-select mode, scroll restoration (`setPendingScrollItemId`).
- Grouping: `groupByCategory` / `buildCategories` (`closet-grid-utils.ts:18-35`).
- Eligibility gating: `HELP_ME_PICK_EXCLUDED` (`closet.tsx:31-35`, accessories + shoes — same set as the backend's `ANALYSE_EXCLUDED_CATEGORIES`) defines `eligibleItemCount` (tops/bottoms/outerwear only). Note the threshold mismatch: the UI gates on ≥10 *eligible* items, while `generateOutfitsLocally` guards on ≥10 *total* items (`MIN_WARDROBE_SIZE = 10`) — a wardrobe can pass one gate and fail the other.

### 3.3 Legacy vs migrated

Tracker status: **Closet gallery Complete** (02B pilot + 05B tracker-only completion, measured clean; §19.20). Closet Options panel, Closet search, Closet sort/category filter, Closet pair mode, Add to closet, Closet selection picker, Wardrobe analysis, Wardrobe recommendations ("Help me pick") all Complete in 05C (§19.21-19.29). Remaining residue is architectural, not token-level: three stacked navigation/filter controls above the gallery (Clothing/Fragrances + Recent/Type + All-items pill), the Options accordion pushing inventory down, the floating Add overlapping imagery, fixed 3-column density. These are the ChatGPT spec §2-3 redesign targets, not migration leftovers. Craft Pass 08 (Adjustable Closet Density) is **Not started** — `COLUMN_COUNT = 3` fixed (tracker line 149).

### 3.4 Backend calls from Closet paths

Normal operation: zero (local-first service, §1.2). Fallback-only API endpoints (`services/closet/api-closet-service.ts`): `POST /closet/items/analyze` (34), `POST /closet/items/classify-kind` (41), `GET/POST /closet/items` (48, 72), `POST /closet/items/pair` (60), `POST /closet/items/sketch-preview` (111), `POST /closet/match` (122), `POST /closet/help-me-pick` (129), `POST /closet/generate-outfits` (136), `POST /closet/generate-outfit-variations` (143), `POST /closet/update-outfit-accessories` (150), `POST /closet/outfit-feedback` (157), `POST /closet/analyse` (176). All hit the suspended Render backend and are reachable only if the local-first `require()` throws at load time. No Supabase calls from Closet paths (auth token is attached by `ApiClient` when present, but no Closet path touches Supabase Storage — zero `storage.from()` calls repo-wide per Phase 01).

---

## 4. Scoring methodology

(Source: parallel recon subagent deep-dive + coordinator verification against `domain/wardrobe-score/*`, `lib/wardrobe-score-ai/*`, `services/wardrobe-score/*`, and the backend analysis service.)

### 4.1 Wardrobe Score — deterministic, local-first, already ported

**Formula** (`domain/wardrobe-score/composite-score.ts:130-165`, config `lib/wardrobe-score-ai/wardrobe-scoring-config.json`, `scoringVersion: 1.0.0`):

```
composite = essentials.score × 0.40 + versatility.score × 0.35 + trendScore × 0.25
  where trendScore = trend.score ?? 50   (neutral 50 when the trend dimension is a fallback)
adjusted  = hasFallback ? round(composite × 0.95) : composite     (5% penalty, no style guide)
band      = getScoreBand(adjusted)   // Exceptional 90–100, Strong 75–89, Solid 60–74, Developing 45–59, …
```

Three dimensions, all computed from the same `ScoringClosetItem` projection (`lib/wardrobe-score-ai/wardrobe-score-service.ts:24-40`: id, title, category, subcategory, brand, primaryColor, colorFamily, material, formality, silhouette, pattern, weight):
- **Essentials coverage (0.40)** — `domain/wardrobe-score/essentials-coverage.ts`: 34 essentials in the master list (12 tier-1, 12 tier-2, 10 tier-3). Each essential is matched in tiers — exact (category+subcategory+color+formality) → 1.0, strong (category+color+formality) → 0.75, partial (category+keyword/color) → 0.4, none → 0. Tier coverage = mean match weight × 100; dimension score = tier coverages weighted **tier-1 0.55 / tier-2 0.30 / tier-3 0.15**. Matching is substring-overlap on normalized strings — first matching item wins per essential, and strong/partial keep the first candidate, so matching is order-dependent in edge cases (see fluctuation caveats below).
- **Versatility / functionality (0.35)** — `domain/wardrobe-score/versatility-functionality.ts`: four sub-scores, each 0–100, weighted **equally 0.25 each**: occasion spread (formality-bucket counts, 0/3/7/10 pts per bucket by count, −15 if no business, −10 if no casual; unclassified items get formality inferred from category/subcategory keywords), colour distribution (baseline 50; +10 at ≥3/≥5/≥7 unique colour families; +20 if neutrals are 55–85% of coloured items; −25 if ≤1 family; flat 30 if no colour metadata at all), category gaps (% of 5 keyword-detected categories present: Footwear, Outerwear, Tops, Bottoms, Knitwear), and mix-and-match (`estimatedCombinations = min(tops×bottoms, 50) × (1 + min(outerwear,4)×0.15)`, bucketed; −15 if no shoes; 0 if no tops or no bottoms).
- **Trend relevance (0.25)** — on-device **always the fallback stub** (`lib/wardrobe-score-ai/trend-relevance-service.ts:17-27`): `{ score: null, hasFallback: true, fallbackReason: 'Upload a style guide to enable trend relevance scoring.', annotations: [] }`. The backend's real implementation is gated behind a style-guide RAG lookup (`styleGuideService.retrieveGuidance`) with no on-device data source, so the port deliberately takes the backend's own graceful-fallback path. Consequence: every on-device Wardrobe Score currently uses trend = 50 with the 5% penalty applied.

**Service path:** `WardrobeScoreScreen.tsx:16` → `wardrobeScoreService` (`services/wardrobe-score/index.ts`, local-first via runtime `require()`, API fallback only on load failure — no mock variant ever existed) → `localFirstWardrobeScoreService.getScore(force)` → `computeWardrobeScoreLocally(db, { forceTrendRefresh })` (`lib/wardrobe-score-ai/wardrobe-score-service.ts:18-52`) → shared `computeWardrobeScore`. **No persistence** — the header comment states this explicitly: "No persistence — the backend recomputes fresh on every call too (no DB table for this domain)". Metadata on every result: `scoringVersion`, `generatedAt`, `closetItemCount`, `styleGuidesUsed`, `fallbackFlags.trendRelevance`.

**Fluctuation verdict for Wardrobe Score: it cannot fluctuate on unchanged inputs *given the same item order and config*.** It is a pure function of (closet items, scoring config v1.0.0). Same items + same config → same score, every time — with three minor caveats, all second-order: (a) essentials matching keeps the *first* candidate, so a re-ordering of `getClosetItems` results (no ORDER BY on that path) could change which item is recorded as the match in edge cases; (b) rounding compounds (`Math.round` at tier level, then weighted mean, then composite, then the 5% penalty) — a 1-point swing at any stage can flip the final integer or a band edge; (c) the on-device config is a **duplicate JSON** (`lib/wardrobe-score-ai/wardrobe-scoring-config.json` vs `backend/src/config/wardrobe-scoring.json` — `lib/wardrobe-score-ai/scoring-config.ts:13-16` warns "Keep both in sync if this ever changes"), so a weights/essentials edit on one side silently changes scores on the other, with `scoringVersion: "1.0.0"` as the only marker — and since nothing is persisted, there is no record of which version produced a past score. The only inputs that move it materially are item changes or a config-version change (which is recorded in `metadata.scoringVersion`). The screen recomputes on every focus (`WardrobeScoreScreen.tsx:357-362`, `useFocusEffect` → `loadScore(false)`), so even without refresh the score is re-derived each visit — deterministically.

### 4.2 Analyse my closet — LLM-scored, hash-cached, fluctuation-prone

The backend analysis (`backend/src/modules/closet/closet-wardrobe-analysis.service.ts:26-136`) assigns `total_score` and all five sub-scores (`formality_range`, `color_versatility`, `seasonal_coverage`, `layering_options`, `occasion_coverage`, each /10) **via the LLM** (`runFullAnalysis`, feature `closet-analyse`, 2 attempts; schema `closetAnalysisSchema`, `backend/src/modules/closet/closet.schemas.ts:72`). The prompt weights the dimensions formality 25 / colour 20 / seasonal 20 / layering 20 / occasion 15 (`domain/ai-prompts/closet-analyse.prompts.ts:21-37`), states the sub-scores "do not need to add up to the total" (line 38), and *asks* for determinism (line 40: "IMPORTANT — DETERMINISM: Score the same closet the same way every time… Do NOT vary scores…") — but an LLM cannot guarantee it, which is why the hash cache exists. The numbers are the model's judgment, not a computation. The advisory text itself (Vittorio/Alessandra notes, 5 recommendations each, `impact_score` 1–10) is **never cached and re-generated on every call** (`runAdvisoryOnly`), so the *words* always vary even when the numbers don't.

Stability comes only from the hash cache:
- `computeClosetHash` (lines 143-158): SHA-256 over sorted per-item projections (title lowercased/trimmed, category, subcategory, colorFamily, formality, silhouette, season, material, pattern) — order-independent, id- and timestamp-free, truncated to 24 hex chars.
- If the latest snapshot's hash matches, scores/summary/categories are **reused verbatim** and only an advisory-only LLM call refreshes the stylist text (`runAdvisoryOnly`, lines 268-295).
- If the hash differs (or first run), a full LLM analysis re-scores from scratch and persists a new snapshot (`closetAnalysisRepository.create`, lines 100-118).
- `buildDelta` (lines 177-243) diffs `itemSignatures` (`category|title` strings, lines 160-167) to name added/removed items and reports direction/points/previous score.

**Fluctuation cause, stated precisely:** the score is stable *only* while the hash matches. The moment any item is added, removed, or has a hashed field edited, the LLM re-scores with no anchor to the previous score — LLM numeric outputs are non-deterministic across calls, so the total can move up or down for a trivial change, and the sub-scores can move independently. The hash cache prevents fluctuation on *unchanged* inputs but cannot prevent it on *changed* inputs, because the re-score is a fresh judgment rather than a deterministic delta. This is exactly the behaviour Karim reported ("the score could increase or decrease even though nothing in my wardrobe had changed" — in the strictest reading, "nothing changed" should have hit the hash cache; the residual risk is hash-affecting metadata edits, e.g. an item re-analysis changing `colorFamily`/`formality`, which change the hash without the user perceiving a wardrobe change).

### 4.3 Persistence

- **Wardrobe Score:** none, by design (recomputed fresh; deterministic so caching buys nothing except offline speed — worth adding anyway for the "persist latest analysis + fingerprint" requirement, ChatGPT spec §5).
- **Analyse my closet:** backend Postgres snapshots via `closetAnalysisRepository` (`findLatest`, `create`); local `closet_analysis_snapshots` table exists (`lib/db/schema.ts:131-150`) but has **no repository and no callers** (§1.2). Any local-first port must add the repository and write on every analysis; the `closetHash` + `itemSignatures` columns already match the backend's stability mechanism, so the port can reuse it verbatim.
- **Outfit feedback / variety:** `closet_outfit_feedback` table (`lib/db/schema.ts:152-167`) records generated outfits + love/hate; `getRecentlyUsedItemIds` / `getPreferenceItemIds` feed the generation variety context (`closet-outfit-generation-service.ts:95-108`). Wear frequency beyond this (times worn, last worn) does **not** exist in the data.

### 4.4 What the data can and cannot support (deterministic metrics)

Wardrobe metadata available per item (`closet_items` schema, §3.2): category, subcategory, primaryColor, colorFamily, material, formality, silhouette, season, weight, pattern, notes, fitStatus, timesAnchored, lastAnchoredAt, matchCount, brand, size, images.

| Metric (ChatGPT spec §4) | Support | Notes |
|---|---|---|
| Total wardrobe size | ✅ | `COUNT(*)` |
| Category distribution / garment-type distribution | ✅ | `category` + `resolveGarmentGroup` taxonomy |
| Colour distribution | ✅ | `colorFamily` (note: nullable — items without AI analysis may lack it) |
| Formality coverage | ✅ | `formality` (nullable, same caveat) |
| Seasonal coverage | ✅ | `season` (nullable) |
| Category balance / deficient / excess categories | ✅ | Counts vs essentials master list; backend already computes `deficient_category` / `excess_category` as LLM output — the deterministic replacement is a count-vs-target comparison |
| Missing wardrobe essentials | ✅ | `essentialsMasterList` + tier weights already exist in config |
| Basic compatibility / versatility indicators | ✅ | `domain/wardrobe-score/versatility-functionality.ts` (occasion spread, colour distribution, category gaps); `lib/closet-match-scoring.ts` guards exist |
| Changes since previous analysis | ✅ | `closetHash` + `itemSignatures` diff (backend `buildDelta`, portable verbatim) |
| Wear frequency | ⚠️ Partial | Only `timesAnchored` (times used as an outfit anchor) and `matchCount` exist; no "times worn" / last-worn tracking |
| Underutilized garments | ⚠️ Partial | Derivable from `timesAnchored`/`matchCount` = 0 + old `savedAt`, but that is a proxy, not wear data — say so in the UI |
| Duplicate / heavily concentrated categories | ✅ | Category counts; true duplicate *detection* (same item twice) is a title/category fuzzy match, not exact |
| Seasonal coverage | ⚠️ **Not computable by any existing deterministic algorithm.** `ScoringClosetItem` (`domain/wardrobe-score/wardrobe-score.types.ts:4-16`) has **no `season` field**, and neither the backend route nor `computeWardrobeScoreLocally` maps it — yet the SQLite `closet_items` row **does** store `season` (`lib/db/schema.ts:107`) and the Analyse flow uses it (`seasonal_coverage` is 20% of the AI prompt's weighting). Seasonal coverage today exists only as an LLM judgement in Analyse My Closet. A deterministic seasonal-coverage metric needs `season` plumbed into `ScoringClosetItem` first. |
| Layering options | ✅ | `resolveGarmentGroup` + slot taxonomy (`knitwear`, `cardigan`, `blazer`, `coat` groups) |
| Occasion coverage | ✅ | Formality bands → occasion mapping exists in `versatility-functionality.ts` |
| Outfit-count / "how many outfits can I make" | ⚠️ Derived | Combinatorial estimate from slot shortlists, not a stored metric — a computed estimate must be labelled as such |

Missing/nullable metadata is the main data-quality risk: `colorFamily`, `formality`, `season`, `material`, `silhouette`, `pattern` are all nullable and depend on the AI item analysis having run. Any deterministic metric must define its handling of nulls (exclude vs. "unknown" bucket) and surface a coverage note when nulls are material. Two further gaps: `brand`, `material`, `silhouette`, `pattern`, and `weight` are carried in `ScoringClosetItem` but **never read** by any function in `domain/wardrobe-score/` (except `pattern`/`silhouette`, which are hash inputs for Analyse) — so material/silhouette-aware deterministic metrics have no consumer today despite the data being fetched. And on the backend path only, trend relevance is AI-generated with an **in-memory per-user cache (4-hour TTL)** and evaluates **at most the first 50 items** (`backend/src/modules/wardrobe-score/trend-relevance.service.ts:36,46-48,123`) — so an identical wardrobe can score differently after cache expiry, and item ordering determines which 50 are evaluated; pull-to-refresh passes `force=true` to bypass the cache. The screen footer ("Trend score updates every 4 hours") refers to this retired-backend behaviour.

### 4.5 Are Wardrobe Score and Analyse my closet distinct?

Genuinely distinct today, overlapping in purpose:

| | Wardrobe Score (`/wardrobe-score`) | Analyse my closet (modal) |
|---|---|---|
| Score | Deterministic composite, 3 dimensions, weights 0.40/0.35/0.25, config v1.0.0 | LLM-assigned `total_score` /100 + 5 LLM sub-scores /10 |
| Sub-scores | Essentials, Versatility, Trend (stubbed) | Formality range, Colour versatility, Seasonal coverage, Layering options, Occasion coverage |
| Text | Template-built summary from thresholds (`buildSummary`) | LLM summary + per-stylist notes + 5 recommendations per stylist |
| Recommendations | Gap callouts (max 6) + strengths (max 4), deterministic | Vittorio + Alessandra, each: weak note, excess note, up to 5 recommendations with `impact_score` /10 and `versatility_tags` |
| Delta | None | Vs previous snapshot (direction, points, added/removed names) |
| Persistence | None | Backend snapshots; local table exists, unused |
| Cost on open | Zero (pure math) | One LLM call (full) or one advisory-only call (cached) |
| Entry | Closet Options row | Closet Options row |

The overlap: both answer "how complete/versatile is my wardrobe" and both surface gaps. The difference: Wardrobe Score is a stable, cheap, deterministic *measurement*; Analyse my closet is an LLM *interpretation* with stylist personality. ChatGPT spec §7's unification direction (one wardrobe-intelligence experience: overall score, breakdown, composition, strengths, gaps, imbalances, recent changes, stylist recommendations) is viable precisely because the deterministic dimensions can be shared and the LLM layer can sit on top — but it is a product decision to confirm with ChatGPT before changing semantics, and no historical data may be deleted to consolidate.

---

## 5. Backend dependencies (Looks / Closet / analysis / scoring)

Render is suspended; Supabase Auth remains the sign-in gate. In normal local-first operation these paths make **zero** Render/Supabase calls. The table lists what *would* be called if the local-first module failed to load (API fallback) or if a feature were still unported.

| Call | Purpose | Live path at `c7dd72ab` | Fallback / status |
|---|---|---|---|
| `POST /closet/analyse` | Analyse my closet (LLM scores + stylist text) | **None — mock `UNAVAILABLE`** | API fallback exists (`api-closet-service.ts:175`); backend suspended |
| `POST /closet/generate-outfits` | Build from closet | Local-first (`generateOutfitsLocally`) | API fallback (`api-closet-service.ts:136`); backend twin throws same error |
| `POST /closet/generate-outfit-variations` | Outfit variants (swap) | Local-first | API fallback (`:143`) |
| `POST /closet/update-outfit-accessories` | Hat/bag toggles | Local-first | API fallback (`:150`) |
| `POST /closet/outfit-feedback` | Love/hate on closet outfits | Local-first (SQLite) | API fallback (`:157`) |
| `POST /closet/items/analyze`, `/classify-kind`, `/match`, `/help-me-pick`, `/items/sketch-preview`, `/items`, `/items/pair` | Item AI + CRUD | Local-first | API fallback (`:34-122`); all suspended-backend |
| `GET /outfits/history`, `GET /outfits/{id}`, `DELETE /outfits/{id}` | Looks history/detail/delete | Local-first (SQLite) | API fallback (`api-outfits-service.ts:60-107`); reads fall back to mock on HTTP error |
| `GET {apiBaseUrl}/outfits/{requestId}/sketch/{tier}` | Sketch URL for saved favourites | Reconstructed URL, inert while suspended | Only used when not in mock mode |
| `GET /outfits/{id}/sketch/{tier}` (01B) | Sketch image (auth'd) | Local-first sketch storage; endpoint retained for fallback | `requireAuth` + ownership (01B) |
| `POST /outfit-chat` (D5) | Ask about this look | Local-first service; backend retained | `findByUserId` profile resolution (01B) |
| Supabase Auth | Sign-in / session token | **Still required** for sign-in and new-device setup | Hard gate; retiring Render does not remove it |
| Supabase Storage | — | **Not used** (zero `storage.from()` calls) | — |
| Supabase upserts (closet) | `upsertClosetItemToSupabase` / `deleteClosetItemFromSupabase` (`lib/closet-storage.ts`) | **Not on the live path** — imported only by `api-closet-service.ts`, i.e. the fallback path; fire-and-forget writes | Reachable only if the local-first `require()` throws |
| OpenAI (BYOK, direct from device) | All AI: text (`gpt-4o-mini` default), images (`gpt-image-2.6-flare/sunburst` defaults) | **Live, required** for generation + analysis interpretation | Model IDs overridable in Settings; image-model fallback chain exists |
| Weather (Open-Meteo via `loadWeatherContext`) | `weatherContext` for generation | Local cached context (`lib/weather-storage.ts`) | Not Render/Supabase |

**Net:** the only *functional* Render/Supabase dependencies left in these paths are (a) the unported `analyseCloset` (which currently fails locally rather than calling the backend), and (b) Supabase Auth as a sign-in gate. Everything else is already local-first with an API fallback that is unreachable while Render is suspended.

---

## 6. Reusable algorithms (deterministic, portable on-device)

| Algorithm | Location | What it computes | Reuse for |
|---|---|---|---|
| Composite wardrobe score (3-dimension weighted) | `domain/wardrobe-score/composite-score.ts` | Essentials 0.40 + Versatility 0.35 + Trend 0.25 (neutral 50 + 5% penalty when stubbed); score bands | Wardrobe Score (already live); the stable-score anchor for unified intelligence |
| Essentials coverage (tiered) | `domain/wardrobe-score/essentials-coverage.ts` | Matched/total essentials, Tier 1/2/3 coverage, gap callouts | Missing-essentials metric; "what am I missing" |
| Versatility / functionality | `domain/wardrobe-score/versatility-functionality.ts` | Occasion spread, colour distribution, category gaps | Versatility + category-balance metrics |
| Scoring config + bands | `domain/wardrobe-score/scoring-config.schemas.ts`, `lib/wardrobe-score-ai/wardrobe-scoring-config.json` (v1.0.0) | Weights, tier weights, bands, essentials master list | Methodology versioning (record version with every score) |
| Closet hash + item signatures + delta | `backend/.../closet-wardrobe-analysis.service.ts:143-243` (`computeClosetHash`, `buildItemSignatures`, `buildDelta`) | Stable input fingerprint; added/removed diff; score delta with explanation | Stability + change-based analysis; port verbatim (pure, zero-DB except the snapshot read/write) |
| Slot shortlists + taxonomy | `domain/closet/closet-outfit-builder.ts:264` (`buildOutfitSlotShortlists`), `domain/closet/closet-taxonomy.ts` (`SLOT_GROUPS`, `TIER_SLOT_RULES`, `resolveGarmentGroup`) | Per-slot eligible items, formality bands, weather gates | Deterministic outfit-count estimates; layering/formality coverage |
| Choice resolution + footwear guarantee | `domain/closet/closet-outfit-resolution.ts` (`resolveChoiceOutfits`, `ensureFootwearPresent`) | Validates AI choices against offered IDs; guarantees footwear | Assembly repair path (WP1): fill instead of drop |
| Required-slot filler | `domain/closet/closet-outfit-builder.ts:386` (`fillMissingRequiredSlots`) | Deterministically fills a missing required slot from tier-legal groups, avoiding used IDs | Degraded-mode assembly when the model leaves a slot empty |
| Closet-match scoring + guards | `lib/closet-match-scoring.ts` (`scoreCategory`, neckline/dress-shirt guards) | Category-group match scoring with hard guards for look-changing dimensions | Compatibility indicators |
| Garment display-name shortening | `lib/garment-display-name.ts` (`shortenGarmentDisplayName`) | Deterministic short names (stoplist, suffix collapse) | Concise titles in Looks gallery + Closet tiles (no AI call) |
| Editorial outfit titles | `lib/outfit-utils.ts` (`buildEditorialOutfitTitle`) | Short deterministic titles | Looks gallery titles |
| Analysis response schema | `backend/.../closet.schemas.ts:72` (`CLOSET_ANALYSIS_JSON_SCHEMA`, `closetAnalysisSchema`) | Structured-output contract for analysis (scores + stylist recs) | The AI-interpretation call in the local-first port (reuse the schema; feed it deterministic stats instead of the raw index) |

---

## 7. Proposed work packages (in order)

Order rationale (per ChatGPT spec §11): restore broken functionality first, independent of visual redesign; do not block restoration on design-system completion. WP1 is the gate for WP4; WP2 and WP3 are independent of each other once WP1 lands; WP5 follows WP1 (error handling must reflect the fixed failure modes).

### WP1 — Functional restoration of closet analysis (first, independent of redesign)

**1a. Fix outfit assembly (the quoted error).**
- Fix the smart-casual shortlist overlap: remove `knitwear` from `secondaryTop` allowedGroups for `smart-casual` (`domain/closet/closet-taxonomy.ts:224`) *or* extend the resolver's suit-style normalization to knitwear dual-role — pick one, do not do both; verify the other tiers have no equivalent overlap (audit `TIER_SLOT_RULES` × `SLOT_GROUPS` for any shared group across two slots).
- Harden `resolveChoiceOutfits` (`domain/closet/closet-outfit-resolution.ts`): on a duplicated slot, drop the *duplicate slot* and refill it deterministically (`fillMissingRequiredSlots`) instead of dropping the whole outfit; only drop an outfit when no valid completion exists.
- Add a deterministic fallback: if `resolved.length === 0` after repair, assemble outfits deterministically from the shortlists (top item per required slot, formality-appropriate) and mark them as such, instead of throwing. The feature must degrade, not fail.
- Tighten the zod schema (`domain/closet/closet-outfit-schemas.ts:37-42`) to match the JSON schema (enum-constrain `chosenIds` values per slot at parse time) so an invalid model response fails fast with a distinct error instead of silently resolving to zero.
- Add failure-path instrumentation in `generateOutfitsLocally` (and the backend twin): log raw `aiResult.outfits`, `idsBySlot`, and a per-outfit rejection reason before any throw. This is the diagnostic that proves the trigger on the next occurrence.
- Files: `domain/closet/closet-taxonomy.ts`, `domain/closet/closet-outfit-resolution.ts`, `domain/closet/closet-outfit-schemas.ts`, `lib/closet-ai/closet-outfit-generation-service.ts`, `backend/src/modules/closet/closet-outfits.service.ts` (twin fix — code only, no deploy to suspended Render), tests for the resolver (overlap + repair + deterministic fallback).

**1b. Port Analyse my closet to local-first.**
- New local analysis module (e.g. `lib/closet-ai/closet-analysis-service.ts`): deterministic stats on-device from `getClosetItems(db)` (distributions, coverage, essentials, versatility, hash, signatures, delta) reusing §6 algorithms; AI interpretation via the existing OpenAI integration (one structured call, `CLOSET_ANALYSIS_JSON_SCHEMA`, fed the deterministic stats + a compact item index — not the raw photo set); stylist recommendations per the existing `ClosetAnalyseResponse` shape.
- Add the missing repository for `closet_analysis_snapshots` (`lib/db/repositories/closet-analysis.repository.ts`): `findLatest`, `create`; store `closetHash`, scores, summary, categories, `itemSignatures`; reuse the backend's hash/delta functions verbatim.
- Wire `localFirstClosetService.analyseCloset` to the new module (replacing the mock delegation); keep the `ClosetAnalyseResponse` shape so `ClosetAnalyzerModal` needs no change; honour the existing ≥10-eligible-items gate.
- Cost discipline: opening the analysis screen must **not** auto-generate a paid request — reuse the persisted snapshot when the hash matches (scores) and only re-run AI interpretation on explicit refresh or a hash change; distinguish recalculating stats vs updating the score vs refreshing AI text (ChatGPT spec §5).
- Files: new `lib/closet-ai/closet-analysis-service.ts`, new `lib/db/repositories/closet-analysis.repository.ts`, `services/closet/local-first-closet-service.ts` (analyseCloset override), `services/closet/mock-closet-service.ts` (remove or annotate the delegation), tests (hash stability, snapshot reuse, delta, offline stats).

**Acceptance (WP1):** "Generate 5 outfits" succeeds on Karim's wardrobe for all three formality tiers and counts 1/3/5 (device-verified); "Analyse my closet" returns a real report with Render suspended and the phone offline for the deterministic parts; repeating either with unchanged inputs reproduces the same result; no paid AI call fires on merely opening the analysis screen; the rejection instrumentation exists and is exercised by a test that feeds a duplicated-slot model response.

### WP2 — Looks gallery (Editorial Collection)

- Replace the vertically stacked 400pt cards with a **two-column editorial outfit gallery** as the default browsing experience (ChatGPT spec §1): consistent portrait canvases, complete outfit visibility without cropping, concise editorial titles beneath each illustration (`buildEditorialOutfitTitle` / `shortenGarmentDisplayName`), restrained formality/season metadata, minimal containers, Swiss Editorial alignment.
- Move secondary actions into contextual interactions: delete out of the prominent red top-right position; "Add to week" out of every card into a contextual menu/sheet; keep tap → canonical Outfit Details / Immersive Viewer.
- Consolidate the two rows of pill filters (formality + season) into one restrained filter control; preserve Favourites/History tabs, independent filter state, infinite scroll, and the 50-look retention rule; preserve all saved outfits and history (no data migration).
- Keep `LookResultCardView` as the single canonical detail; closet favourites still open the viewer directly (no detail route) unless the redesign deliberately adds one — flag as a decision, do not assume.
- Files: `app/(app)/LooksScreen.tsx`, `LooksFavouritesTab.tsx`, `LooksHistoryTab.tsx`, `LooksFilterPills.tsx`, `components/cards/outfit-result-card.tsx`, `components/cards/ClosetOutfitFavouriteCard.tsx`, new gallery component (likely `components/cards/looks-gallery-grid.tsx` or equivalent), `lib/look-route.ts` (unchanged unless routing changes).
- Acceptance: browsing 50+ looks requires materially less scrolling than the current single-column feed (measure on device); every card tap reaches Outfit Details or the viewer; filters, favourites/history, Add to week, and delete all still work; no saved outfit or history record is lost or re-created; native rendering verified on Karim's iPhone.

### WP3 — Closet redesign (Editorial Wardrobe Library + Options rethink + Craft Pass 08)

- **Hierarchy (ChatGPT spec §2):** one prominent "Closet." heading; compact search + add actions; refined Clothing/Fragrances navigation; concise item counts where useful; compact sorting/filtering; gallery in the first viewport. Unify the three separate controls (Collection = clothing/fragrances; Organization = grouped-by-category vs chronological; Filters = selected categories/attributes; Sort order) into canonical controls with progressive disclosure. Do not remove capabilities to simplify.
- **Gallery + Craft Pass 08:** preserve the 3-column layout as the default; add adjustable density — 2 columns editorial, 3 everyday, 4 compact (where width permits) — with persisted preference, stable grid math, consistent aspect ratios, complete garment visibility, efficient caching/virtualization, scroll-position preservation, smooth density transitions. Validate on device + accessibility. Reconsider pagination dots on every tile; preserve alternate garment images.
- **Floating Add:** replace the scroll-overlapping floating pill with a stable, accessible add action in the header/toolbar.
- **Options rethink (ChatGPT spec §3):** replace the full-screen expandable Options accordion with a compact wardrobe-tools menu. Proposed grouping (to confirm with ChatGPT): Styling — Help me choose a starting piece, Build from closet, Wardrobe analysis, Wardrobe score, Does this work in my closet?; Wardrobe management — Pair items. Rename "Generate 5 outfits" → "Build from closet" everywhere. Evaluate whether some functions already have better entry points (Build from closet is already in the central Create menu) — multiple meaningful entry points are acceptable if they open the same canonical experience; do not maintain two implementations.
- Files: `app/(app)/closet.tsx`, `app/(app)/ClosetScreenView.tsx`, `app/(app)/closet-grid-utils.ts` (`COLUMN_COUNT` → density-aware), `components/closet/ClosetGrid.tsx`, `components/closet/CategoryFilterModal.tsx`, `components/closet/GenerateOutfitsModal.tsx` (rename/label), `components/closet/HelpMePickModal.tsx`, `lib/app-settings-storage.ts` (density preference).
- Acceptance: wardrobe appears in the first viewport; density 2/3/4 all render correctly on device with scroll position preserved and preference persisted across restarts; all six Options actions remain reachable (via the tools menu or their canonical entry points); pairing still associates a jacket + trousers; no closet item data is lost.

### WP4 — Wardrobe intelligence + stable scoring (Craft Pass 09, unification decision)

- **Decide unification with ChatGPT first** (ChatGPT spec §7, §10): one unified wardrobe-intelligence experience (overall score, breakdown, composition, strengths, gaps, imbalances, recent changes, stylist recommendations) vs preserving Wardrobe Score and Analyse my closet as distinct features inside a shared shell. Do not delete functionality or historical data to consolidate. Record the decision + rationale in the tracker/decision log.
- **Stable scoring (ChatGPT spec §5):** anchor the score to (methodology version, input fingerprint `closetHash`, wardrobe inventory). If inputs are unchanged, the score is unchanged — enforced by snapshot reuse (§1.2 hash mechanism, now local). If scoring rules change, record the methodology change (bump `scoringVersion`, note it in the UI) rather than implying the wardrobe changed. Change-based analysis: on a real inventory change, show previous → updated score, difference, dimensions affected, and a plain-language reason (e.g. "82 → 85 — adding a versatile navy sport coat improved smart-casual and business coverage" — illustrative, not a points table).
- **Persistence:** persist the latest analysis + input fingerprint locally (`closet_analysis_snapshots` repo from WP1b); reuse when inputs are unchanged; explicit refresh only. Keep the three operations distinct in UI and cost: recalculate stats (free, offline), update score (free, deterministic), refresh AI recommendations (paid, explicit).
- **Stylist recommendations (ChatGPT spec §6):** preserve the existing requirements — each stylist identifies deficient categories, overrepresented categories, and five genuinely useful additions; deficiency-first with reasons; garment category, colour, material/construction, season, formality, compatibility with owned pieces, versatility; never recommend items already owned in sufficient quantity; preserve Vittorio/Alessandra individuality; share the deterministic stats across stylists (one AI call, not two, where the distinct perspectives can be produced from one call — evaluate cost vs distinctness with ChatGPT).
- **Swiss Analytics design (Craft Pass 09, ChatGPT spec §8):** large refined numerical typography, strong editorial headings, precise horizontal alignment, restrained data viz, minimal borders, fine separators, actual garment thumbnails where useful, clear explanations, progressive disclosure. Avoid: grids of rounded stat cards, decorative charts, excessive accent colour, arbitrary scores, repetitive AI paragraphs, dense dashboards, motivational commentary. Vermilion sparingly. Preserve actual garment colours in colour-distribution viz. The screen must answer: How complete is my wardrobe? What am I buying too much of? What am I missing? Which pieces am I underutilizing? What would meaningfully improve it? Has it improved since last time?
- Files: `domain/wardrobe-score/*` (methodology versioning), `lib/wardrobe-score-ai/*`, `services/wardrobe-score/*`, `app/(app)/WardrobeScoreScreen.tsx`, `components/closet/ClosetAnalyzerModal.tsx`, `lib/closet-ai/closet-analysis-service.ts` (WP1b), `lib/db/repositories/closet-analysis.repository.ts` (WP1b), DESIGN.md (Swiss Analytics section), tracker §20.
- Acceptance: score is byte-identical across repeated opens with unchanged inputs (test + device check); a real inventory change produces a delta with an explanation; AI refresh is explicit and never fires on open; the unified (or explicitly preserved-distinct) experience contains score, breakdown, composition, strengths, gaps, imbalances, recent changes, and stylist recommendations; no historical analysis data deleted.

### WP5 — Error handling (canonical patterns; after WP1)

- Fix the underlying failure first (WP1) — this package is the experience around the fixed failure modes, not a substitute for them.
- Canonical patterns (ChatGPT spec §9): Vesture Orbit for long-running analysis; clear local-vs-AI processing distinction; concise actionable errors; preserve existing analysis results when a refresh fails (show the stale result with a "last updated" note + retry); targeted retries (retry only the failed operation, not the whole flow); no duplicate paid requests; graceful offline behaviour (local stats available, AI clearly marked unavailable); meaningful recovery options. If local analysis succeeds but AI interpretation fails, show the local analysis — never present the whole feature as unavailable. Never expose provider responses or credentials in error copy.
- Files: `app/GenerateOutfitsScreen.tsx`, `app/useGenerateOutfitsResults.ts`, `components/closet/ClosetAnalyzerModal.tsx`, `components/closet/useClosetAnalyzer.ts`, `components/ui/error-state.tsx`, `components/ui/toast-provider.tsx`, DESIGN.md ("Error and recovery").
- Acceptance: each failure mode (no key, offline, AI timeout, AI schema mismatch, zero resolvable outfits, refresh-after-stale-result) shows the correct canonical state on device; a failed refresh never clears a good result; no duplicate paid request is issued by any retry path (verified by test with a counting mock).

---

## 8. Open questions (need Karim / ChatGPT / device data)

1. **Which feature did Karim actually tap?** The screenshot error is from Build from closet, but he called it "closet analysis". Confirm whether he also tried "Analyse my closet" (which fails differently) — both are broken, but the fix order and the acceptance test depend on which one he cares about first.
2. **Count and formality used:** which count (1/3/5) and formality (default smart-casual?) produced the failure — determines how likely the knitwear-overlap hypothesis is vs. a single-outfit rejection.
3. **Historical analysis snapshots:** do Karim's past `closet_analysis` snapshots survive in the retired Supabase/Postgres, and should they be migrated? (Do not assume; check before promising preservation.)
4. **Unification decision (WP4):** one wardrobe-intelligence experience or two distinct features in a shared shell — to be decided with ChatGPT per spec §7/§10, not unilaterally.
5. **Stylist calls (WP4):** one shared AI call producing both stylists' perspectives, or two calls — cost vs. distinctness, to be evaluated with ChatGPT.
6. **Density defaults (WP3):** is 3-column still the right default, or should editorial (2-column) be the default for browsing? Device validation required.
7. **Raw failure data:** the instrumentation in WP1a is the only way to prove the assembly trigger; until it exists, the knitwear overlap is the strongest hypothesis, not a proven cause.

## 9. Phase mapping (ChatGPT spec §11)

| Work | Project Swiss phase |
|---|---|
| Closet gallery (existing vertical slice) | Phase 02 (done); WP3 extends it |
| Looks gallery | Phase 05 application-wide migration (done at token level); WP2 is the redesign pass |
| Adjustable Closet Density | Craft Pass 08 (WP3) |
| Wardrobe intelligence + analytics | Craft Pass 09 (WP4) |
| Broken closet analysis | Functional correction (WP1) — independent of redesign |
| Local-first analysis dependencies | Active architecture + legacy dependency verification (WP1, §5) |
| Error handling | Shared foundations + Craft Pass 07 (WP5) |

## 10. Validation (ChatGPT spec §12, adapted)

Mocked AI responses for most automated testing. Targeted native rendering verification for the new gallery layouts where the environment allows. **Do not claim physical-device verification without Mac mini / iPhone access** — Karim performs final visual acceptance. Checklist: Favourites/History browsing; saved-outfit preservation; filtering/sorting; contextual outfit actions; canonical Outfit Details navigation; Closet category grouping; Clothing/Fragrance navigation; search/filtering; adjustable grid density; scroll-position preservation; wardrobe-tools navigation; item pairing; local wardrobe analysis; operation without Render/Supabase; stable scores for unchanged inputs; score changes following meaningful inventory changes; local analysis while offline; AI recommendation refresh; analysis persistence across restarts; partial failure + recovery; duplicate-AI-request prevention; existing data integrity. Update DESIGN.md, CLAUDE.md, relevant architecture docs, and the Project Swiss migration tracker on completion of each package.

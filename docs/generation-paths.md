# Vesture — Generation paths (Phase 03 map)

Date: 2026-12-07. Baseline: `local-first/migration` @ `f9d5baef`, Phase 03
branch `project-swiss/phase-03-likeness`. Verified by reading the code; no
live generation was run on the VM (see "Validation" at the end).

Local-first is the one architecture. The backend (`backend/src/...`) is a
fallback only, its Render services are suspended, and it is being retired —
do not repair backend-only generation defects (see D12/D17 below).

## Shared infrastructure

### Service selection — one-time, at module load

| Service | Selector | Behaviour |
|---|---|---|
| `outfitsService` | `services/outfits/index.ts` | Mock if `!canUseRealApi()`; else `require()` local-first; if that throws, fall back to the API service. Records `generationArchitecture`. |
| `closetService` | `services/closet/index.ts` | Same pattern. |
| `tripOutfitsService` | `services/trip-outfits/index.ts` | Local-first, falling back to API. No mock branch, no `canUseRealApi()` check. |

The only fallback is this one-time choice when the module loads. No path
retries on the backend after an on-device call fails at runtime.

### On-device OpenAI client — `lib/ai/openai-client.ts`

- `generateImage`: with style references, `POST /v1/responses` using the
  `image_generation` tool (orchestrator `gpt-4o-mini`); without them,
  `POST /v1/images/generations`.
- The reference-image path is taken only if **every** URL starts with
  `https://` or `data:` — otherwise it silently uses plain text-to-image.
  Phase 03: it now `console.warn`s when supplied references fail that
  check (D11).
- `buildImageWithRefRequestBody` now sends
  `tool_choice: { type: 'image_generation' }` (D31) — a text-only reply
  previously hit `OPENAI_IMAGE_INVALID`.
- Model fallback loop: next model only on `OPENAI_IMAGE_MODEL_UNAVAILABLE`.
- Transient retry: `withRetry`, `MAX_RETRIES = 2`. Timeouts: 120s plain /
  180s with references. Text calls use `POST /v1/chat/completions`.
- `editImage` (`/v1/images/edits` + `input_fidelity`) is used only by
  haircut, never by any outfit path.

### Default models — `lib/ai/model-config.ts` (overridable in Settings)

| Setting | Default |
|---|---|
| `outfitSketchModel` / quality | `gpt-image-2.6-sunburst` / `high` |
| `garmentSketchModel` / quality | `gpt-image-2.6-flare` / `medium` |
| `textModel` | `gpt-4o-mini` |
| `imageModelFallbacks` | `[2.6-flare, 2.6-sunburst, 2.5-flare, 2.5-sunburst]` |

### Headshot chain (three copies, different caching)

All three resolve `profile.headshotImagePath` → `imageUriFor` →
`localImageToDataUrl` (`lib/closet-ai/closet-ai-service.ts`), which returns
null on a missing file (Phase 03: it now warns instead of failing
silently, D16).

| Path | Resolution |
|---|---|
| Style a piece | `outfits-generation-service.ts:100-104`, fresh per call |
| Build from closet | `closet-outfit-sketch-service.ts:57-64`, cached per session; `resetSubjectBriefCache()` is called on profile-save success (`contexts/app-session-provider.tsx:144`) |
| Travel | `local-first-trip-outfits-service.ts:80-82`, fresh, inline |

Storage (Phase 03, D16): the profile service stores the **relative**
storage key (`pathFromUri`), never the uploads service's absolute
`file://` URI; `imageUriFor`/`pathFromUri` self-heal old absolute paths
at read time. The headshot lives in the existing `'haircut-headshot'`
folder under `Paths.document` (durable, not Caches). No new category, no
re-save of existing files, no upload to any additional service.

## The canonical visualization request contract

`domain/ai-prompts/visualization-contract.ts` — the single contract every
active generation workflow must satisfy. Three separated responsibilities:

- **Identity** — the profile photograph determines WHO appears. It is an
  identity reference, not a style reference.
- **Garment** — the wardrobe determines WHAT that person is wearing.
  Pieces are the authoritative outfit composition (real wardrobe ids
  where the outfit came from the closet).
- **Composition** — exactly one subject, full figure, Vesture Editorial
  Realism presentation (the shared `STYLE_PREAMBLE`).

`validateVisualizationRequest` (request shape) and
`validateSketchPromptText` (prompt text) are the pure checks. All three
outfit-sketch prompt builders (`buildTierSketchPrompt`,
`buildClosetOutfitSketchPrompt`, `buildTripDaySketchPrompt`) are pinned
against the contract by `domain/ai-prompts/__tests__/visualization-contract.test.ts`
— with an identity reference present (identity instruction present, no
skin-tone negatives, no "menswear", no generic-appearance fragment) and
absent (generic brief present, no identity instruction).

There is no single shared request *format* beyond this contract: the three
builders keep their own prompt input shapes, and the shared pieces are the
low-level helpers (`generateImage`, `buildSubjectRenderingBrief`,
`buildIdentityReferenceInstruction`, `STYLE_PREAMBLE`, `model-config`).
The shared sketch preamble (`domain/ai-prompts/sketch-style-preamble.ts`)
is imported by exactly those three builders. `closet-item-sketch`,
`closet-item-pair-sketch`, `fragrance-sketch`, and haircut have their own
preambles.

## Path 1 — Style a piece (tier sketches)

- **Entry:** `/create-look` → `/results/[requestId]`. Single look:
  `app/results/useResultsData.ts`; multiple: `MultiLookResults.tsx` → both
  call `outfitsService.generateOutfits`.
- **On-device:** `local-first-outfits-service.ts` →
  `generateOutfitsLocally` (`lib/outfits-ai/outfits-generation-service.ts`).
  One `createStructuredResponse` text call (textModel); each anchor image
  attached as an `input_image` data URI. One extra vision call per anchor
  image (`resolveAnchorDescriptionForSketch`): description, anti-drift
  terms, sampled colour, once per batch. Sketches run tier by tier
  (`generateSketchesForOutfit` → `generateTierSketchLocally`,
  `tier-sketch-service.ts`): `outfitSketchModel`, `1024x1536`,
  `feature: 'outfit-sketch'`.
- **Reference images:** headshot only, as `styleRefImageUrls`, when it
  exists. The anchor garment photo is **not** attached to the image call —
  it reaches the image only as text (vision description, anti-drift,
  colour lock).
- **Garment resolution:** open mode = free-text pieces. `closetOnly`:
  `buildTierRoleShortlists` restricts the JSON-schema enum to valid ids;
  `resolveClosetOnlyRecommendation` maps ids to `closetItemIds`.
  `findBestClosetMatch` / `resolveClosetConstrainedPieces` run at display
  time only — no effect on generation.
- **Persistence:** images via `saveImageBase64('tier-sketch',
  '<requestId>-<tier>-<variantIndex>')`; the outfit row is saved with
  `upsertGeneratedOutfit` (SQLite) after all sketches finish. Phase 03
  (D8): `closetItemIds`/`framework` are now carried in the rawResponse
  snapshot per tier and read back by `mapToOutfitResponse` — previously
  they were lost on reload (Tier Detail, history reopen, refetch,
  regenerate). `sketchStatus` is already `ready`/`failed` when the call
  returns, so frontend polling does nothing on this path.
- **Retries:** `withRetry` + model fallback only. A failed sketch is
  stored as `failed` with `sketchErrorMessage`. No retry action in the UI:
  `LookResultCardView` renders `GeneratedSketchPanel` without `onAction`.
- **Cancellation:** `MultiLookResults` passes `{ signal }`, but the
  on-device service ignores it (known limitation, below).
- **Backend fallback:** `outfits.service.ts` → `tierSketchService`
  (background, staggered, parallel); images to storage, row updated with
  an https sketch URL; frontend polls.

## Path 2 — Build from closet

- **Entry:** `app/GenerateOutfitsScreen.tsx` →
  `closetService.generateOutfits` → `generateOutfitsLocally`
  (`lib/closet-ai/closet-outfit-generation-service.ts`). The UI result
  goes through the `closet-outfit-to-recommendation` adapter into
  `LookResultCardView`.
- **Text step:** one combined `createStructuredResponse` for N outfits
  (default 5). The JSON-schema enum is restricted to shortlisted closet
  ids; `toIndexItem` sends item metadata only (no images).
  `resolveChoiceOutfits` + `ensureFootwearPresent` map ids back to real
  `ClosetItem`s.
- **Sketches:** `attachSketchesProgressive` returns immediately with every
  outfit `pending` (first outfit its own lane, the rest through a
  concurrency limit of 2). Each sketch goes through
  `generateClosetOutfitSketchLocally` (`outfitSketchModel`, `1024x1536`,
  `feature: 'outfit-sketch'`).
- **Reference images:** headshot only. Closet item photos/sketches are
  **not** attached; items reach the image only as text
  (`ClosetOutfitSketchItem` in `buildClosetOutfitSketchPrompt`).
- **Persistence:** images via `saveImageBase64('tier-sketch', outfitId)`.
  Job state lives in an in-memory `Map` (polled by the UI). Only feedback
  rows are written to the database; outfits are kept only if the user
  saves them.
- **Retries:** per-outfit try/catch marks that outfit `failed`. The UI's
  "retry" re-sketches through `updateOutfitAccessories`.
- **Backend fallback:** `closet-outfits.service.ts`, job/poll with
  concurrency.

## Path 3 — Ask a stylist

Exactly path 1 with a `stylistId`. `outfitsService.inferStylistTier`
(one textModel call) picks a tier, then routes to `/results/[requestId]`
with `stylistId`, `selectedTiers: [tier]`, `additionalDetails = brief`.
References, headshot, persistence, fallback, and retries are identical
to path 1. There is no stylist-specific sketch code.

## Path 4 — Weekly planning

**No week-specific generation path exists**, on-device or backend.
"Plan my week" and "Change outfit" just go to `/create-look` (path 1).
Existing outfits are assigned with `assignOutfitToWeekDay` /
`assignClosetOutfitToWeekDay`. Week only re-reads stored results.

## Path 5 — Travel planning

- **Entry (text):** `tripOutfitsService.generateTripOutfits` →
  `generateTripOutfitsLocally` (`lib/trips-ai/trip-day-generation-service.ts`).
  Anchored/auto mode: one `createStructuredResponse` (anchor photos
  attached as `input_image` data URIs). `fullCloset` mode: one shape call,
  then one choice call per day (falls back to a safe default pick on
  failure).
- **Sketches:** started automatically for every day with
  `sketchStatus === 'not_started'` → `startDaySketchLocally`
  (`trip-day-sketch-service.ts`): `outfitSketchModel`,
  `feature: 'trip-sketch'`. There is **no concurrency limit** — the
  effect fires every day's sketch at once (known limitation, below).
- **Reference images:** headshot only. Pieces are plain text strings; no
  garment images go to the image call.
- **Garment resolution:** `fullCloset` days set `closetItemIds`
  (`trips-closet-only.ts`); anchored/auto days leave them undefined and
  match only at display time.
- **Persistence:** `startDaySketchLocally` awaits the whole generation
  before returning `jobId`, so the first poll already resolves. Job state
  is an in-memory `Map` — an unknown `jobId` (e.g. after a relaunch)
  returns `failed`. Images via `saveImageBase64('tier-sketch', jobId)`;
  the day is saved via `persistDay`.
- **Retries/regeneration:** "Not for me" → `regenerateTripDayLocally`;
  the new day comes back `not_started` and the auto effect sketches it.
- **Backend fallback:** `trips.service.ts`.

## Path 6 — Outfit variants (all reachable)

1. **Several looks in the same tier:** sequential `generateOutfits`
   calls with `variantContext: {index, total, previousVariations}`
   (`MultiLookResults.tsx`). Sketching is otherwise path 1.
2. **Closet outfit variations:** `generateOutfitVariationsLocally` — one
   text call to swap 1–2 items, then the same progressive sketch path as
   path 2.
3. **Trip day variants:** `generateTripDayVariantsLocally` — a
   closet-only swap, no sketch (results come back `not_started`).

References, headshot, and persistence follow the parent path in each case.

## Path 7 — Customization

### 7a. Regenerate a tier — code exists, NO UI CALLS IT

`useResultsActions.ts` defines `handleRegenerate`, but
`app/results/[requestId].tsx` never destructures it and `MultiLookResults`
hard-codes `isRegenerating: false`. No other caller exists.

Phase 03 (D15) fixed the implementation so it is safe to wire up later:
`regenerateTierLocally` now reuses `generateSketchesForOutfit`'s preamble
— vision-derived anchor description + anti-drift + colour lock, the real
subject brief (with `hasIdentityReference`), and the headshot — instead of
the old `null, null, ''` sketch call; fragrances are re-scored from the
original request's inputs instead of being wiped to `[]`; and
`buildRegenerateTierInstructions` takes the stored `stylistId` and applies
the persona rules. Only the regenerated tier is sketched; siblings are
untouched. Anti-drift/colour metadata are not stored (no columns) — they
are re-derived via `resolveAnchorDescriptionForSketch` at the cost of one
vision call, the same as a fresh generation. The regenerated outfit is a
new composition: it does **not** carry forward the old tier's
`closetItemIds`/`framework`; D8 persistence is what makes them survive
reload. The trip-day regenerate (`regenerateTripDayLocally`) *is* live
and builds a full brief via `startDaySketch`.

### 7b. Accessory toggles — reachable

- Closet outfits: `updateOutfitAccessoriesLocally` — no AI text call;
  hat/bag toggles applied deterministically, then `attachSketch` awaited
  synchronously. Phase 03 (03.6 #8): the `whyItWorks` text is amended
  with a factual note naming the change instead of reusing stale
  commentary.
- Trip days: `updateDayAccessories`, then an explicit `startDaySketch`.

Outfit chat (`services/outfit-chat`) is API/mock only — no local-first
module, no sketch.

## Path 8 — Explicit sketch regeneration

| Surface | Trigger | What runs |
|---|---|---|
| Trip day | "Redo sketch" menu / panel action | `handleGenerateSketch` → `startDaySketch`, a fresh full generation (path 5) |
| Closet outfit | Retry in the overview | `handleRetrySketch` → `updateOutfitAccessories` with unchanged hat/bag, re-sketches synchronously |
| Closet item (single garment) | "Regenerate sketch" | `generateItemSketch` → vision describe, then `garmentSketchModel` / `feature: 'closet-sketch'`, no figure, no identity. On-device there is no edge-clipping retry; the backend has one. |
| Look results / Tier Detail | None | `GeneratedSketchPanel` has no `onAction`, so a failed tier sketch can't be retried from the UI |

## Likeness defects D13–D17 — outcomes (Phase 03)

| Defect | Outcome |
|---|---|
| D13 skin-tone negatives contradicting the photo | **Fixed.** `buildNegativeInstruction` takes `hasIdentityReference` and skips the skin-tone branch when true; physique negatives stay. All call sites already thread the flag into `buildSubjectRenderingBrief`. |
| D14 hardcoded "menswear" in the shared sketch preamble | **Fixed.** "Editorial menswear illustration" → "Editorial fashion illustration"; "luxury menswear style board" → "luxury fashion style board". Same-class unconditional occurrences also fixed (`closet-vision.prompts`, selfie-review + compatibility schema descriptions). Gender-branched text is correct and untouched. |
| D15 regeneration losing original sketch inputs | **Fixed** (latent — no UI calls it yet). See 7a above. |
| D16 fragile `file://` headshot storage + silent generic fallback | **Fixed.** Relative storage key persisted; old absolute paths self-heal at read time; `localImageToDataUrl` warns on a missing file instead of returning null silently. Headshot stays in the existing `'haircut-headshot'` folder under `Paths.document`. |
| D17 backend headshot unreachable (not an allowed upload category) | **Resolved by retirement — no code change.** The backend is being retired; no local-first path depends on its headshot. Do NOT enable a backend upload category. Residual: if the load-time service fallback ever selected the API service, its headshot could not be filled — load-time only, effectively never; noted, not fixed. |

Related, fixed in Phase 03: **D31** (`tool_choice: { type:
'image_generation' }` in the shared domain request builder — the backend
gets it via its re-export shim); **D11** (on-device client warns when
style-ref URLs fail the `https:`/`data:` check instead of silently
dropping every reference); **D8** (`closetItemIds`/`framework` persisted
in the rawResponse snapshot per tier — see Path 1).

Related, assessed, no change: **D26** (storage keys have no identity
component, but overwrite semantics mean a regenerated sketch replaces the
file at the same key, so the displayed image updates). **D12** (backend
prompt/attachment mismatch — backend-only, retired, not repaired).

## Wardrobe integrity (03.6) — outcomes (Phase 03)

| # | Check | Result |
|---|---|---|
| 1 | Build from closet uses only actual wardrobe identifiers | PASS (unchanged) |
| 2 | Directly selected items need no approximate matching | **Fixed** — `OutfitPieceMeta.closetItemId` set by both synthesizers; display resolves by direct id first (100% confidence), fuzzy only as fallback; stale id falls through to fuzzy |
| 3 | Starting-piece labels require explicit user-selected anchors | **Fixed** — no anchor row without real anchor text; generic fallbacks no longer leak through as display text |
| 4 | Unanchored outfits get no fabricated anchor-based titles | **Fixed** — adapter reports `anchorItem: ''`; `buildEditorialOutfitTitle` returns the outfit's own title as-is |
| 5 | Garment imagery resolves from actual wardrobe records | **Fixed** (Build from closet) — fixed by #2/#3/#4: no anchor row, every piece resolves by direct id, anatomy tiles show the real photo |
| 6 | Optional outfit roles may stay empty | PASS (unchanged; caveat: `ensureFootwearPresent` still deterministically adds footwear when missing) |
| 7 | Layering physically coherent | PARTIAL (structural only — one item per slot, suit dual-role normalization, duplicate-id rejection, weather-gated slots; no cross-slot physical-compatibility check; out of scope) |
| 8 | Styling commentary matches the selected garments | **Fixed** — shared pure `amendWhyItWorksForItemChange`; `ensureFootwearPresent` and `updateOutfitAccessoriesLocally` amend on deterministic changes. Trip rationale staleness is out of scope (`UpdateTripDayAccessoriesParams` documents title/rationale as "left untouched") |
| 9 | Outfit illustrations don't invent extra visible pieces | PASS at prompt level only (exclusivity rule, QUALITY_ADDENDUM "do not add…"; no post-generation image check) |
| 10 | Redundant textual outfit frameworks removed | **Fixed** — `<OutfitFrameworkView>` removed from `LookResultCardView`, component deleted. Framework data is still persisted (D8) and still drives composition; only the redundant textual breakdown is gone |

## Known limitations left open (not Phase 03 scope)

- **D12** backend prompt/attachment mismatch (`Boolean(headshotImageUrl)`
  vs `https://` check) — backend-only, retired, not repaired.
- **Abort signal ignored** by on-device `generateOutfits`
  (`local-first-outfits-service.ts`).
- **No concurrency limit on trip-day sketches** on-device; closet
  sketches are limited to 3.
- **Trip and closet sketch job state is in-memory only** — after a
  relaunch, a pending trip job reports `failed`.
- **No re-sketch for tier/look results** from the UI
  (`GeneratedSketchPanel` has no `onAction`).
- **No week-specific generation path** — Week reuses path 1 through
  navigation (by design, not a defect).
- **Trip rationale staleness** — `updateDayAccessories` leaves
  title/rationale untouched by design; threading rationale through would
  be a bigger change (Phase 04/05 candidate).

## Validation

- Mocked/controlled: unit tests pin the three prompt builders against
  the visualization contract, the D13/D14/D16/D31/D11 fixes, the D8
  round-trip, the D15 regenerate inputs, and the 03.6 behaviors
  (see `VESTURE_MIGRATION_TRACKER.md` §17 for the full list).
- **One representative paid live-generation test is PENDING Karim's
  device.** `OPENAI_API_KEY` is absent on this VM and Karim's saved
  photograph + actual wardrobe live on his iPhone (local-first DB), not
  here. Do NOT run numerous paid generations. Do NOT mark likeness
  visually resolved because the code attaches a photograph — request
  correctness is not visual fidelity. Likeness acceptance is three-level:
  (a) reference image attached, (b) identity conditioning effective,
  (c) recognizable likeness — (c) is Karim's call on his physical iPhone.

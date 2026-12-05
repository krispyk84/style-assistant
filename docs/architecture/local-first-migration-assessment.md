# Vesture Local-First Architecture Assessment

Prepared by: Claude Code (research + analysis, read-only — no code, schema, or
infrastructure changes made in the course of this assessment).
Status: **planning only, not approved, not implemented.** Nothing here has
been merged or acted on. Any implementation must happen on a separate
branch after explicit sign-off on a specific target architecture.

Scope note: this assessment was produced immediately after completing a
migration of Vesture's backend from Render + Supabase Cloud to a
self-hosted Docker stack on a Synology NAS (branch `migration/self-hosted-nas`,
documented in `self-hosting/docs/`). That work is referenced throughout
where relevant — in several places it changes what a "server" would even
mean for Vesture going forward, and it is not wasted effort under any of
the three architectures proposed here (see §10, §13).

**Decision status (2026-12-05): Architecture 2 — fully serverless —
selected**, with seasonal content (colors/trends/haircut-trends) handled
by **per-device generation on an on-device schedule** rather than a shared
server-side cache, since Vesture is single-user today (§6, §10, §15
updated below to reflect this; §1's original three-way comparison is left
intact as the reasoning trail that led here). This section of the document
is still pure planning — no implementation has started.

---

## 1. Executive summary

Vesture's backend is not one monolithic thing — it's roughly three
different categories of capability wearing the same Express server:

1. **Plain CRUD over the user's own data** (profile, closet items, saved
   trips, trip plans, closet export, the sync modules) — this is the
   majority of backend code by file count, and it is genuinely,
   unambiguously portable to on-device storage. Nothing about it needs a
   server; it's server-side today because the app was built
   database-backend-first, not because the logic requires it.
2. **AI-dependent features that need an API secret** (outfit generation,
   sketch generation, closet analysis, trip planning, second opinions,
   selfie/compatibility checks, haircut, fragrance ID) — a large amount of
   the *business logic* around these (taxonomy engines, prompt
   construction, deterministic guardrails) is pure, dependency-free
   TypeScript that can run anywhere. What can't run on-device without a
   real tradeoff is custody of `OPENAI_API_KEY`/`GEMINI_API_KEY`.
3. **Genuinely server-shaped capability with no per-device analog** — a
   small, specific set: the three seasonal shared-content pipelines
   (seasonal colors, seasonal trends, haircut trends) and the scheduler
   that keeps them fresh on a wall-clock cadence independent of any one
   device being open. This is the one piece of the audit that isn't "the
   current architecture happens to use a server," it's "this task
   structurally requires something to be running when the user's phone
   isn't."

**Bottom line recommendation:** a fully serverless Vesture (Part 10's
"Architecture 2") is not realistically achievable without either dropping
the three seasonal-content features or accepting that every device
redundantly regenerates the same shared seasonal content (which also
breaks the whole reason that content is cached/shared in the first place).
**Architecture 1 — local-first hybrid, with a minimal backend reduced to
almost nothing** — is the realistic, defensible target. The "minimal
backend" in that architecture is not a scaled-down version of today's
Express app; it is close to a single scheduled job plus a thin read API,
which is a dramatically smaller and cheaper thing to run than what exists
today (and still fits comfortably on the NAS stack already built).

Two things are worth being direct about, since you explicitly asked for
criticism rather than validation:

- **This would be a substantial, multi-month engineering effort**, not an
  incremental improvement. 31 Prisma models, ~25+ backend service files
  with real logic, a new local image-durability layer, and an inversion of
  the existing sync system's trust model (today it treats the server as
  authoritative; local-first requires the opposite) are all genuinely large
  pieces of work. This is comparable in scope to the self-hosting
  migration just completed, not smaller than it.
- **Some of what a local-first migration would fix, it would also fix as a
  side effect of doing the work carefully — and some of it could be fixed
  today, independent of this entire migration.** The "original photo
  disappears but the sketch survives" bug (§9) has a root cause that's
  fully understood now and is a same-sized fix whether or not you pursue
  local-first. Don't let "we're planning a bigger migration" become a
  reason to leave a known, understood, user-visible bug unfixed for
  months — it's worth asking whether to patch it now, independent of this
  plan.

---

## 2. Current architecture diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│  iPhone (Expo / React Native)                                        │
│                                                                        │
│  Screens (expo-router) ── hooks ── services/*                        │
│                                      │                                 │
│            ┌─────────────────────────┼───────────────────────────┐   │
│            │                         │                           │   │
│     AsyncStorage                lib/api/api-client.ts      Supabase  │
│   (lib/*-storage.ts,          (Bearer-token REST calls)   JS client  │
│    CAS reconciliation                 │                   (lib/supabase.ts)│
│    for 4 domains only)                │                           │   │
│            │                          │                           │   │
└────────────┼──────────────────────────┼───────────────────────────┼───┘
             │                          │                           │
             │ sync (4 domains)         │ HTTPS                     │ HTTPS
             ▼                          ▼                           ▼
   (server, see below)      Express/Prisma backend          Supabase Auth
                             (Render → NAS as of this         server
                             session's migration)            (sign-in/session
                             │        │        │              lifecycle only;
                        Postgres   OpenAI    Gemini            backend never
                        (user      API      API (haircut,      touches this
                        data +     (most AI  seasonal           directly for
                        5-7 shared  features) text)             anything but
                        global                                  verifying a
                        content                                 bearer token)
                        models)
```

Already true today, confirmed by this audit, and worth knowing before
assuming the diagram above is "backend-centric by necessity":

- **Weather** (`services/weather/weather-api-client.ts`) and **destination
  autocomplete** (`services/destination/mapbox-destination-service.ts`)
  already bypass the backend entirely — direct device→Open-Meteo and
  device→Mapbox calls. There is no weather/destination/geocoding module
  anywhere in `backend/src`.
- **Auth session lifecycle** (sign-in, token refresh, persistence) is
  already 100% device↔Supabase-Auth-server. The backend's only auth role
  is verifying a bearer token on each API call and filtering rows by
  owner.
- **Analytics/Crashlytics** already go device→Firebase directly.
- **iOS Share Extension** and **Apple Reminders export** are already
  fully on-device/native, zero backend dependency (see §3.11, §3.12 below
  for detail).

So the diagram's "backend in the middle" shape is real for data
persistence and AI, but already false for three of the integrations the
original prompt specifically asked about.

---

## 3. Complete backend dependency inventory

Grouped by backend module (`backend/src/modules/*`), with the specific
questions from the original request answered per capability. "Portability"
uses three tiers used consistently through this document:

- **Trivial** — pure CRUD or pure deterministic TypeScript, no secret, no
  shared state. Copy/adapt to a local repository class with minimal risk.
- **Hybrid** — deterministic scaffolding (often substantial) wrapping one
  or more calls that need an AI provider secret. The logic ports; the
  secret-custody question is the open issue (see §6).
- **Server-shaped** — needs something other than "this user's own device"
  to exist: shared/global content, a wall-clock scheduler, or multi-device
  coordination.

### 3.1 User profiles and settings

- **What it does today:** `backend/src/modules/profile/` — single-row
  Prisma upsert per `supabaseUserId` (`UserProfile` model), plus one-time
  legacy-migration logic for orphaned pre-auth rows.
- **Why server-side today:** no real reason beyond "the app has a
  database-backend by default." No AI, no third-party secret.
- **Genuinely needs a server?** No.
- **Portability: Trivial.** Direct port to a local `UserProfile` table.
  `app-settings-storage.ts` already stores sensitivity/appearance
  preferences locally and never synced — settings as a category are
  already local-only.
- **Migration requirement:** move the one-time legacy-row-migration logic
  (irrelevant once there's no shared Postgres to have accumulated orphans
  in) and otherwise a straight schema port.
- **Tradeoffs:** none meaningful. Strictly simpler on-device.

### 3.2 Onboarding data

Feeds directly into `UserProfile` (gender, measurements, style
preference, notes) via `app/OnboardingScreen.tsx` → `useOnboardingForms.ts`
→ `onboarding-mappers.ts` → the profile save call. No separate backend
module. **Portability: Trivial**, same as §3.1.

### 3.3 Closet inventory

- **What it does today:** `backend/src/modules/closet/` — full CRUD
  (`closet.repository.ts`), AI-assisted autofill/analysis
  (`closet-analysis.service.ts`), closet-only outfit generation (a
  ~520-line pure deterministic taxonomy/slot engine,
  `closet-outfit-builder.ts` + `closet-taxonomy.ts`, wrapped around 1-2 LLM
  calls), closet matching (deterministic gate + LLM tiebreak), item sketch
  generation (job+poll pattern), wardrobe analysis (SHA-256 content-hash
  caching + LLM narrative).
- **Why server-side today:** CRUD has no reason; sketch/analysis/matching
  need the OpenAI secret; the job+poll pattern for sketches exists because
  of Render's ephemeral disk and shared-process concurrency limits, not
  because async image generation inherently needs a server.
- **Genuinely needs a server?** Only the parts touching OpenAI.
- **Portability:**
  - CRUD, taxonomy engine, sensitivity rules, prompt builders, response
    mappers, matching's deterministic gate: **Trivial.**
  - Vision analysis, sketch generation, matching's LLM tiebreak, wardrobe
    analysis's narrative step: **Hybrid** — see §6 for how the secret
    question resolves.
- **Migration requirement:** move `ClosetItem` table + the ~520 lines of
  taxonomy/matcher logic verbatim (it's already dependency-free
  TypeScript); replace the job+poll sketch pattern with a simpler
  synchronous-or-callback pattern now that there's no shared-server
  concurrency limit to protect (one device, one user, no neighbor's
  request competing for the same worker pool).
- **Tradeoffs:** closet matching currently filters against the *whole*
  closet before the LLM tiebreak call — on-device this becomes a query
  against local SQLite instead of a Prisma query, same shape, no loss.
  Content-hash wardrobe-analysis caching ports directly (hash + cached
  result both become local rows instead of DB rows).

### 3.4 Original garment photographs

See §9 (dedicated section — this is the one area with a confirmed,
specific bug worth understanding in full before designing the local
replacement). **Portability: the storage model needs an actual redesign,
not just a port** — today's model (remote URL + a separately-owned,
independently-deletable blob-fallback row) is the direct cause of the
photo-loss bug, and copying it as-is on-device would be a mistake, not a
simplification.

### 3.5 Generated garment sketches

- **What it does today:** sketch bytes generated via OpenAI image calls,
  stored both as a durable file (local disk or S3) and inline in Postgres
  as a `Bytes?` blob on the *same row* as the URL (`ClosetItem`,
  `TierResult`, `ClosetSketchJob`, `TrendSketch`, `ColorSwatchSketch`,
  `HaircutOption`, `UploadedImage` — seven models total have this
  pattern).
- **Why server-side today:** image generation needs the OpenAI secret;
  the DB-blob duplication is specifically a Render-ephemeral-disk
  workaround (confirmed in the storage-pipeline audit), not a deliberate
  architecture choice.
- **Genuinely needs a server?** Only the generation call itself.
- **Portability: Hybrid** for generation; **Trivial, and actively better,**
  for storage — on-device there's no "ephemeral disk" problem to work
  around, so the DB-blob-duplication pattern should be dropped entirely in
  favor of a real local file plus a lightweight metadata row (path, mime
  type, status). This removes complexity rather than porting it.
- **Tradeoffs:** none negative. This is a case where local-first is
  strictly simpler than what exists today.

### 3.6 Saved outfits

- **What it does today:** `backend/src/modules/outfit-history-sync/` (the
  module built earlier in this same session to replace direct-Supabase
  access) — CAS-versioned CRUD, no AI.
- **Why server-side today:** multi-device/cross-session sync via
  optimistic concurrency (`syncVersion`).
- **Genuinely needs a server?** Only if multi-device sync is a kept
  requirement — see §3.19/§7 for how CloudKit could serve this role
  instead of a custom sync server.
- **Portability: Trivial** for the data itself (plain CRUD once sync is
  reconsidered); the sync protocol's fate is the open design question, not
  the data model.

### 3.7 Outfit generation history

`backend/src/modules/outfits/` — `OutfitRequest`/`OutfitResult`/
`TierResult`, with `HISTORY_RETENTION_LIMIT = 50` pruning that explicitly
cross-checks against favourites/week-plan before deleting (the exact
pruning-protection logic that had the production bug fixed earlier this
session). **Portability: Hybrid** — generation needs the AI secret;
storage/retention/pruning is **Trivial** and, like sketches, is actually
simpler on-device (no shared-table-size pressure driving a 50-row cap in
the first place — that cap exists to bound a shared Postgres instance's
growth across the retention window, not because 50 is architecturally
meaningful to one user's own history).

### 3.8 Outfit feedback and learning

`lib/match-feedback-storage.ts`, `lib/recommendation-feedback-storage.ts`
— **already 100% local, never synced to any backend today.** Flagged in
the local-storage audit as unbounded/never-pruned AsyncStorage arrays —
this is a genuine current-state risk independent of the local-first
question (see §2's capacity-risk note, §5).

### 3.9 Weekly outfit planning

`backend/src/modules/outfit-history-sync/` (week-plan half) + local
`lib/week-plan-storage.ts` (self-limiting 7-day window, pruned on every
load). **Portability: Trivial**, same sync-protocol caveat as §3.6.

### 3.10 Travel planning, saved trips, packing lists, anchor recommendations

- **Saved trips / trip plans** (`backend/src/modules/trips/
  saved-trips.service.ts`, `trip-plans.service.ts`): **Trivial**, pure
  CRUD including one atomic multi-table transaction for anchor
  replacement — direct SQLite transaction equivalent.
- **Trip outfit generation / per-day regen / day-variants**
  (`trips.service.ts`): **Hybrid** — real deterministic guardrails
  (outerwear/footwear repetition caps across days, anchor-pin
  formality-distance tolerance) wrapping OpenAI calls. The guardrail logic
  is dependency-free and portable as-is.
- **Trip day sketch generation** (`trips.service.ts`'s background job):
  **Hybrid**, same job+poll-is-no-longer-needed simplification as §3.5.
- **Trip itinerary PDF extraction** (`trip-itinerary/`): `pdf-parse`
  (pure CPU, no network) + deterministic date-window filter + one LLM
  summarization call. **Portability: Hybrid**, trivially so — `pdf-parse`
  works identically in a React Native/Node context or could run via a
  pure-JS PDF parser on-device; only the summarization call needs the
  secret.
- **Packing lists**: `lib/trip-packing.ts` (`buildPackingList`) — **already
  pure client-side TypeScript today, confirmed in the earlier
  audit summary at the top of CLAUDE.md's repo map.** Nothing to migrate.
- **Anchor recommendations**: `lib/trip-anchor-recommender.ts` — **already
  pure client-side TypeScript today.** Nothing to migrate.
- **Apple Reminders export** (`app/packing-list.tsx`'s
  `exportToReminders`): **confirmed already 100% on-device** — reads the
  trip plan from local storage, writes directly to iOS Reminders via
  `expo-calendar`/EventKit. Zero backend involvement today, zero change
  needed for any architecture option.

### 3.11 Closet matching

Covered in §3.3 — deterministic gate (**Trivial**) + LLM tiebreak
(**Hybrid**).

### 3.12 Wardrobe Intelligence Score

`backend/src/modules/wardrobe-score/` — three sub-dimensions:
- **Essentials coverage** and **versatility/functionality**: confirmed
  **100% pure, deterministic, zero-dependency TypeScript** over a static
  JSON ruleset (`config/wardrobe-scoring.json`) and the closet array
  already in memory. **Portability: Trivial, directly copy-portable with
  zero rewrite.**
- **Trend relevance**: one OpenAI call + style-guide RAG lookup + a
  process-local 4-hour in-memory cache (trivially becomes a device-local
  cache). **Portability: Hybrid.**

### 3.13 Wardrobe analysis history (Vittorio & Alessandra)

`closet-wardrobe-analysis.service.ts` — SHA-256 content-hash caching +
delta diffing (**Trivial**, pure TS) + 1-2 LLM narrative calls
(**Hybrid**).

### 3.14 Uploaded style guides

`backend/src/modules/style-guides/` — no HTTP routes of its own; an
internal RAG building block (OpenAI-hosted Vector Store) spliced into six
other features' prompt construction (outfit generation, trip generation,
compatibility check, selfie review, second opinion, trend relevance).
- **Genuinely needs a server?** Not a *Vesture* server specifically — it
  needs the OpenAI secret and a stored vector-store ID, same custody
  question as every other AI call. But the index itself is inherently
  centralized (it's OpenAI's own hosted infrastructure, account-scoped,
  built from admin-uploaded documents) — it is **not per-user, per-device
  data**, so "porting" it on-device doesn't really make sense as a
  concept; the right framing is "the vector-store ID is a small app
  constant, and any device with the OpenAI secret can query it directly."
- **Portability: Server-shaped in the sense that it's shared content, but
  trivially queryable from anywhere with the secret** — effectively
  identical in shape to §3.16's seasonal content, except it doesn't need a
  *scheduler*, just a stable ID.

### 3.15 Shopping and closet compatibility analysis ("Check a piece")

`backend/src/modules/compatibility/` — profile/upload CRUD (**Trivial**) +
style-guide RAG + one vision call (**Hybrid**). Same shape repeated nearly
identically for **selfie review** (`selfie-review/`).

### 3.16 Destination autocomplete

**Already direct device→Mapbox today, confirmed via the backend-module
audit — no backend module exists for this at all.** Nothing to migrate;
this capability is already architecturally exactly what a local-first
target would want.

### 3.17 Weather and climate lookups

**Already direct device→Open-Meteo today**, same as above — no API key
even involved (Open-Meteo requires none). Nothing to migrate.

### 3.18 Image processing

Covered across §3.4/§3.5/§9 — `expo-image-manipulator` already does
resize/compress/format-normalize client-side before every upload; the
part that currently requires a round-trip is the upload+persist step
itself, which disappears entirely once images are written straight to
local durable storage (§5).

### 3.19 AI prompt construction

Confirmed across the AI-feature audit: the *overwhelming majority* of
prompt-construction code (`backend/src/ai/prompts/*`) is pure,
side-effect-free TypeScript — string templates with conditional branching
on already-known data (profile fields, weather, selected tiers, closet
shortlists). This is **directly portable, verbatim, to on-device code** in
nearly every case. The exceptions are prompts that need data a server
currently fetches via Prisma mid-construction (e.g. outfit generation
pulling the user's full closet shortlist, or usage history for help-me-pick)
— but that data is the user's own, and in several cases is *already*
cached locally; the fetch just needs to point at local storage instead of
a Prisma call.

### 3.20 AI response processing

Also largely portable: zod/schema validation, ID-resolution against local
data (e.g. closet-only mode's "the model picked IDs, resolve them to real
items" step), and several pieces of **real defensive logic worth
preserving, not discarding, in a migration**:
- Anti-hallucination ID validation (fit-check, help-me-pick, wardrobe-score)
- A regex PII/ID-leak scrubber (`stripLeakedIdentifiers` in
  closet-fit-check) applied to AI-generated prose before it's shown
- Deterministic caps the app explicitly does not trust the model with
  (trip outerwear/footwear repetition limits, footwear-presence guarantee
  in closet outfits)

All of this is pure TypeScript operating on the AI response plus local
data — **Trivial** to port, and should be ported as-is rather than
re-derived, since it represents real correctness work already done.

### 3.21 Authentication

Covered in detail in §7. Headline: session lifecycle is already
backend-independent; the backend's only role is bearer-token verification
(itself a round-trip to Supabase, not a local secret check) and row-owner
filtering, which becomes structurally moot with per-device data.

### 3.22 Subscriptions and entitlements

**Confirmed: this does not exist anywhere in the codebase today.**
Searched case-insensitively for `StoreKit`, `subscription`, `entitlement`,
`IAP`, `RevenueCat`, `paywall`, `premium` across the entire repo — zero
real matches (the only hits are unrelated: RxJS-style event subscriptions,
iOS App Group *entitlements* files, and "premium" as a budget-preference
string value in profile data, not a product tier). There is no migration
work here because there is nothing to migrate — any subscription system
would be new work regardless of which architecture is chosen. See §7 for
how StoreKit would fit if one is ever added.

### 3.23 Analytics and crash reporting

**Confirmed already fully on-device→Firebase, zero backend coupling,
today.** `lib/analytics.ts`/`lib/crashlytics.ts` call
`@react-native-firebase/*` directly. Nothing changes under any of the
three proposed architectures.

### 3.24 iOS Share Extension

**Confirmed already fully native/on-device.** The extension
(`plugins/share-extension/ShareViewController.swift`, installed via the
custom Expo config plugin `plugins/with-closet-share-extension.js`) writes
the shared image + metadata into an App Group container and schedules a
local notification — iOS 18 blocks auto-launching the host app from a
share extension, so this handoff pattern is required regardless of backend
architecture, not a workaround for one. `lib/share-handoff.ts` ingests the
pending share on next app launch, entirely client-side. The **only**
backend dependency is downstream, once the user is back in the app: the
AI "analyze this piece" call the share flow routes into
(`useClosetFitCheck.ts`) — same secret-custody question as every other AI
feature, not something specific to the Share Extension mechanism.

### 3.25 Apple Reminders integration

Covered in §3.10 — confirmed already fully on-device via `expo-calendar`.

---

## 4. Feature-by-feature migration feasibility matrix

| Feature | AI? | Server-only reason | Portability |
|---|---|---|---|
| Profile / onboarding | No | none | **Trivial** |
| Closet CRUD | No | none | **Trivial** |
| Closet taxonomy/matching engine | No (gate), Yes (tiebreak) | OpenAI secret (tiebreak only) | **Trivial / Hybrid** |
| Closet vision analysis / autofill | Yes | OpenAI secret | **Hybrid** |
| Closet item sketch generation | Yes | OpenAI secret (not job/poll — that's a Render artifact) | **Hybrid** |
| Closet-outfit generation + sketches | Yes | OpenAI secret | **Hybrid** |
| Wardrobe analysis (Vittorio/Alessandra) | Yes | OpenAI secret | **Hybrid** |
| Wardrobe Intelligence Score (essentials/versatility) | No | none | **Trivial** |
| Wardrobe Intelligence Score (trend relevance) | Yes | OpenAI secret + style-guide RAG | **Hybrid** |
| Outfit generation (Create a Look) | Yes | OpenAI secret | **Hybrid** |
| Outfit sketch generation | Yes | OpenAI secret | **Hybrid** |
| Anchor vision description | Yes | OpenAI secret | **Hybrid (trivially so — stateless)** |
| Stylist-tier inference | Yes | OpenAI secret | **Hybrid (most trivially portable AI feature in the app — no DB dependency at all)** |
| Second opinion / virtual stylist | Yes | OpenAI secret + style-guide RAG | **Hybrid** |
| Outfit chat | Yes | OpenAI secret | **Hybrid (near-stateless)** |
| Favourites / outfit history | No | multi-device sync only | **Trivial, sync protocol is the open question** |
| Outfit feedback/learning | No | **already local-only today** | **N/A — nothing to migrate** |
| Weekly planning | No | multi-device sync only | **Trivial, sync protocol is the open question** |
| Saved trips / trip plans | No | none | **Trivial** |
| Trip outfit generation | Yes | OpenAI secret | **Hybrid** |
| Trip day sketches | Yes | OpenAI secret | **Hybrid** |
| Trip itinerary PDF extraction | Yes (summarization only) | OpenAI secret | **Hybrid, mostly trivial** |
| Packing lists | No | **already client-side today** | **N/A** |
| Anchor recommendations | No | **already client-side today** | **N/A** |
| Shopping/compatibility check | Yes | OpenAI secret + style-guide RAG | **Hybrid** |
| Selfie review | Yes | OpenAI secret + style-guide RAG | **Hybrid** |
| Destination autocomplete | No | **already direct-device today** | **N/A** |
| Weather/climate | No | **already direct-device today** | **N/A** |
| Fragrance identification/profiling | Yes | OpenAI secret | **Hybrid** |
| Fragrance recommendation | No | **already zero-AI, zero-DB today, test-enforced** | **Trivial** |
| Fragrance bottle sketch | Yes | OpenAI secret | **Hybrid** |
| Haircut generation (photo edit) | Yes | Gemini secret | **Hybrid** |
| Haircut guide text | Yes | OpenAI secret | **Hybrid (stateless)** |
| Style-guide RAG | Yes (lookup) | OpenAI secret + centralized vector store | **Server-shaped content, trivially queryable with the secret** |
| Seasonal colors / trends / haircut trends | Yes | Gemini secret + **shared across all users + wall-clock scheduling** | **Server-shaped — no on-device analog** |
| AI usage/cost tracking | No | operator billing visibility | **Server-shaped (moot without a shared bill to protect) or drop** |
| Auth session lifecycle | No | **already device↔Supabase today** | **N/A** |
| Auth token verification / row ownership | No | inherent to shared Postgres | **N/A once data is per-device** |
| Subscriptions/entitlements | — | **doesn't exist today** | **N/A** |
| Analytics/crash reporting | No | **already device↔Firebase today** | **N/A** |
| Share Extension | No | **already fully on-device today** | **N/A** |
| Apple Reminders export | No | **already fully on-device today** | **N/A** |
| Diagnostics/health endpoints | No | ops artifact of running a managed server | **Delete, don't port** |

---

## 5. Recommended local storage architecture

### Database: SQLite via Drizzle ORM — recommended, with caveats

**Compatibility check:** `expo-sqlite` and `drizzle-orm`'s SQLite driver
are both actively maintained and compatible with current Expo SDK
versions; neither is in `package.json` today, so this would be new
dependencies (unlike the image-handling libraries, which are already
present — see §9). This is a reasonable, well-precedented choice, not a
speculative one — SQLite-on-device + a lightweight TypeScript ORM is the
standard pattern for exactly this kind of app.

**Why not just AsyncStorage, scaled up?** The audit found real, current
scaling risk in the existing AsyncStorage layer that a local-first
migration would otherwise inherit and make worse: `lib/closet-storage.ts`,
`lib/saved-outfits-storage.ts`, `lib/match-feedback-storage.ts`,
`lib/recommendation-feedback-storage.ts`, and `lib/trip-outfits-storage.ts`
all do **whole-blob read-modify-write on every single mutation**, with no
indexing, no querying, and — for the feedback logs and trip-outfits map —
**no pruning at all, ever.** A few hundred closet items or years of outfit
history would mean re-parsing/re-serializing an ever-growing JSON blob on
every tap, which degrades to visible UI jank well before any storage
ceiling is hit. This is explicitly the problem a real local database
solves. Keep AsyncStorage for what it's already correctly used for —
small, fixed-shape preferences (`app-settings-storage.ts`) — and move
everything else to SQLite.

### Schema portability from the existing Prisma schema

The full audit (31 models) found the schema is **largely SQLite-friendly
already**, with four specific conversion categories, none of which are
blockers:

1. **3 enums** (`OutfitTier`, `AnalysisVerdict`, `UploadedImageCategory`)
   → TEXT columns + TypeScript union types. Low risk, small count.
2. **2 native Postgres array columns** (`OutfitRequest.selectedTiers`,
   `ClosetAnalysisSnapshot.itemSignatures`) — SQLite has no array type;
   both are small/bounded, so JSON-encoded TEXT is the right choice over a
   child table.
3. **~25+ `Json`/`Json?` columns** across nearly every AI-result model
   (heaviest: `Fragrance` with 7) → TEXT columns holding
   `JSON.stringify(...)`, which Drizzle's SQLite `json` mode handles
   automatically on read. Mechanically uniform, just high volume of
   touch-points. No functional loss identified — nothing in the current
   codebase queries *inside* a Json column via Prisma, so there's no
   SQL-side querying capability being given up.
4. **Multi-column unique constraints and composite indexes** (several,
   up to 4 columns) — port directly to SQLite `CREATE UNIQUE INDEX`, no
   risk.

Cascading deletes (`OutfitResult→TierResult`, `HaircutSession→HaircutOption`,
`TripPlan→TripAnchor`) and `SET NULL` relations port directly via SQLite's
foreign-key pragmas (`PRAGMA foreign_keys = ON` — off by default, easy to
forget, worth a startup assertion).

### The one schema pattern that should NOT be ported as-is: inline image blobs

**Seven models store raw image bytes directly as a `Bytes?` Postgres
column, on the same row as the file's URL**: `TierResult`,
`UploadedImage`, `ClosetItem`, `ClosetSketchJob`, `HaircutOption`,
`TrendSketch`, `ColorSwatchSketch`. This pattern exists specifically as a
Render-ephemeral-filesystem workaround (confirmed by the backend-module
audit) — it has no reason to exist on a device with its own persistent
filesystem. Carrying it over to SQLite would be a straightforward mistake:
SQLite performance degrades once blobs routinely exceed ~100KB per row
(page-cache and VACUUM/backup cost), and a rough estimate from the schema
audit puts a single moderately-active user's closet-sketch bytes alone in
the tens of megabytes, with originals/trip-sketches pushing total image
data into the hundreds of MB to low GB range over time. **These seven
columns should become file-path references only**, with the actual bytes
living in the durable file-storage layer described next. This isn't a
compromise forced by the migration — it's a straightforward improvement on
what exists today.

### Durable local image storage: `expo-file-system` + a metadata index

All four relevant Expo libraries are **already dependencies** —
`expo-file-system` (newer `File`/`Directory`/`Paths` API, already proven
elsewhere in this codebase at `useClosetExport.ts`,
`useHaircutGuideExport.ts`, `lib/share-handoff.ts`, just not yet in the
main photo-upload path), `expo-image-picker`, `expo-image-manipulator`,
`expo-media-library`. **Zero new dependencies needed for this layer.**

Recommended shape:
- Store every durable image (original photos, sketches, fragrance bottle
  photos, haircut options) under `Paths.document` (the app's persistent
  Documents directory — survives restarts, not subject to iOS's
  Caches-directory eviction the way today's temp picker/manipulator URIs
  are), in a stable, content-addressed or UUID-based path.
- SQLite holds only lightweight metadata per image: path, mime type,
  dimensions, status, and — critically, fixing §9's bug — a real foreign
  key from the owning record (e.g. `ClosetItem`) to the image row, with
  `ON DELETE` behavior that only removes the file when nothing references
  it anymore (reference counting, or simply making the image row's
  lifecycle *owned by* the closet item instead of independently
  deletable).
- Thumbnails: generate at save time via `expo-image-manipulator` (already
  used for upload compression) and store as a second small file per image,
  not computed on every render.
- Compression/normalization: already happens today
  (`compressForUpload` — resize to ≤1600px, JPEG @ 82%) and should be kept
  as-is; it's a good, already-tuned default.
- Cleanup: with real foreign keys and reference-counted or
  ownership-scoped deletion, "delete a closet item" can correctly cascade
  to "delete its image files" — something that explicitly does **not**
  happen today (confirmed: deleting a `ClosetItem`/`Fragrance` never
  cleans up its storage files, a pre-existing orphan-accumulation issue
  flagged in `self-hosting/docs/SECURITY.md` from the earlier migration
  work).

---

## 6. Recommended AI integration architecture

### Option A — Direct device-to-API (BYOK)

**Practicality for Vesture specifically, today:** genuinely good, because
Vesture is currently a personal, single-user app. Many well-precedented
indie iOS apps use exactly this pattern — the user supplies and pays for
their own OpenAI (and optionally Gemini) API key, stored via
`expo-secure-store` (iOS Keychain-backed). This is not a novel or risky
proposal for this specific use case.

**Where the limits are, stated plainly (per your instruction not to
embed a developer-owned key in the bundle, and to explain Keychain's
actual limits):**
- Keychain protects a key from casual extraction (another app reading it,
  a backup inspected on a different machine without the device's
  passcode) but **does not protect it from the device's own user** — on a
  jailbroken device, or via a debugger/MITM proxy the user runs
  themselves, the key is recoverable. For a BYOK model this is an
  acceptable risk: it's the user's own key, on their own device, and the
  blast radius of them extracting their own credential is zero (they
  already have it).
- It **does** matter the moment Vesture has more than one user: a
  multi-tenant app asking every user to create their own OpenAI account,
  generate a key, and manage their own billing is a real onboarding/support
  burden that most consumer apps correctly avoid. BYOK scales to "the
  founder uses their own app," not to "ship this to the App Store for
  strangers" — worth flagging now since the question of whether Vesture
  stays personal-use is relevant to which option to actually pick.
- Rate limiting, abuse prevention, and spend caps are **entirely the
  user's own OpenAI/Gemini dashboard's problem** under this model — Vesture
  has no visibility or control once the key is in the user's hands. The
  existing `AiUsageEntry` cost-tracking table becomes either moot or would
  need to be reimplemented as local, device-side spend tracking against
  the user's own key (straightforward, since the per-call cost tables in
  `backend/src/ai/costs.ts` are already pure data and portable as-is).

### Option B — Minimal stateless AI gateway

**Practicality:** this is the realistic middle ground, and it's a much
smaller thing than today's backend. Stripped to only "hold the secret,
forward the request, maybe rate-limit," a gateway doesn't need Prisma,
doesn't need Postgres, doesn't need the job/poll machinery, doesn't need
most of today's `backend/src/modules/*` structure at all. It could
plausibly be a single small serverless function (or a tiny service on the
NAS stack already built) sitting in front of OpenAI/Gemini.

**What it would need to still do, based on this audit, that a pure
proxy can't skip:**
- A handful of AI calls genuinely need server-held *data*, not just the
  secret — e.g. style-guide RAG lookups need the vector-store ID (a small
  constant, fine), and the three seasonal-content features need to read
  from (and the scheduler needs to write to) shared storage. A truly
  "stateless" gateway can forward the API call itself, but the seasonal
  pipelines still need *somewhere* to persist shared state between runs —
  which is really §3.16's point: that's a separate, small, persistent
  service, not part of the stateless-gateway's job.
- Usage controls / subscription verification: moot today (§3.22 — nothing
  exists to verify), but this is exactly where a future subscription
  system's server-side check would live if one is ever added, since
  StoreKit receipt validation is the one piece of entitlement logic that
  legitimately benefits from a server (client-side-only receipt checks are
  spoofable).

**Recommended shape if this path is chosen:** the gateway is small enough
that it doesn't need to be "the NAS stack, scaled down" — it could run
inside the *same* NAS Docker Compose setup already built (reusing the
`vesture-api` container's deployment pipeline, GHCR image delivery, and
Cloudflare Tunnel ingress already in place), just with the vast majority
of `backend/src/modules/*` deleted rather than ported. This reframes the
NAS migration work as not-wasted (§13) even under a fairly aggressive
local-first redesign.

### Option C — Hybrid on-device AI

**Realistic candidates for on-device models** (Apple's Foundation Models
framework / Core ML), based on what this audit found each feature
actually needs:

- **Garment classification / fragrance-vs-garment gating**
  (`fragrance-classify` today) — a small, well-bounded classification
  task, plausible for an on-device model.
- **Basic color identification** — bounded, plausible on-device.
- **Stylist-tier inference** (classifying a free-text brief into
  business/smart-casual/casual) — confirmed the most trivially portable AI
  feature in the entire audit (stateless, no DB dependency); a reasonable
  first candidate to try on-device purely because the stakes of a wrong
  classification are low and recoverable.
- **Lightweight dedup/ranking** (e.g. help-me-pick's eligibility
  weighting) — already mostly deterministic TypeScript today; an on-device
  model adds little here over the existing logic.

**Where on-device models are NOT a realistic substitute, and your own
instruction already rules this out explicitly:** outfit sketch generation
(watercolor-style image generation), vision-based garment analysis with
nuanced styling judgment, and the actual outfit-recommendation reasoning.
Apple's on-device models are not close to gpt-image-1-mini/gpt-4o-mini's
quality for these tasks, and your brief explicitly says not to sacrifice
sketch/recommendation quality to eliminate server infrastructure. **Option
C should be read as "a few narrow optimizations layered onto Option A or
B," not as a distinct target architecture** — it doesn't change which of
A/B to pick for the app's core AI features, it only adds device-local
shortcuts for a handful of small, low-stakes classification tasks.

### Decision: Option A (BYOK) for everything, including seasonal content

**Selected.** Every AI call — including the three seasonal-content
pipelines and style-guide RAG — goes direct device→OpenAI/Gemini using the
user's own key, stored in `expo-secure-store` (Keychain-backed). No
gateway, no Vesture-operated server of any kind in the AI path.

**What this means specifically for seasonal content** (the one capability
§3/§10 flagged as having no clean on-device analog under the generic
"Architecture 2"): each device generates its own copy, on its own
schedule, rather than reading a shared cache. Concretely:
- On app foreground, check the local cache (`SeasonalTrendProfile`/
  `HaircutTrendProfile`/`SeasonalColorPalette` tables, now per-device
  rather than per-cohort-shared) for a row matching
  `(season, year, fashionGender, hemisphere, region)`. If missing or past
  a staleness threshold (e.g. >30 days, or the season has changed since
  `generatedAt`), call Gemini directly to regenerate, same prompts as
  today (`seasonal-trends.prompts.ts`, `seasonal-colors.prompts.ts`,
  `haircut-trends.prompts.ts`), then regenerate `TrendSketch`/
  `ColorSwatchSketch` images via OpenAI the same way.
- **No true background cron exists on iOS** — iOS's `BGAppRefreshTask` is
  best-effort and not guaranteed to fire on any fixed interval, so "on an
  on-device schedule" in practice means "checked and refreshed on app
  open," not "always fresh even if the app hasn't been opened in weeks."
  For a single daily-use app this is a reasonable tradeoff, but it should
  be stated as a known limitation, not silently assumed to match today's
  6-hour-interval server-side refresh.
- This also simplifies the data model: the shared/global framing on these
  5 models (§3.14, schema audit) goes away entirely — they become
  ordinary per-device cache tables like everything else, no different in
  kind from the already-single-user-scoped models.
- Cost note: at N=1 user this is identical in total API spend to today's
  shared-cache design (one generation per cohort either way, since there's
  only one device/cohort). This stops being true the moment Vesture has a
  second user on a different device — worth revisiting if that changes,
  per §10's original caveat.

Rate limiting, abuse prevention, and spend caps are the user's own
OpenAI/Gemini account's responsibility under this model — there is no
Vesture-side control or visibility once the key is in the user's hands
(§6's original BYOK limitations section still applies in full).

---

## 7. Backup and recovery strategy

### What's being asked, precisely

Distinguishing backup from sync, as requested:
- **Backup** = a recoverable copy exists if the device is lost, replaced,
  or corrupted. Doesn't require real-time consistency.
- **Sync** = the same data usable, live, across multiple devices
  simultaneously. A materially harder problem (this is what the existing
  CAS/tombstone reconciliation engine was built for).

### Recommended: standard iCloud device backup as the baseline, CloudKit if multi-device sync is kept

- **Standard iCloud device backup** (the OS-level "back up this iPhone to
  iCloud" feature, not something the app builds) already covers "I
  replace/lose my iPhone" and "database corruption" for anything stored in
  the app's Documents directory or a SQLite file there, automatically,
  with zero app code. This is the "Apple-native, don't operate my own
  server" answer to most of §6's concern list, and it's close to free from
  an engineering-effort standpoint — the main requirement is making sure
  SQLite + the image-file directory are both included in what iOS backs up
  (they are, by default, if placed under the app's standard container
  directories — no opt-out flag needs avoiding).
- **Limitation:** this is backup, not sync — it does not make data
  available on a *second* device while the first is also in use, and
  restoring it only happens via "restore this new iPhone from that
  backup," not an in-app flow.
- **CloudKit** is the right tool specifically if "use Vesture on multiple
  Apple devices" (explicitly listed in your Part 6) stays a real
  requirement. Apple provides a private CloudKit database per user,
  synced automatically across their own devices, without Vesture
  operating any database or storage server at all. This is the Apple-native
  equivalent of what the existing custom CAS/tombstone sync engine does
  today against Postgres — and notably, **a large amount of the thinking
  already embedded in `lib/reconciliation-decision-engine.ts`'s decision
  table (version lineage, conflict detection, tombstones) is the same
  category of problem CloudKit solves**, so that design work isn't wasted
  even if the mechanism changes; it's evidence the team already understands
  the conflict-resolution problem correctly, which is the hard part.
- **Manual export/import** (a local zip, similar in spirit to the
  already-existing `closet-export` feature) is worth keeping regardless of
  the above, as a user-initiated "just in case" escape hatch independent
  of iCloud — cheap to build given `closet-export.service.ts`'s existing
  zip logic is already portable client-side TypeScript.

### What NOT to build

An app-operated backup/sync server (S3 bucket of exports, a sync server on
the NAS, etc.) would reintroduce exactly the infrastructure this whole
exercise is trying to eliminate, for a problem Apple already solves
natively and for free. Don't build this unless CloudKit is found to be
insufficient for a concrete, specific reason during implementation — not
preemptively.

---

## 8. Security and privacy assessment

**Improves under local-first, on the core promise:** wardrobe photos,
measurements, and style preferences leaving the device only for the
specific AI calls that need them (not sitting in a shared Postgres
indefinitely) is a genuine, meaningful privacy improvement, and it's the
most defensible part of the whole proposal.

**Existing gaps that are independent of this migration, worth fixing
regardless of which architecture is chosen:**
- `POST /uploads` and `DELETE /uploads/:id` have **no authentication at
  all today** — confirmed by the backend-module audit (the only two route
  files repo-wide missing `requireAuth`). Fix this now; it's unrelated to
  local-first.
- `/media/*` image-serving routes are publicly unauthenticated (confirmed
  in the earlier NAS migration work's security review) — on Render+S3
  today exactly as much as on the NAS. A local-first migration *removes*
  this entire class of exposure for a user's own private images, since
  there's no public HTTP endpoint serving them at all once they're
  file-system-local — this is a point in favor of the migration, not a
  new risk to manage.
- The BYOK model (§6, Option A) introduces a new kind of risk surface —
  the user's own API key living on their device — but as discussed, this
  is a well-understood, acceptable risk specifically for a single-user
  app, not a new category of problem.

**New consideration under local-first:** device loss without a passcode/
Face ID enabled is a bigger deal than it is today, since the wardrobe data
and (if BYOK) the API key both live on the device rather than behind a
remote login. Standard iOS data-protection (file encryption tied to the
passcode) already covers this if the device has a passcode set — worth
confirming the app doesn't opt out of default file protection for its
Documents directory.

---

## 9. Existing data migration strategy

### The photo-loss bug: root cause (confirmed, not hypothesized)

This needs to be understood before any local-image-storage design is
finalized, since it's the exact failure mode a new design must not repeat.

**Sketches are durable because they're self-contained:** every
sketch-bearing model pairs `*ImageUrl`/`*ImageData Bytes?` **on the same
row** (`ClosetItem.sketchImageUrl` + `ClosetItem.sketchImageData`,
likewise for `TierResult`, `ClosetSketchJob`, trend/color-swatch
sketches). If the on-disk file is ever missing, `backend/src/app.ts`
serves the DB blob instead — the record owns its own fallback.

**Originals are fragile because they don't own their fallback:**
`ClosetItem` has **no** `uploadedImageData` blob column at all. The only
blob backup of an original photo lives on a *separate* `UploadedImage`
row, and — this is the actual bug — **`ClosetItem` has no foreign key to
`UploadedImage`.** The link is a coincidental string match between
`ClosetItem.uploadedImageUrl` and `UploadedImage.publicUrl`, enforced
nowhere. Worse: `uploadsService.deleteUpload()` is called on every
"replace this photo" and explicit "remove photo" action in the picker
flow, and it deletes **both** the physical file **and** the `UploadedImage`
row (and therefore its blob) — with **no check for whether any
`ClosetItem` still references that URL.** A photo can be, and evidently
has been, deleted out from under a closet item that still points at it.

**This is not a migration risk to route around — it's a design defect to
not repeat.** The local storage architecture in §5 fixes it structurally
(real foreign key or ownership-scoped lifecycle, not a loosely-coupled
delete), but it's also worth considering fixing on the current
server-backed architecture independent of this whole migration, since the
fix is small and the bug is user-visible today.

### Migration strategy for existing server-side data → local

1. **Inventory**: enumerate every row across the 24 single-user-scoped
   models (§listed in the schema audit) for the account(s) in question,
   plus every image file referenced by URL across the 7 blob-bearing
   models and `ClosetItem.uploadedImageUrl`.
2. **Mapping**: Prisma model → local SQLite table is close to 1:1 per §5 —
   the main transform work is Json-column serialization and dropping the
   7 inline-blob columns in favor of file-path references.
3. **Image download**: reuse the exact pattern already built and proven
   this session for the NAS migration (`backend/scripts/
   migrate-images-to-local-disk.ts`'s blob-first-then-HTTP-fallback
   approach) — except the *target* is the device's local filesystem
   instead of another server's disk, fetched over the existing
   authenticated API rather than a direct DB connection (the device
   doesn't have a Postgres connection string the way a migration script
   on a trusted machine does).
4. **Preserving relationships/identifiers**: every model's primary key
   (`cuid()`-generated strings, or client-generated `request-<timestamp>`
   IDs per the earlier audit of `OutfitRequest`) carries over unchanged —
   nothing about moving storage location requires regenerating IDs.
5. **Preserving saved outfits/trip plans and style learning**: direct
   row-for-row copy once the Json/array conversions are applied; "style
   learning" (`match-feedback-storage.ts`/`recommendation-feedback-storage.ts`)
   is **already local-only** and needs no migration at all — it's already
   where it needs to be.
6. **Progress indicators / interrupted-migration recovery**: this is a
   one-time, per-device, foreground operation (unlike the NAS migration,
   which had to move data between two servers neither device nor user
   directly controlled) — a straightforward resumable download queue
   (skip files already present locally, same idempotent-skip pattern used
   in this session's `backfill-*` scripts) with a progress bar is
   sufficient; no need for anything more sophisticated.
7. **Validation/reconciliation, duplicate prevention**: row counts
   (server vs. local) plus a spot-check that every referenced image
   resolved to a local file — same verification shape as
   `self-hosting/migration/02-verify-migration.mjs`, reused rather than
   reinvented.
8. **Backup before migration, rollback if it fails**: the server-side
   data is the backup for as long as the backend stays up — don't
   decommission anything server-side until the on-device copy is verified
   complete (this directly mirrors the "keep Render/Supabase up as
   rollback target" principle already applied in the NAS migration).

**Do not decommission the backend — any version of it — until this
migration has run and been verified on-device, for the same reason this
was non-negotiable in the NAS migration: the fallback only works if the
old environment is still there to fall back to.**

---

## 10. Comparison of the three proposed architectures

### Architecture 1 — Local-first hybrid

**Components:** SQLite + Drizzle (device), `expo-file-system` image store
(device), all deterministic business logic (device), Option B minimal
gateway (small service, could live on the already-built NAS stack) for AI
calls + the 3 seasonal-content pipelines' scheduler.

**Features that remain fully supported:** everything, including the
seasonal-content features and style-guide RAG, since the gateway still
exists to hold the shared state and the secret.

**Features compromised:** none, functionally. Multi-device sync, if kept,
moves from custom CAS/Postgres to CloudKit (a change in mechanism, not a
loss of capability).

**Implementation effort:** large (multi-month) — see §14.

**Infrastructure:** one small service (reused NAS container), not the
current full Express/Prisma/Postgres stack.

**Security:** best of both — private data stays on-device, AI secret
custody stays centralized and auditable.

**Recurring costs:** NAS electricity (already sunk from the just-completed
migration) + AI API usage (unchanged, excluded from the cost-elimination
goal per your original framing).

**Advantages:** no functional loss, realistic to build incrementally
(§13), keeps the AI secret off every device, preserves the seasonal
features and RAG without redesigning them.

**Disadvantages:** still "a server," just a much smaller one — doesn't
fully satisfy "eliminate the need to run a dedicated backend server" if
that's read maximally literally; does require maintaining *something*,
even if small.

**Migration risk:** moderate — the gateway's surface area is small enough
to get right; the larger risk is entirely in the device-side work (§14).

### Architecture 2 — Fully serverless Vesture — **SELECTED, 2026-12-05**

**Components:** SQLite + Drizzle + `expo-file-system` (device), all
business logic (device), Option A direct BYOK calls to OpenAI/Gemini for
every AI feature including seasonal content, iCloud/CloudKit for
backup/sync.

**Features that remain fully supported:** everything, including the three
seasonal-content pipelines and style-guide RAG — per the decision recorded
in §6, seasonal content moves to per-device generation on an on-device
schedule rather than being dropped, and RAG stays queryable directly with
the OpenAI secret. No feature is cut as a result of choosing this
architecture.

**The one accepted tradeoff** (not a blocker, a conscious decision — see
§6 for the full writeup): seasonal content is no longer a single
cohort-wide shared cache refreshed every 6 hours server-side. It's a
per-device cache refreshed on app-open when stale, with no guaranteed
freshness while the app isn't opened (iOS has no reliable background-cron
primitive). At today's single-user scale this costs nothing extra and
loses nothing meaningful; it should be revisited only if Vesture ever
gains a second user on a separate device, at which point the "N× API
calls for identical content" cost starts to matter.

**Implementation effort:** large — the device-side work (§14) is the
dominant cost either way; this architecture has no gateway to build at
all, which is a real, if modest, effort reduction versus Architecture 1.

**Infrastructure:** zero recurring server infrastructure of any kind. The
NAS stack built for the earlier self-hosting migration is no longer
required for Vesture at all once this is complete (see §13's Phase 10 and
§14's note on sequencing against that prior work).

**Security:** BYOK risk profile discussed in §6/§8 — acceptable for
single-user, worth revisiting if that changes.

**Recurring costs:** $0 infrastructure, AI usage unchanged (and, per the
decision above, unchanged in *amount* too, not just in principle, while
single-user).

**Advantages:** fully achieves "no dedicated backend server" as literally
stated, with zero functional loss at current scale; simplest architecture
to reason about and operate; nothing left to patch, monitor, or pay
hosting for.

**Disadvantages:** the seasonal-content on-device-schedule limitation
(best-effort freshness, not guaranteed) should be visible in the UI if a
cached profile is noticeably stale, rather than silently served; BYOK's
device-key tradeoff (§6/§8) is accepted, not eliminated.

**Migration risk:** concentrated entirely in the device-side build (§14)
— there is no separate "gateway got it wrong" risk class to track, which
simplifies risk management relative to Architecture 1.

### Architecture 3 — Maximum on-device processing

**Components:** everything in Architecture 1 or 2, plus on-device models
(Apple Foundation Models/Core ML) for the narrow candidate tasks identified
in §6 (garment classification, color ID, stylist-tier inference, basic
dedup/ranking).

**Features that remain fully supported:** same as whichever base
(Architecture 1 or 2) it's layered onto.

**Features that would be compromised:** none additional, *provided* the
explicit instruction not to sacrifice sketch/recommendation quality is
respected — which this assessment takes as a hard constraint, consistent
with what you asked for. If that constraint were relaxed, more could move
on-device, but at a quality cost this document is not recommending.

**Implementation effort:** Architecture 1 or 2's effort, plus incremental
work per on-device model integrated — genuinely optional, addable
feature-by-feature after the base migration, not a prerequisite for it.

**Infrastructure/costs:** marginally better than the base architecture
(fewer API calls for the handful of tasks moved on-device), not
significantly different.

**Advantages:** modest latency/offline/cost wins on a few small, low-stakes
tasks.

**Disadvantages:** real implementation complexity (Core ML model
packaging, device-compatibility/memory testing across iPhone generations)
for a limited payoff given how few tasks in this app's actual feature set
are good candidates — the audit found the vast majority of AI work here is
either too nuanced (outfit styling judgment) or too image-generation-heavy
(sketches) for on-device models to responsibly replace.

**Migration risk:** low-to-moderate, since it's additive/optional rather
than load-bearing.

### Decision

**Architecture 2, selected 2026-12-05.** This document's original
recommendation (Architecture 1, as the more conservative default) is left
above as the reasoning trail — Architecture 2 was explicitly judged
viable specifically because Vesture is single-user today, with the
seasonal-content tradeoff resolved consciously (per-device generation,
§6) rather than discovered later or defaulted into. §11, §13, and §15
below are updated to reflect this as the actual target, not a hypothetical
option. Architecture 3 remains available as an optional, additive
refinement on top of this — not a competing choice — if specific on-device
model opportunities (§6) are worth pursuing later.

---

## 11. Recommended target architecture diagram

(Architecture 2, as selected — no gateway, no Vesture-operated server of
any kind. This supersedes the original Architecture-1-shaped diagram.)

```
┌───────────────────────────────────────────────────────────────────┐
│  iPhone (on-device, sole source of truth for all data)              │
│                                                                      │
│   Screens / hooks                                                   │
│        │                                                             │
│   Domain services (pure TS, ported from backend/src/*/*.service.ts  │
│   logic: taxonomy, matching, scoring, prompt construction,          │
│   response validation/guardrails — including the seasonal-content   │
│   prompts, now triggered on-device per §6's staleness check)        │
│        │                                                             │
│   Repository layer (Drizzle)              expo-file-system           │
│        │                                    (images, sketches,       │
│   SQLite (all 31 models, including          thumbnails — real        │
│   the 7 formerly-"shared" seasonal/         FK/ownership, fixes      │
│   catalog models, now ordinary              the photo-loss bug)      │
│   per-device cache tables per §6)                │                   │
│        │                                         │                   │
│   expo-secure-store (Keychain) — the             │                   │
│   user's own OPENAI_API_KEY / GEMINI_API_KEY     │                   │
│        │                                         │                   │
│        └──────────────┬──────────────────────────┘                  │
│                        │ iOS standard device backup (automatic)      │
│                        │ + CloudKit (only if multi-device sync kept) │
└────────────────────────┼─────────────────────────────────────────┘
                         │
                         │ HTTPS, direct, BYOK — every AI feature
                         │ including seasonal colors/trends/haircut
                         │ trends and style-guide RAG search
                         ▼
                 OpenAI / Gemini APIs
                 (no Vesture-operated service in this path at all)
```

Auth stays exactly as it already is today — device↔Supabase Auth
directly, no change required. (If a subscription system is ever added,
per §15 it would be the one thing reintroducing a small server-side
component — StoreKit receipt validation — not a reason to revisit this
diagram preemptively.)

---

## 12. Estimated cost and complexity reductions

| Line item | Today (post-NAS-migration) | Architecture 1 | Architecture 2 |
|---|---|---|---|
| Backend hosting | $0 (NAS, already self-hosted) | $0 (same NAS, far smaller footprint) | $0 |
| Database hosting | $0 (NAS Postgres) | $0 (on-device SQLite, no DB server at all) | $0 |
| Image storage | $0 (NAS local disk) | $0 (on-device files) | $0 |
| AI API costs | usage-based | unchanged (explicitly excluded from your cost goal) | unchanged |
| Bandwidth | NAS→device per request | lower (no round-trip for CRUD, only AI calls leave the device) | lowest (only AI calls leave the device) |
| App launch / closet-load performance | network round-trip to NAS on every load (confirmed: Closet today is backend-first, hits the API on every open) | local SQLite query, no network dependency | same |
| Image loading | HTTP fetch to NAS `/media/*` | local file read | same |
| Search/filter | in-memory JS over the full fetched array (today) | indexed SQLite query (could be meaningfully faster for a large closet) | same |
| Offline reliability | none for any CRUD read/write (today requires network) | full, for all non-AI features | same |
| Maintenance complexity | one Docker Compose stack to patch/monitor (already small post-migration) | smaller still — a near-stateless gateway | zero server to maintain |
| Security/privacy | wardrobe data in a self-hosted but still networked DB | wardrobe data never leaves the device except for AI calls | same, plus BYOK's device-key tradeoff |

**Since Render/Supabase Cloud costs were already eliminated by the
self-hosting migration completed earlier this session, the marginal
dollar-cost reduction from local-first specifically is small — the NAS's
electricity is the only infrastructure cost left to eliminate, and it's
not large.** The real, honest value of this migration is **performance
(no network round-trip for the majority of app usage), offline
reliability, privacy, and reduced maintenance surface** — not additional
cost savings beyond what's already been achieved. Framing this accurately
matters for deciding whether the multi-month effort (§14) is worth it:
it's not "save more money," it's "make the app faster, more reliable, and
more private," which may or may not be worth months of engineering time
depending on what else is competing for that time.

**Is this simplifying the app or shifting complexity onto the device?**
Honestly, both — the inventory shows a real, large amount of currently
server-side complexity (job/poll machinery, DB-blob duplication, the
backend-primary sync-trust model) exists *because* of server constraints
(Render's ephemeral disk, shared-process concurrency, multi-tenant
Postgres) that don't apply on a single-user device — so a chunk of this is
genuine simplification, not relocation. But a chunk is genuinely new
complexity that didn't exist before: real local file-lifecycle management,
a new sync-trust-inversion, SQLite schema/migration tooling that doesn't
exist on-device today. Net, this is simplification of the *runtime*
architecture at the cost of a large one-time *build* complexity bill.

---

## 13. Phased implementation roadmap

Adapted from your proposed Part 11 sequence to what this audit actually
found, with files/services named directly.

### Phase 1 — Extract backend business logic into reusable domain services
- **Files affected:** `backend/src/ai/prompts/*` (nearly all directly
  portable as-is), `backend/src/modules/closet/{closet-taxonomy,
  closet-outfit-builder,closet-matcher}.ts`, `backend/src/modules/
  wardrobe-score/{essentials-coverage,versatility-functionality}.service.ts`,
  `backend/src/modules/fragrances/fragrance-recommendation.service.ts`,
  `lib/trip-packing.ts`/`lib/trip-anchor-recommender.ts` (already
  client-side — just need to confirm no hidden coupling).
- **Dependencies:** none — this is pure code relocation/packaging into a
  shape both the current backend and a future on-device module can import
  from, with zero behavior change.
- **Expected benefit:** de-risks every later phase by proving the logic
  really is dependency-free before committing to the storage migration.
- **Effort:** small-medium. **Regression risk:** low (no behavior change).
- **Testing:** existing test suites should pass unchanged if this phase
  is done correctly; that's the acceptance criterion.
- **Rollback:** trivial — this phase doesn't change any runtime path.

### Phase 2 — Introduce local SQLite database + repository abstraction
- **Files affected:** new `lib/db/` (Drizzle schema + client), schema
  conversions per §5 for all 24 single-user models.
- **Dependencies:** Phase 1 (clean domain logic to build repositories
  around).
- **Effort:** large — this is the single biggest phase.
- **Regression risk:** high if rushed; low if the schema audit in §5 is
  followed carefully (it already flags every non-trivial conversion).
- **Testing:** new, dedicated test coverage per table (CRUD, constraints,
  cascades) — none of this exists today since it's new infrastructure.
- **Rollback:** keep the Prisma/Postgres path fully functional in
  parallel until Phase 4's migration is verified; don't remove it early.

### Phase 3 — Durable local image/document storage
- **Files affected:** new image-storage module built on
  `expo-file-system` per §5, replacing the upload flow in
  `hooks/use-image-picker.ts`/`use-uploaded-image.ts`.
- **Dependencies:** Phase 2 (needs the local metadata table to exist).
- **Expected benefit:** structurally fixes the photo-loss bug (§9) as a
  side effect, not just a port.
- **Effort:** medium. **Regression risk:** medium — image handling is
  user-visible and easy to subtly break (verify against real device
  storage, not just simulator).
- **Testing:** explicit test for the exact failure mode in §9 (delete/
  replace flow must never orphan a referenced image).
- **Rollback:** straightforward, since Phase 3 only adds a new path; keep
  the old upload flow available until cutover.

### Phase 4 — Migrate existing wardrobe and user data
- **Files affected:** new one-time migration tool per §9's strategy,
  closely modeled on this session's `backend/scripts/
  migrate-images-to-local-disk.ts`/`backfill-*.ts` pattern.
- **Dependencies:** Phases 2 and 3 both complete and tested.
- **Expected benefit:** the actual cutover point — nothing is lost.
- **Effort:** medium, mostly adaptation of already-proven patterns from
  the NAS migration rather than new design.
- **Regression risk:** this is the highest-stakes phase for data loss;
  treat with the same rigor as the NAS production data migration (backup
  first, verify counts, don't decommission the source until verified).
- **Testing:** row-count parity + image-resolution spot checks, same
  shape as `02-verify-migration.mjs`.
- **Rollback:** the backend/Postgres copy remains the source of truth and
  rollback target until this phase is independently verified complete.

### Phase 5 — Move deterministic business logic onto the device
- **Files affected:** wire Phase 1's extracted logic to Phase 2's local
  repositories, replacing the equivalent backend API calls in every
  `services/*/api-*-service.ts` file for the **Trivial**-tier features
  from §4.
- **Dependencies:** Phases 1, 2, 4.
- **Effort:** medium-large (touches many screens' data-fetching, but each
  change is mechanically similar).
- **Regression risk:** medium, spread across many features rather than
  concentrated — good candidate for incremental, feature-by-feature
  rollout rather than a single cutover.
- **Testing:** existing feature-level tests, re-pointed at local
  repositories instead of mocked API calls.
- **Rollback:** per-feature, since this phase is naturally incremental.

### Phase 6 — Move AI prompt construction and response processing onto the device
- **Files affected:** the **Hybrid**-tier features from §4, plus the
  three formerly-server-only seasonal-content pipelines — prompt
  construction moves to the device per §3.19; only the actual provider
  call (direct BYOK, per §6's decision — no gateway) stays remote. For
  seasonal content specifically, this phase also implements the
  app-foreground staleness check described in §6 (read local cache →
  if missing/stale, call Gemini/OpenAI directly → write back to the local
  cache tables).
- **Dependencies:** Phase 5 (needs local data to build prompts from).
- **Effort:** large — this is the second-biggest phase after Phase 2,
  since it touches every AI feature.
- **Regression risk:** high for output quality if not done carefully —
  this is exactly where your instruction not to sacrifice recommendation/
  sketch quality needs active verification, feature by feature, against
  the current server-side output.
- **Testing:** side-by-side comparison against the current backend's
  output for a representative sample of real requests, not just
  "doesn't crash."
- **Rollback:** keep the backend AI endpoints live and switchable via a
  feature flag per AI feature, not an all-or-nothing cutover.

### Phase 7 — BYOK key management UX, eliminate the last backend touchpoints
- **Decision already made** (2026-12-05): Option A, BYOK, no gateway —
  this phase implements it rather than choosing it.
- **Files affected:** new settings UI for entering/storing the user's own
  `OPENAI_API_KEY` (and `GEMINI_API_KEY` if haircut/seasonal features are
  kept) via `expo-secure-store`; every AI service call site updated to
  read the key from secure storage and call the provider directly instead
  of `lib/api/api-client.ts`'s backend route.
- **Dependencies:** Phase 6.
- **Effort:** small-medium — mostly UX (key entry, validation, a clear
  error state if the key is missing/invalid/rate-limited) rather than
  novel architecture, since Phase 6 already proved the device-side prompt
  construction works.
- **Regression risk:** low-medium — the main risk is a confusing failure
  mode if the key is bad; make this an explicit, well-labeled error state
  rather than a generic "something went wrong."

### Phase 8 — Implement backup and recovery
- **Files affected:** confirm SQLite/image directories are included in
  standard iOS backup (likely no code change needed, just verification);
  build CloudKit integration only if multi-device sync is kept (§7);
  port `closet-export`'s zip logic as the manual-export escape hatch.
- **Dependencies:** Phase 4 complete (there's data worth backing up).
- **Effort:** small (standard backup) to large (CloudKit sync, if kept).

### Phase 9 — Validate offline functionality
- **Acceptance criteria, directly from your Part 5 list:** closet browse/
  search/filter, view photos/sketches, saved outfits, trip plans, packing
  lists, week planner, settings, and manual closet add/edit all work with
  airplane mode on. AI-dependent actions queue or fail gracefully with a
  visible retry affordance — **the app must never block on its splash
  screen because a network service is unreachable**, which should be an
  explicit, tested acceptance criterion, not an assumption.
- **Dependencies:** Phases 2-6 all complete.

### Phase 10 — Decommission unnecessary server infrastructure
- **Only after** Phases 1-9 are each independently verified, per your own
  explicit instruction. Under Architecture 2, the entire NAS
  Postgres/Express stack built during the earlier self-hosting migration
  goes away — `backend/src/modules/*` in its entirety, the Docker Compose
  stack, GoTrue/Postgres containers, the Cloudflare Tunnel ingress for
  the API/auth hostnames. The NAS itself is freed up for whatever else it
  was already running (Plex, Sonarr, etc.) — Vesture no longer needs any
  of it. Supabase Auth is the one piece of "infrastructure" that remains
  (device↔Supabase directly, unchanged, per §7/§11) — it's not
  Vesture-operated, so it isn't part of this decommissioning.
- **Sequencing note:** this phase retires the self-hosting work completed
  immediately prior to this assessment. That's expected, not a sign
  anything went wrong — see §14's point on the two migrations pulling
  toward different end states.

---

## 14. Major risks and tradeoffs

1. **Effort is large and real, comparable to the NAS migration just
   completed — this is not a quick follow-on project.** The biggest single
   risk is treating this as smaller than it is and rushing Phase 2 or
   Phase 6.
2. **Output-quality regression risk in Phase 6** is the single most
   important thing to actively guard against, since it directly
   contradicts an explicit instruction if it happens silently. Side-by-side
   verification against current backend output, not just "it runs," is
   the right bar.
3. **The photo-durability redesign (Phase 3) must be done with real
   discipline** — it's fixing a confirmed bug, but a rushed version could
   just relocate the same class of bug (orphaned files, broken references)
   rather than eliminate it. The specific failure mode (§9) should become
   an explicit test case.
4. **The sync-model inversion** (today: server-authoritative with a local
   cache; local-first: device-authoritative with a sync peer) is a genuine
   design change to the CAS reconciliation engine, not just a relocation.
   Underestimating this is a realistic way to reintroduce data-loss bugs
   similar in spirit to the ones found and fixed during the NAS migration
   earlier this session.
5. **Decision debt — resolved, 2026-12-05**: Architecture 2 selected,
   seasonal content resolved to per-device generation, AI resolved to
   BYOK (Option A), all recorded in §6/§10/§11/§15. The one open
   condition to actively watch for, not re-litigate preemptively: if
   Vesture ever gains a second user on a separate device, revisit the
   seasonal-content cost assumption (§6) and the BYOK onboarding burden
   (§6/§8) — both were judged acceptable specifically at N=1.
6. **This migration, done aggressively, makes a meaningful fraction of
   the just-completed NAS self-hosting work unnecessary for anything
   except AI-gateway/seasonal-content duty.** That's not a reason not to
   do it — but it's worth being clear-eyed that the NAS migration and this
   migration are, to a real degree, pulling toward different end states
   (one keeps a full backend; the other mostly eliminates the need for
   one), and sequencing/expectations should account for that rather than
   treating them as unrelated projects.

---

## 15. Features that genuinely still need a backend

**Updated for the Architecture 2 decision: nothing in Vesture's current
feature set requires a Vesture-operated backend.** The two items that
looked server-shaped in the original three-way comparison are both
resolved by decisions already made:

- Seasonal colors/trends/haircut trends → resolved by per-device
  generation on an on-device schedule (§6). No longer server-shaped; it's
  an ordinary per-device cache like every other local table.
- Style-guide RAG → was never actually "needs a server," only "needs the
  OpenAI secret" — resolved by BYOK the same as every other AI call.

What remains, purely as **future contingencies, not current
requirements** — neither exists today and neither should be built
preemptively:

1. **StoreKit receipt validation**, only if a subscription system is ever
   added (confirmed none exists today, §3.22) — the one piece of
   entitlement logic that's legitimately unsafe to trust entirely
   client-side, should Vesture ever need one.
2. **Multi-device sync**, only if CloudKit (§7) turns out to be
   insufficient for some concrete reason discovered during
   implementation — the default plan is that CloudKit fully replaces the
   need for this, not that it's assumed to fail.

Everything else audited in this document is either already
backend-independent today, or becomes so under the decisions recorded in
§6, §10, §11, and §13.

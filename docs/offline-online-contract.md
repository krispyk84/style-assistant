# Offline / Online Contract

**Status:** Adopted Dec 7, 2026 (Project Swiss, Phase 02 — Build Provenance).
**Scope:** The local-first Vesture app. The legacy Render backend is being
decommissioned; this contract describes the app as it runs on-device today.

## Principle

**A failed AI request is never the whole app being unavailable.** The app's
data lives on-device (SQLite via `lib/db`, plus AsyncStorage for small
settings). Browsing, editing, and planning keep working with no connection
at all. Only the operations that genuinely need a remote service degrade,
and each degrades in its own place — the screen it belongs to shows the
failure and offers retry, while everything else on that screen still works.

## Contract

| Feature | Needs | Offline behaviour |
|---|---|---|
| Browse wardrobe | Nothing (local SQLite) | Works. Items, photos, and sketches read from `lib/db` (`services/closet/local-first-closet-service.ts` reads via `lib/db/repositories/closet-items.repository`). |
| Browse saved looks / history | Nothing (local SQLite) | Works. Favourites and history read from local storage (`lib/closet-outfit-storage.ts`, `lib/saved-outfits-storage.ts`). |
| View existing illustrations | Nothing (local files) | Works. Sketches are local files resolved via `lib/images/local-image-store.ts`; opening a saved look never triggers a generation request. |
| Edit wardrobe metadata | Nothing (local SQLite) | Works. Edits write to the local row (`updateClosetItemRow` in the local-first closet service). |
| Manage week plans | Nothing (local SQLite) | Works. Reads/writes go through `lib/week-plan-storage.ts` (SQLite). The 7-day weather strip is the only network part — see below. |
| Manage saved trips | Nothing (local SQLite) | Works. `services/saved-trips` resolves to its local-first implementation. |
| Generate new styling recommendations | OpenAI connectivity (BYOK key) | Fails in place. The request goes from the device straight to `https://api.openai.com` (`lib/ai/openai-client.ts`, key from the Keychain via `lib/ai/api-key-store.ts`). No recommendations are produced, no partial look is saved as if it succeeded, and the rest of the app is unaffected. |
| Generate new illustrations | OpenAI connectivity (BYOK key) | Fails per tier, not per screen. A failed sketch sets `sketchErrorMessage` on that tier (`lib/outfits-ai/outfits-generation-service.ts`); the text recommendation stays visible and the sketch can be retried. |
| Weather (current + forecast) | Open-Meteo connectivity | Degrades to no weather. Home and Week both treat weather as a bonus signal: Week swallows a forecast failure (`.catch(() => [])` in `app/(app)/useWeekPlan.ts`) and renders the plan without it; Home resolves the outfit once weather "finishes its first load (or fails)" (`app/(app)/useHomeData.ts`). No weather data is fabricated. |
| External product retrieval (import a product from a link) | Internet (product page + OpenAI vision) | Fails in place. `lib/product-import-ai/product-import-service.ts` fetches the user-supplied product URL and then calls OpenAI; without connectivity the import reports its failure and nothing is added to the closet. |
| Outfit Chat, PDF itinerary import, closet ZIP export | Render backend (currently SUSPENDED) | Hard-fail. These are the three Render-only features (see the legacy dependency audit, tracker §10.3); they cannot work while the backend is suspended, online or not. They fail with their own error, not a generic offline message. |
| Sign-in / new-device setup | Supabase Auth connectivity | Required once. After sign-in the session persists in AsyncStorage (`lib/supabase.ts`) and an already-signed-in user keeps using the app offline. Signing in, or setting up a new device, needs connectivity. |

## What "graceful" means here, per feature

- **Browsing/editing/planning:** no change at all offline. No banner, no
  disabled state — there is nothing to warn about, because nothing is
  missing.
- **New generation (recommendations or illustrations):** the request fails
  where it was started, with the underlying reason surfaced (not a generic
  "something went wrong"), and retry is offered where retry is meaningful.
  A failed sketch never takes down the look it belongs to.
- **Weather:** absent, not stale-presented-as-current. Home's outfit
  ranking and Week's forecast strip simply proceed without it.
- **Backend-only features (Outfit Chat, PDF import, closet export):** their
  failure is reported as a backend failure, not as "you are offline" —
  they fail identically with a perfect connection while Render is
  suspended, and conflating the two would send the user to fix the wrong
  thing.

## Verified against the code (Dec 7, 2026 — static read)

- Closet reads: `services/closet/local-first-closet-service.ts` imports
  `lib/db/repositories/closet-items.repository` and `lib/db/client`; no
  `fetch`/`ApiClient` on its read path. Its header comment states all data
  lives in `lib/db` and AI calls go directly to OpenAI.
- Saved looks / history / week plan: `app/(app)/useFavouritesData.ts`,
  `useHistoryData.ts`, `useWeekPlan.ts` read from `lib/*-storage.ts`
  modules backed by `lib/db` (SQLite), not AsyncStorage and not the
  network. `lib/saved-outfits-storage.ts` and `lib/week-plan-storage.ts`
  state this explicitly in their headers.
- Saved trips: `services/saved-trips/index.ts` resolves to
  `local-first-saved-trips-service` by the same require-or-fallback
  pattern as the other local-first services.
- Generation: `lib/ai/openai-client.ts` posts directly to
  `https://api.openai.com` (`OPENAI_BASE_URL`, `dispatch`/`dispatchMultipart`);
  a missing key throws `AiRequestError('OPENAI_API_KEY_MISSING',
  'Add your OpenAI API key in Settings to use AI features.')`.
- Weather: `services/weather/weather-api-client.ts` fetches
  `https://api.open-meteo.com/v1/forecast` (no key). Week tolerates its
  failure; Home proceeds without it.
- Product import: `lib/product-import-ai/product-import-service.ts`
  fetches the supplied product URL before any AI call.
- Session persistence: `lib/supabase.ts` — "Session is persisted via
  AsyncStorage so it survives app restarts."

## Not verified in this pass

- **The exact user-visible copy and retry control on a failed text
  generation** (Style a piece / Ask a stylist submit path) — the sketch
  failure path was traced (`sketchErrorMessage` per tier), but the text
  recommendation failure was not traced end-to-end to its screen. The
  contract states the intended behaviour; the screen copy needs a
  runtime/offline check before it is asserted as fact.
- **Whether Home shows cached weather when offline** — the weather store
  (`lib/weather-storage.ts`, `loadWeatherContext`) exists and Home proceeds
  without fresh weather, but the cache-read path was not traced.
- **Saved-trips read path internals** — only the service resolution (to
  the local-first implementation) was checked, not the repository calls
  inside it.
- **Outfit Chat / PDF import / closet export failure modes** — taken from
  the tracker §10.3 legacy dependency audit, not re-verified here.
- **No on-device offline run was performed** (no physical iPhone access
  in this environment). This contract is a code-reading verification, not
  a runtime one.

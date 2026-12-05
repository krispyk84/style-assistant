# Vesture Self-Hosting — Technical Handoff (Claude Code → Muse/Atlas)

Prepared by: Claude Code (application engineering).
For: Muse / Atlas (infrastructure, deployment, ongoing operations).
Status: application-side preparation complete on branch `migration/self-hosted-nas`. **Not merged to `main`/`dev`. Render and Supabase Cloud remain untouched and operational.**

This document corrects and extends Muse's original infrastructure
assessment (`assessment-data.md` / `infrastructure-readiness-report.md`)
based on a full repository audit. Two findings change the container list
Muse proposed — read §1 and §2 first.

## 1. Correction: the app needs a GoTrue path-rewrite proxy, not bare GoTrue

Muse's plan publishes `vesture-auth` (GoTrue) directly on host port 9999.
That doesn't work as-is: both the mobile app (`lib/supabase.ts`) and this
backend (`backend/src/middleware/auth.ts`) use `@supabase/supabase-js`'s
`createClient()`, which **always** calls `${SUPABASE_URL}/auth/v1/...`
internally — this is hardcoded in supabase-js, not something either call
site can configure around. In the full Supabase stack, Kong rewrites
`/auth/v1/*` down to GoTrue's real routes (`/user`, `/token`, `/signup`,
...); bare GoTrue without Kong does not serve that prefix at all.

**Fix implemented in `../docker/`**: a `vesture-auth-proxy` service
(`nginx:1.27-alpine`, config at `../docker/gotrue-proxy.conf`) sits in front
of `vesture-auth`, stripping `/auth/v1` before forwarding. It is what gets
published on host port 9999 (prod) / 9998 (dev) — `vesture-auth` itself now
has no published port at all. Resource cost: ~32MB RAM, 0.1 CPU (idle
nginx), pushing the prod container total from Muse's stated ~896MB to
~928MB — still comfortably inside the measured ~4.1GB worst-case headroom,
but flagging the delta from Muse's original sum rather than silently
exceeding it.

**Everywhere a URL needs to change because of this:**
| Caller | Points at |
|---|---|
| Mobile app (`EXPO_PUBLIC_SUPABASE_URL`) | the PUBLIC auth hostname (Cloudflare Tunnel → `vesture-auth-proxy` host port 9999) |
| This backend (`SUPABASE_URL` in `api.env`) | `http://vesture-auth-proxy:8080` (internal container port — NOT 9999, which is only the host-publish mapping) |
| GoTrue's own `API_EXTERNAL_URL` (email links) | the same PUBLIC auth hostname as the mobile app |

## 2. Correction: three tables need a home that isn't PostgREST (resolved)

Muse's plan assumes "Prisma connects directly to Postgres; the Supabase
client is not used for data access." The audit found this was false: the
mobile app called Supabase's PostgREST API directly (`.from()`/`.rpc()`)
for `closet_items`, `saved_outfits`, `week_plan`, and a `profiles` table,
with custom RLS/triggers/RPCs that Prisma never saw.

**Resolved, not deferred**: rather than adding PostgREST (and the role/RLS
plumbing it needs) back into the lean stack, the remaining two live domains
(`saved_outfits`, `week_plan`) were migrated onto this Express/Prisma
backend — continuing a pattern two sibling domains
(`ClosetOutfitFavourite`/`ClosetOutfitWeekPlanItem`) had already completed.
See `backend/src/modules/outfit-history-sync/` (new) and
`lib/saved-outfits-sync.ts` / `lib/week-plan-sync.ts` (new, replace
`lib/supabase-data.ts`'s now-deleted saved-outfits/week-plan functions).
**No PostgREST container is needed — Muse's lean 3-container plan (API +
Postgres + GoTrue, plus the proxy from §1) is correct as originally sized.**

`closet_items`'s own direct-Supabase access (`lib/closet-storage.ts`) is a
secondary local-cache/legacy-backup path, not the source of truth (the real
closet CRUD already goes through `backend/src/modules/closet` via Prisma)
— left as-is; see §4's dead-code note. The `profiles` table read
(`contexts/useSupabaseAuth.ts`) is a single `.select('*').eq('id', userId)`
against a table whose `CREATE TABLE` was never captured in any migration
(see §6) — carry its schema over in the `public`-schema dump, no code
changes needed since it was never written to from the app.

## 3. Deployment architecture (confirmed, with the §1 correction)

```
                        ┌───────────────────────────────────────────────────┐
                        │                    databox (DS920+)                │
   Mobile app           │                                                     │
   (Expo / RN) ─────────┼──► Cloudflare Tunnel ──► vesture-auth-proxy :9999   │
                        │                           (nginx, strips /auth/v1)  │
                        │                               │                     │
                        │                               ▼                     │
                        │                          vesture-auth (GoTrue)      │
                        │                               │                     │
   Mobile app ──────────┼──► Cloudflare Tunnel ──► vesture-api :3000          │
                        │         │                     │                     │
                        │         │                     ▼                     │
                        │         └──────────────► vesture-postgres           │
                        │                       (public schema: Prisma;       │
                        │                        auth schema: GoTrue)         │
                        │                                                     │
                        │   Volumes: /volume1/docker/vesture-prod/…          │
                        └───────────────────────────────────────────────────┘
```

Containers, limits, and the dev-is-on-demand-only rule are exactly as
Muse's original report specified (§2 there) — see `../docker/compose.yaml`
files for the exact numbers now encoded as Compose `mem_limit`/`cpus`.

## 4. What the application side changed (this branch)

- **New backend module**: `backend/src/modules/outfit-history-sync/` —
  Prisma-backed replacement for the direct-Supabase `saved_outfits`/
  `week_plan` tables (CAS create/update/soft-delete, reconciliation reads).
  New Prisma models `SavedOutfitSync`/`WeekPlanSync`
  (`backend/prisma/migrations/20261201000000_add_saved_outfit_week_plan_sync/`).
- **Fixed a latent, pre-existing bug as a side effect**:
  `outfits.repository.ts`'s `findProtectedRequestIds` ran a raw
  `$queryRaw` against `saved_outfits`/`week_plan` table names that never
  existed in this backend's own database (they lived only in Supabase's
  directly-accessed Postgres) — history-pruning's "don't delete a
  favourited/week-planned outfit" protection was silently a no-op in
  production. Now queries the real Prisma models.
- **New frontend modules**: `lib/saved-outfits-sync.ts`,
  `lib/week-plan-sync.ts` — replace the deleted saved-outfits/week-plan
  functions from `lib/supabase-data.ts` (that file now only handles
  `closet_items`'s secondary cache, plus `getCurrentUserId`, a generic
  session helper every reconciliation domain still needs).
- **New `GET /health/ready`**: checks Postgres connectivity (`SELECT 1`),
  separate from the existing `/health` (process-liveness only, unchanged) —
  use this for the NAS's periodic health-check, since a Postgres outage is
  a real independent failure mode on this host in a way it wasn't on
  Render+managed Supabase.
- **`backend/Dockerfile`** (multi-stage, `node:20-bookworm-slim`,
  `linux/amd64`) and **`backend/.dockerignore`** — new, this repo had
  neither.
- **`self-hosting/`** (this directory) — Compose files, env templates,
  migration scripts/docs, this handoff. Nothing outside `self-hosting/`,
  `backend/Dockerfile`/`.dockerignore`, and the code changes above was
  touched.
- **Not changed, deliberately**: `render.yaml`, `.github/workflows/deploy.yml`,
  any production env var, `main`/`dev` branches. A new, separate workflow
  (`.github/workflows/build-selfhosted-image.yml`) builds/pushes the Docker
  image for verification without touching the existing Render pipeline.
- **Not changed, flagged instead**: `/media/*`'s image-serving routes are
  already public/unauthenticated today (confirmed — any URL holder can
  fetch any image, on Render+S3/Supabase-Storage exactly as much as on the
  NAS) — self-hosting is status quo here, not a regression, but it's a
  real gap worth closing separately; see `SECURITY.md`'s note rather than
  this migration attempting an unscoped auth rewrite of every image-loading
  surface in the app.

## 5. Image delivery

Recommended: **GHCR** (`ghcr.io/<owner>/vesture-api`) — already free
alongside this repo's existing GitHub Actions usage, no new paid service.
`build-selfhosted-image.yml` pushes using the workflow's own
`GITHUB_TOKEN`; Atlas authenticates the NAS to **pull** with a GitHub
**classic PAT**, scope `read:packages` only (fine-grained tokens don't yet
support package read on all account types — use classic unless that's
changed):

```bash
# On the NAS, as root:
echo "$GITHUB_PAT" | docker login ghcr.io -u <github-username> --password-stdin
```

Fallback with zero registry at all, if preferred: build locally
(`docker buildx build --platform linux/amd64 -t vesture-api:TAG .` from
`backend/`), then `docker save vesture-api:TAG | gzip | ssh databox-root
'gunzip | docker load'`, and point Compose's `VESTURE_API_IMAGE` at the
locally-loaded tag instead of a `ghcr.io/...` reference.

## 6. Data migration — see `../migration/`

- `01-migrate-database-and-auth.md` — the dump/restore procedure (official
  Supabase-platform-to-self-hosted shape: `auth` schema dump/restore for
  GoTrue, `public` schema dump/restore + `prisma migrate deploy` for the
  app tables), including the GoTrue-version-compatibility check and why
  sessions don't survive but accounts/passwords/OAuth links do.
- `02-verify-migration.mjs` — row-count parity check, source vs. target,
  both schemas.
- `backend/scripts/migrate-images-to-local-disk.ts` +
  `backend/scripts/find-unmigrated-urls.ts` — downloads every image (from
  its DB-blob fallback where one exists, else an HTTP fetch of the OLD URL
  — so **run this before decommissioning Render/S3**), writes it to the
  NAS bind mount at the same storage key, and rewrites each row's stored
  URL from the old domain to the new one. Has a `--dry-run` mode; run that
  first.
- `backend/scripts/migrate-remaining-images.ts` — the three fields the
  script above does NOT cover: `ClosetItem.uploadedImageUrl` (97 rows on
  the public R2 bucket, no blob), `UploadedImage.publicUrl` (392 R2 + 368
  Render rows; blob-first via `imageData`), and `SavedTrip.days` (a Json
  column walked recursively for embedded sketch URLs). Same conventions
  (`NEW_BASE_URL`, `LOCAL_DIR`, `DATABASE_URL`, `--dry-run`), plus
  `R2_BASE_URL` and `RENDER_BASE_URLS` (comma-separated, both Render
  domains by default). Memory-safe by design — cursor pagination, one blob
  at a time, never a bulk `findMany` with blobs (the first migration died
  on a Node OOM at a 192 MB heap doing exactly that); no container memory
  bump is needed to run it. Dry-run uses HEAD + `octet_length`, so it
  downloads nothing and loads no blob. Run it inside the prod API
  container, where `DATABASE_URL` is already in the environment:
  ```bash
  # On the NAS, as root — copy the script in (re-copy backend/src too if
  # the container was ever recreated, it is not in the image):
  docker cp backend/scripts/migrate-remaining-images.ts vesture-prod-vesture-api-1:/app/scripts/
  docker exec vesture-prod-vesture-api-1 chown node:node /app/scripts/migrate-remaining-images.ts
  # Dry run first, then the real run:
  docker exec -e NEW_BASE_URL=https://api.hamasni.ca vesture-prod-vesture-api-1 \
    /app/node_modules/.bin/tsx /app/scripts/migrate-remaining-images.ts --dry-run
  docker exec -e NEW_BASE_URL=https://api.hamasni.ca vesture-prod-vesture-api-1 \
    /app/node_modules/.bin/tsx /app/scripts/migrate-remaining-images.ts
  ```
  (Running outside the container instead: `DATABASE_URL=$(grep
  '^DATABASE_URL=' /volume1/docker/vesture-prod/api.env | cut -d= -f2-)`
  — read it from the env file at runtime, never paste the password into a
  command or a doc.) Expect some Render rows to fail as unrecoverable
  (files gone from Render's ephemeral disk, no blob); R2 rows should
  almost all succeed — the bucket is public and was verified reachable.
- `generate-gotrue-jwt-keys.mjs` — mints the anon/service_role JWTs each
  environment's `GOTRUE_JWT_SECRET` implies (needed by both
  `api.{prod,dev}.env.example`'s `SUPABASE_ANON_KEY` and
  `frontend.env.example`'s `EXPO_PUBLIC_SUPABASE_ANON_KEY`).
- **Note on `profiles`/legacy `saved_outfits`/`week_plan`/`closet_items`
  table DDL**: these tables' original `CREATE TABLE` statements were never
  captured in any Prisma or Supabase-CLI migration in this repo (confirmed
  by audit — only later `ALTER TABLE`/RLS/trigger/RPC migrations exist for
  `saved_outfits`/`week_plan`, and `profiles` has no migration at all).
  The `public`-schema `pg_dump` in step 1 captures their current structure
  regardless (schema dumps don't need prior migration history), but if
  Atlas ever needs to hand-reconstruct the schema without a source dump
  available, there is no in-repo source of truth for it — only the live
  Supabase Cloud project.

## 7. Outstanding, needs Muse/Atlas or Karim input

1. **Postgres image**: plain `postgres:16.4` is what's pinned in both
   Compose files (confirmed: Prisma's own schema has zero
   extension/RLS/trigger dependency). **Not yet confirmed**: whether a
   plain Postgres role has sufficient privileges for GoTrue to self-create
   the `auth` schema on first boot. Validate this explicitly before
   go-live (see `VALIDATION-CHECKLIST.md`) — the fallback is
   `supabase/postgres:15.x`, which pre-creates the roles GoTrue/Supabase
   conventionally expect.
2. **Docker build was not verified in this environment** — no Docker/
   Colima/Podman is installed on the machine this branch was prepared on.
   `backend/Dockerfile` has been reviewed carefully and the underlying
   `npm run build`/`npm run smoke:build` it wraps both pass, but the image
   itself has not actually been built end-to-end yet. Run
   `build-selfhosted-image.yml` (`workflow_dispatch`, GitHub's hosted
   runners have Docker) or build locally before trusting this for a real
   deploy.
3. **Domain/hostname, SMTP provider, expected traffic** — Muse's original
   §10 open questions; none of these have in-repo answers, they're Karim's
   calls to make.
4. **GoTrue version**: `v2.170.0` is pinned as a reasonable current choice
   but **must be checked against the source Supabase Cloud project's own
   Auth version** before the real data migration (§6's step 1) — restoring
   a newer `auth` schema into an older GoTrue breaks it.

## 8. Found post-cutover (2026-12-05): saved-outfit/week-plan sketches partially broken

After the production app was pointed at the self-hosted stack, some
Favourites/Week-plan sketches rendered "Sketch unavailable" while others
displayed fine — these same outfits displayed correctly on Render/Supabase
Cloud immediately before the cutover.

**Root cause**: saved outfits and week-plan entries never render from
their stored `recommendation.sketchImageUrl`. The frontend
(`lib/saved-outfits-storage.ts`, `lib/week-plan-storage.ts`) rebuilds each
sketch's URI at load time as `${apiBaseUrl}/outfits/{requestId}/sketch/{tier}`
using the app's *current* API base — a live route
(`backend/src/modules/outfits/outfits.routes.ts`) that looks up
`OutfitResult` by `requestId`, then `TierResult` by `(outfitResultId,
tier)`, and serves bytes from `TierResult.sketchImageData` (a DB blob) if
present, else 302-redirects to `/media/<sketchStorageKey>` with no further
fallback. So whether a saved outfit's sketch renders depends entirely on
whether that row's data made it into this environment's Postgres intact —
**this is a data-migration-completeness question, not an application
bug**. (Separately, `migrate-images-to-local-disk.ts`'s `tierResult` field
spec was dead code — `TierResult.sketchImageUrl` is never `/media/`-shaped,
so that entry matched zero rows and has been removed; it was never the
mechanism this route depends on anyway.)

**Diagnostic, read-only, safe to run directly against prod**:
`backend/scripts/verify-saved-sketch-availability.ts`. Scans every
non-deleted `SavedOutfitSync`/`WeekPlanSync` row, resolves its
`OutfitResult`/`TierResult`, and reports exactly how many are healthy
(blob present), at-risk (blob missing, depends on a local-disk file that
may not exist), or broken (missing row entirely, or no blob and no
storage key). Run it the same way `migrate-remaining-images.ts` is run
(§6) — copy into the running `vesture-api` container and `docker exec`
with `DATABASE_URL` already in its environment, or run it externally with
`DATABASE_URL` read from the env file:
```bash
docker cp backend/scripts/verify-saved-sketch-availability.ts vesture-prod-vesture-api-1:/app/scripts/
docker exec vesture-prod-vesture-api-1 /app/node_modules/.bin/tsx /app/scripts/verify-saved-sketch-availability.ts
```
Its output (counts + sample `requestId`s per category) will show whether
this is isolated to specific rows (partial/stale `pg_dump` snapshot — most
likely, since this worked on Supabase Cloud moments before cutover) or
systemic (restore didn't complete for `TierResult`/`OutfitResult` at all).
Whichever it is, the fix is re-running or completing the official data
migration (§6) against a **current** Supabase Cloud snapshot for the
affected rows — not a code change. If some rows are genuinely gone from
Supabase Cloud too (unlikely given they worked pre-cutover, but possible),
recovering them would need `migrate-remaining-images.ts`-style HTTP
recovery from Render before Render is ever decommissioned.

**Immediate mitigation available**: the production app's `.env` is
untouched; Render/Supabase Cloud remain fully live, so the mobile app can
be rebuilt pointed back at them (`npm run deploy` with no env overrides)
at any time while this is investigated.

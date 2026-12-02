# Vesture self-hosting deployment package

Everything needed to run Vesture's backend on the Synology NAS instead of
Render + Supabase Cloud. Prepared on branch `migration/self-hosted-nas`;
**not merged, nothing in production touched**. Start with
[`docs/HANDOFF.md`](docs/HANDOFF.md) — it corrects two assumptions in the
original infrastructure assessment and explains every application-side
change this branch makes.

```
self-hosting/
  docker/
    gotrue-proxy.conf              nginx config: strips /auth/v1 in front of bare GoTrue
    docker-compose.prod.yml        always-on production stack
    docker-compose.dev.yml         on-demand dev stack
  env/
    compose.{prod,dev}.env.example Compose-level vars (POSTGRES_PASSWORD, image ref, volume root)
    api.{prod,dev}.env.example     backend/src/config/env.ts's full env surface
    gotrue.{prod,dev}.env.example  GoTrue's own config
    frontend.env.example           EXPO_PUBLIC_* vars for the mobile app build
  migration/
    01-migrate-database-and-auth.md   dump/restore procedure (auth + public schemas)
    02-verify-migration.mjs           row-count parity check, source vs. target
    generate-gotrue-jwt-keys.mjs      mints anon/service_role JWTs from a GOTRUE_JWT_SECRET
    (backend/scripts/migrate-images-to-local-disk.ts and
     backend/scripts/find-unmigrated-urls.ts live in backend/ since they
     need the real Prisma client — referenced from here, not duplicated)
  docs/
    HANDOFF.md                   the main technical handoff — read this first
    VALIDATION-CHECKLIST.md      run against dev before touching prod
    ROLLBACK.md                  app-level and whole-migration rollback
    SECURITY.md                  network/secrets requirements + the one known, pre-existing gap
```

Also outside this directory, as part of the same branch:
- `backend/Dockerfile`, `backend/.dockerignore` — the image Atlas pulls.
- `backend/src/modules/outfit-history-sync/` — replaces direct-Supabase
  access to `saved_outfits`/`week_plan` (see `HANDOFF.md` §2).
- `lib/saved-outfits-sync.ts`, `lib/week-plan-sync.ts` — the frontend side
  of the same change.
- `.github/workflows/build-selfhosted-image.yml` — builds/pushes the
  backend image to GHCR; entirely separate from the existing Render deploy
  workflow.

## Quick start (once Atlas has provisioned the NAS paths)

```bash
# On the NAS, as root, after copying the env/*.example files into place
# with real values (see docs/HANDOFF.md §9 / SECURITY.md for exactly which
# files go where and their required permissions):
cd /volume1/docker/vesture-prod
docker compose pull
docker compose up -d
curl http://127.0.0.1:3000/health/ready
```

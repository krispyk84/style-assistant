# Rollback procedures

Two independent levels: rolling back a **bad app deploy** (fast, routine,
no data risk) and rolling back **the whole migration** (the NAS stack turns
out to be unworkable and Render/Supabase need to stay primary a while
longer). Both assume the validation checklist was followed, so a rollback
is a contingency, not the expected path.

## Level 1 — bad app deploy (self-hosted stack already live)

The previous image tag must still be present on the NAS (pulled or
`docker load`ed) — this is why `VALIDATION-CHECKLIST.md`'s last section
requires confirming this *before* go-live, not after something breaks.

```bash
# As root on the NAS:
cd /volume1/docker/vesture-prod
# Point VESTURE_API_IMAGE in .env at the previous known-good LOCAL tag, e.g.
#   VESTURE_API_IMAGE=vesture-api:prod-20261204
# (The image was built directly on the NAS, not pushed to GHCR — there is
# no ghcr.io tag to pull. The rollback target is the local tag
# vesture-api:prod-20261204, created Dec 5 2026 from the deployed image.
# Confirm it exists before go-live with: docker images vesture-api)
docker compose up -d vesture-api
```

Database migrations run automatically on container start
(`npm run start:migrate` → `prisma migrate deploy`). Rolling back the
**image** does not roll back a migration that already ran against the
shared Postgres — if the bad deploy included a schema migration, rolling
back the image alone leaves the DB on the newer schema, which the older
code may not tolerate. In that case, this is no longer a Level 1 rollback;
treat it as data-affecting and escalate to reviewing the specific migration
rather than blindly reverting.

Health-check before declaring it fixed:
```bash
curl http://127.0.0.1:3000/health/ready
```

## Level 2 — abandon self-hosting, return to Render/Supabase

This is why the migration objectives required Render and Supabase Cloud to
stay operational throughout: **the fallback is simply switching the mobile
app's config back**, not restoring anything.

1. Rebuild/redeploy the mobile app with the ORIGINAL Render/Supabase config
   (`EXPO_PUBLIC_API_BASE_URL`, `EXPO_PUBLIC_SUPABASE_URL`,
   `EXPO_PUBLIC_SUPABASE_ANON_KEY` pointed back at the old values — these
   are exactly what `self-hosting/env/frontend.env.example` replaced, so
   reverting is restoring the previous `.env`, not reconstructing it from
   scratch).
2. **Any data written ONLY to the self-hosted stack since cutover is not
   on Render/Supabase** — new signups, new closet items, new outfits saved
   after the switch exist only in the NAS's Postgres. If the self-hosted
   stack was live for real users for any length of time before rolling
   back, that data needs its own forward-migration back to Supabase Cloud
   (the same dump/restore procedure in `../migration/`, run in reverse) —
   this is NOT automatic and NOT covered by simply flipping the app's
   config back.
3. Re-enable Render's auto-deploy / confirm `.github/workflows/deploy.yml`
   still points at live Render services (it was never changed, so this
   should need nothing — confirm rather than assume).
4. Stop the self-hosted stack (`docker compose down`) once confident no
   user is still being routed to it (old app builds already in the field
   will keep hitting the NAS until they update — consider how long to keep
   it running read-only/redirect-only for stragglers before fully tearing
   it down).

## What's NOT rollback-able either direction

- **GoTrue session tokens** — switching auth backends (either direction)
  invalidates every live session (different JWT secret). Users sign in
  again; this is expected per the migration objectives, not a failure.
- **Apple/Google OAuth redirect URIs** — these point at whichever auth
  hostname was registered last (Supabase Cloud's or the self-hosted one).
  A same-day back-and-forth rollback means re-registering the OLD redirect
  URI in the Apple Developer portal / Google Cloud Console again — this is
  a manual step in both directions, budget a few minutes of OAuth sign-in
  downtime around it.

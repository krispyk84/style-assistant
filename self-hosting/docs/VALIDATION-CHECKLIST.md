# Validation checklist

Run every item against the **dev** stack before touching production data or
DNS. Check off in order — several later items assume an earlier one passed.

## Infra (Atlas)

- [ ] `docker compose -f docker-compose.dev.yml up -d` — all three... four
      containers (`vesture-postgres`, `vesture-auth`, `vesture-auth-proxy`,
      `vesture-api`) reach `healthy` within 60s.
- [ ] `docker compose -f docker-compose.dev.yml logs vesture-auth` shows
      GoTrue's own migrations applying cleanly against plain `postgres:16.4`
      (no permission errors creating the `auth` schema). **If this fails**,
      switch the Postgres image to `supabase/postgres:15.x` and retry —
      see `HANDOFF.md` §7.1.
- [ ] `curl http://127.0.0.1:9998/health` (through `vesture-auth-proxy`)
      returns 200.
- [ ] `curl http://127.0.0.1:9998/auth/v1/health` ALSO returns 200 — this is
      the actual path shape the mobile app's supabase-js client will call;
      confirms the proxy's rewrite rule is correct, not just that bare
      GoTrue is up.
- [ ] `curl http://127.0.0.1:3001/health` returns 200.
- [ ] `curl http://127.0.0.1:3001/health/ready` returns 200 with
      `database: "reachable"`.
- [ ] Postgres container has **no published host port** (`docker port
      vesture-postgres` prints nothing).
- [ ] `vesture-api` and `vesture-auth-proxy` are bound to `127.0.0.1` only
      (`docker port vesture-api` shows `127.0.0.1:3001->4000`, not `0.0.0.0`).
- [ ] Cloudflare Tunnel ingress rule for the dev auth hostname points at
      `vesture-auth-proxy` (port 9998 externally / 8080 internally), **not**
      at bare `vesture-auth`.
- [ ] Container memory under idle load matches expectations (`docker stats`)
      — none pinned at their `mem_limit` ceiling just sitting idle.

## Data migration (Claude Code + Atlas, against dev first)

- [ ] `01-migrate-database-and-auth.md` step 1's GoTrue-version check passes
      (source Auth version ≤ `v2.170.0`).
- [ ] `02-verify-migration.mjs` reports all tables matching, both schemas.
- [ ] `backend/scripts/migrate-images-to-local-disk.ts --dry-run` output
      looks sane (row counts roughly match the known wardrobe/outfit size)
      before running it for real.
- [ ] After the real run, `backend/scripts/find-unmigrated-urls.ts` reports
      zero leftover old-domain references.
- [ ] Spot-check 5–10 images across different categories (closet sketch,
      closet original photo, outfit tier sketch, fragrance bottle sketch)
      by opening their NEW url directly in a browser — confirms the
      rewritten URL actually serves the right bytes, not just that the DB
      row changed.

## Application behavior (manual, on-device against dev)

- [ ] Existing test account can sign in with its existing password against
      the dev GoTrue instance (proves the `auth` schema restore preserved
      password hashes correctly).
- [ ] Sign in with Apple works end to end (if `GOTRUE_EXTERNAL_APPLE_ENABLED=true`
      on dev) — resolves to the SAME account as before (same closet/outfit
      history visible).
- [ ] Closet screen loads existing items with images displaying correctly.
- [ ] Generate a new outfit sketch — confirms OpenAI integration + local-disk
      write + `/media/*` serving all work together on the new stack.
- [ ] Save an outfit to Favourites, then kill and relaunch the app —
      confirms `outfit-history-sync`'s version-aware create path and the
      reconciliation read-back both work against the self-hosted backend.
- [ ] Assign an outfit to a week-plan day, reassign it, then clear it —
      exercises `outfit-history-sync`'s update/delete CAS paths.
- [ ] Closet export (Settings → Export Closet) succeeds for an account with
      a realistically large wardrobe — the NAS's plain-HDD storage under
      I/O contention is the one scenario Phase A's audit flagged as a real
      timeout risk for this specific endpoint (see `HANDOFF.md`'s AI/async
      workflow notes carried over from the original audit) — if this times
      out in practice, that's the one existing endpoint worth converting to
      the job+poll pattern sketches already use, as a follow-up.
- [ ] A slow/failing OpenAI call doesn't take down anything else — restart
      `vesture-api` mid-request and confirm it recovers cleanly (graceful
      shutdown was already implemented; confirm it still holds under
      Docker's own stop/restart signal handling, not just Render's).

## Rollback readiness (Atlas, before go-live only — see `ROLLBACK.md`)

- [ ] A `pg_dump` of the self-hosted `vesture-prod` database, scheduled, has
      actually run at least once successfully.
- [ ] A Hyper Backup task covering `/volume1/docker/vesture-prod` exists and
      has completed at least one successful run.
- [ ] A restore of that backup has been tested once, onto a throwaway path,
      and the restored Postgres data is queryable.
- [ ] The previous working image tag is still pullable/loadable on the NAS
      (needed for `ROLLBACK.md`'s app-level rollback step).

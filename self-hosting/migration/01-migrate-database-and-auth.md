# Migrating the database + Auth users to self-hosted Postgres/GoTrue

Run this against the **dev** stack first and verify fully (see
`../docs/VALIDATION-CHECKLIST.md`) before ever touching production data.
This procedure is destructive-adjacent (it writes into a fresh database) but
read-only against the Supabase Cloud source — nothing here deletes or
modifies the source project.

## 0. Preconditions

- The target Compose stack (`docker-compose.{dev,prod}.yml`) is up, with
  `vesture-postgres` and `vesture-auth` healthy (`vesture-auth` will fail to
  stay healthy until its `auth` schema exists — that's expected before step 2).
- You have the Supabase Cloud project's direct Postgres connection string
  (Dashboard → Project Settings → Database → Connection string → "URI", the
  **non-pooled** one on port 5432, not the pgbouncer one on 6543 — `pg_dump`
  needs a direct connection).
- `pg_dump`/`psql` installed locally (`brew install postgresql@16` on a Mac,
  matched to the target's Postgres major version).

## 1. Confirm GoTrue schema-version compatibility

Supabase Cloud's hosted Auth and `supabase/gotrue:v2.170.0` (pinned in the
Compose files) are both GoTrue — the `auth` schema's migration history is
versioned by GoTrue itself, so a straight schema dump/restore works as long
as the source project's GoTrue is the same or an earlier version than
`v2.170.0`. Supabase Cloud auto-upgrades Auth, so as of any given migration
date this is very likely true, but confirm before proceeding:

```bash
# Source project's Auth version (visible in the Supabase dashboard under
# Project Settings → Infrastructure, or ask Supabase support) vs.:
docker run --rm supabase/gotrue:v2.170.0 gotrue --version
```

If the source is *newer* than `v2.170.0`, bump the pinned tag in both
`docker-compose.prod.yml` and `docker-compose.dev.yml` to match before
continuing — never restore a newer schema into an older GoTrue.

## 2. Dump and restore the `auth` schema (users, identities, sessions)

```bash
# Dump ONLY the auth schema — never touches storage/realtime/public, which
# this self-hosted stack doesn't run and doesn't need.
pg_dump "$SOURCE_SUPABASE_DATABASE_URL" \
  --schema=auth \
  --no-owner --no-privileges \
  --file=auth-schema-dump.sql

# Let GoTrue create its own fresh `auth` schema first (boot it once against
# the empty target DB and let its internal migrator run), THEN stop it and
# restore the dump on top — restoring into a schema GoTrue has already
# initialized avoids fighting its own migration-tracking table.
docker compose -f docker-compose.{dev,prod}.yml up -d vesture-auth
docker compose -f docker-compose.{dev,prod}.yml logs vesture-auth | tail -20   # confirm "auth migrations applied" or similar
docker compose -f docker-compose.{dev,prod}.yml stop vesture-auth

psql "$TARGET_DATABASE_URL" --single-transaction \
  -c 'TRUNCATE auth.users, auth.identities, auth.sessions, auth.refresh_tokens CASCADE;' \
  -f auth-schema-dump.sql

docker compose -f docker-compose.{dev,prod}.yml start vesture-auth
```

This preserves exactly what the migration objectives require: existing user
IDs (`auth.users.id`), password hashes (`auth.users.encrypted_password`,
bcrypt — GoTrue-native, unaffected by the move), and identity records
(`auth.identities`, including Apple/Google OAuth links). **Existing sessions
and refresh tokens do NOT survive the JWT secret change** (see step 4) —
users will be signed out and need to sign in again, which the migration
objectives explicitly accept ("users may be required to sign in again, but
their accounts and data must remain intact").

## 3. Dump and restore the Prisma-managed `public` schema

**Correction (found 2026-12-05, after a production cutover surfaced it):
this step's source is NOT the Supabase Cloud project's database.** Prisma's
`public` schema (`OutfitResult`, `TierResult`, `ClosetItem`, every model in
`backend/prisma/schema.prisma`) lives on the backend's OWN Postgres — in
production, a Render-hosted instance (`style_assistant_db`), confirmed
genuinely separate from the Supabase Cloud project's database (see
`supabase/migrations/20260907010000_phase1a_version_aware_rpcs.sql`'s header
comment: a `prisma migrate deploy` run against the Supabase project's
connection string fails with `P3018 ... relation "saved_outfits" does not
exist` in reverse, proving there is no path between them). Use the
backend's actual `DATABASE_URL` (from `backend/.env` / Render's dashboard)
as the source here — **not** the Supabase dashboard's connection string:

```bash
pg_dump "$SOURCE_BACKEND_DATABASE_URL" \
  --schema=public \
  --no-owner --no-privileges \
  --file=public-schema-dump.sql

psql "$TARGET_DATABASE_URL" -f public-schema-dump.sql
```

Then run Prisma's own migration history against the target to make sure it
matches exactly what the app's current `schema.prisma` expects (catches any
drift between the dumped schema and what's in `backend/prisma/migrations/`):

```bash
cd backend
DATABASE_URL="$TARGET_DATABASE_URL" npx prisma migrate deploy
```

This should report "No pending migrations" if the dump was taken from a
production database that was itself fully migrated. If it applies anything
material (not just the two `SavedOutfitSync`/`WeekPlanSync` tables from
step 3.5 below, if that step hasn't run yet), stop and investigate before
proceeding — that means the source and this repo's migration history have
diverged.

## 3.5. Backfill `SavedOutfitSync`/`WeekPlanSync` from Supabase Cloud

The legacy `saved_outfits`/`week_plan` tables are a THIRD data source,
separate from both of the above: they live in the Supabase Cloud project's
own `public` schema (reached only via PostgREST from the frontend, never by
Prisma), and nothing in step 3 touches them. The app stopped writing to
them at the self-hosting cutover (moved onto the new `SavedOutfitSync`/
`WeekPlanSync` Prisma models instead), but nothing ever copied their
existing rows across — step 3's `public` schema dump, now correctly sourced
from the backend's own Postgres, never contained them either.

Run `../../backend/scripts/backfill-saved-outfit-week-plan-sync.ts` once,
after step 3, with the Supabase Cloud project's direct connection string as
`SOURCE_SUPABASE_DATABASE_URL` and the target as `DATABASE_URL` — see that
script's header for exact usage and its `--dry-run` mode. Safe to re-run;
it only inserts rows missing from the target, never overwrites.

## 4. Why sessions don't survive, and what does

- `GOTRUE_JWT_SECRET` (new, generated for this deployment —
  `../env/gotrue.{prod,dev}.env.example`) is **necessarily different** from
  Supabase Cloud's. Every previously-issued access/refresh token was signed
  with the old secret and is cryptographically invalid against the new one
  — this is correct and expected, not a bug to work around.
- What's preserved regardless: the user's row in `auth.users` (so their
  account still exists, same `id`), their password hash (so password
  sign-in still works immediately), their OAuth identity links in
  `auth.identities` (so "Sign in with Apple/Google" still resolves to the
  same account) — once they sign in again, `backend/src/middleware/auth.ts`
  verifies the NEW token against the NEW GoTrue instance and resolves the
  SAME `supabaseUserId`, so every `ClosetItem`/`OutfitRequest`/etc. row
  they owned is immediately visible again.

## 5. Verify

Run `./02-verify-migration.mjs` (next to this file) against both the source
connection string and the target, which compares row counts per table and
user counts — see that script's own header comment for exactly what it
checks and its limits (count parity, not full content diffing).

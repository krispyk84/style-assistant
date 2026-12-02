# Security configuration requirements

## Network exposure (Atlas owns; restated from Muse's original report)

- `vesture-postgres`: **no published port**, ever. Reached only by
  container name over the internal bridge network.
- `vesture-auth` (bare GoTrue): **no published port** — only
  `vesture-auth-proxy` talks to it (see `HANDOFF.md` §1).
- `vesture-auth-proxy`, `vesture-api`: published to `127.0.0.1` only, never
  `0.0.0.0`. The Cloudflare Tunnel / DSM reverse proxy connects on
  localhost; there is no reason for either to be reachable from the LAN
  directly.
- No port forwarding on the router. No DSM admin (5000/5001) or the DSM
  system Postgres (5432) exposed publicly — unrelated to Vesture, don't
  touch them.
- Dev stack is on-demand only, reachable over Tailscale, never a public
  hostname.

## Secrets

- Every real secret (`POSTGRES_PASSWORD`, `GOTRUE_JWT_SECRET`,
  `SUPABASE_ANON_KEY`/`EXPO_PUBLIC_SUPABASE_ANON_KEY`'s source secret,
  `OPENAI_API_KEY`, SMTP credentials, OAuth client secrets) lives only in
  the `.env`/`api.env`/`gotrue.env` files on the NAS at
  `/volume1/docker/vesture-{prod,dev}/`, root-owned, mode 600 — never in
  this repo, never in a Compose file, never in a GitHub secret beyond what
  CI itself needs (none of the above are CI secrets; CI only needs the
  built-in `GITHUB_TOKEN` to push to GHCR).
- Prod and dev have **completely separate** secrets — separate Postgres
  password, separate `GOTRUE_JWT_SECRET` (and therefore separate
  anon/service_role keys — minting one environment's keys from the other's
  secret would make them silently valid against the wrong environment),
  separate OpenAI API key if budget-tracking per environment matters,
  separate SMTP sender identity recommended.
- `GITHUB_TOKEN` (CI → GHCR push) is scoped to `packages: write` only (see
  `build-selfhosted-image.yml`'s `permissions:` block) — it cannot touch
  anything else in the repo or org.
- The NAS pulls from GHCR with a **classic PAT, `read:packages` only** — no
  write/admin scope. Rotate it the same way any other credential would be
  rotated; it's a NAS-side secret, not a repo one.

## Image/media privacy — known gap, carried over unchanged, not a regression

**Finding**: `GET /media/:category/:filename` (and the `express.static`
catch-all alongside it, `backend/src/app.ts`) serves any image to any
caller who has or guesses the URL — no `requireAuth`, no ownership check.
Confirmed this is **true today**, on Render + S3/Supabase Storage, exactly
as much as it would be on the NAS — filenames are random UUIDs, not
sequential or guessable in practice, but the route itself does not enforce
anything.

**Why this migration doesn't fix it**: every sketch/photo-rendering surface
in the mobile app (`GeneratedSketchPanel`, closet grid thumbnails, trip-day
cards, etc.) calls these URLs via React Native's `<Image source={{uri}}>`,
which sends no `Authorization` header — adding `requireAuth` to `/media/*`
would break every image in the app immediately, not just close a gap. A
real fix needs a signed-URL or short-lived-token scheme threaded through
every URL-construction call site (`local-storage-provider.ts`,
`s3-storage-provider.ts`, every `*.service.ts` that builds a `publicUrl`)
plus the frontend's `<Image>` consumption of those URLs — a scoped feature
in its own right, not something to retrofit inside an infrastructure
migration without dedicated testing across every image surface in the app.

**What this migration does instead**: preserves exact parity (nothing
about self-hosting makes this worse — the NAS's `/media/*` route has
identical behavior to Render's), and documents the gap explicitly here
rather than treating "the migration didn't make it worse" as "the migration
closed it." Recommended follow-up, scoped separately: signed URLs with a
short TTL (minutes, not the lifetime of the row), generated at the moment
each `*.service.ts` builds a `publicUrl`, verified in the `/media/*`
handler — no app-side `<Image>` code needs to change if the token rides
inside the URL's query string.

Two smaller, genuinely in-scope-sized gaps found in the same area, also
pre-existing (not introduced by this migration, not fixed by it, flagged
for a follow-up ticket):
- `POST /uploads` / `DELETE /uploads/:id` have no `requireAuth` at all
  (the only two route files repo-wide missing it, confirmed by grep).
- Deleting a `ClosetItem` or `Fragrance` never deletes its image/sketch
  files from storage — an accumulating-orphans problem that matters more
  on a NAS with finite local disk than it did on Render+S3.

## Backup (prerequisite for go-live — Atlas, restated from Muse's report)

The NAS currently has no backup at all for anything. Before Vesture goes
live for real users: a scheduled `pg_dump` of the production database
(retained off the DB's own volume, not a raw copy of a live data directory)
plus a Hyper Backup task covering `/volume1/docker/vesture-prod`, and one
restore test completed successfully. See
`VALIDATION-CHECKLIST.md`'s last section.

## Email

GoTrue's `GOTRUE_MAILER_AUTOCONFIRM=true` default in both env templates is
a **deliberate temporary state**, not a recommendation — it exists so
signup works at all before SMTP is wired up, during initial testing. Flip
it to `false` once `GOTRUE_SMTP_*` is configured and verified
(`VALIDATION-CHECKLIST.md`), because `true` means anyone who enters any
email address gets a usable account with no verification at all — fine for
solo/dev testing, not for a deployment with real users.

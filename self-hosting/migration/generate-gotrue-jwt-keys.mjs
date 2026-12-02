#!/usr/bin/env node
// Mints the anon/service_role JWTs the self-hosted stack needs, signed with
// a GoTrue JWT secret — zero dependencies (Node's built-in crypto only), so
// it runs anywhere without `npm install`.
//
// Why these keys exist at all: in the full Supabase stack, Kong validates
// the `apikey` header against these roles before forwarding to PostgREST/
// GoTrue. This repo's self-hosting plan drops Kong (see
// ../docs/HANDOFF.md), so nothing here actually *enforces* the role claim
// — but @supabase/supabase-js's createClient() still requires a non-empty,
// well-formed JWT as its "anon key" argument (both lib/supabase.ts and
// backend/src/middleware/auth.ts construct a client this way), and GoTrue
// itself expects a JWT signed with its own GOTRUE_JWT_SECRET for anything
// that calls its /admin/* routes with elevated privileges (service_role).
// Minting real HS256 JWTs here, rather than using a placeholder string,
// keeps this consistent with how Supabase Cloud's own anon/service_role
// keys work.
//
// Usage:
//   node generate-gotrue-jwt-keys.mjs <GOTRUE_JWT_SECRET>
//
// Run once per environment (prod, dev) with that environment's OWN secret
// — never reuse a secret or the keys it produces across environments. The
// output goes into:
//   - gotrue.{prod,dev}.env.example's GOTRUE_JWT_SECRET (the input secret itself)
//   - api.{prod,dev}.env.example's SUPABASE_ANON_KEY (the "anon" output)
//   - frontend.env.example's EXPO_PUBLIC_SUPABASE_ANON_KEY (same "anon" output)
// The "service_role" output isn't currently consumed anywhere in this
// app's code (no admin-SDK usage found in the Phase A audit) — printed for
// completeness/future use, not required for today's functionality.

import { createHmac } from 'node:crypto';

const secret = process.argv[2];
if (!secret) {
  console.error('Usage: node generate-gotrue-jwt-keys.mjs <GOTRUE_JWT_SECRET>');
  console.error('Generate a secret first with: openssl rand -base64 32');
  process.exit(1);
}

function base64url(input) {
  return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function signJwt(payload, secretKey) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const headerPart = base64url(JSON.stringify(header));
  const payloadPart = base64url(JSON.stringify(payload));
  const signature = createHmac('sha256', secretKey).update(`${headerPart}.${payloadPart}`).digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${headerPart}.${payloadPart}.${signature}`;
}

const now = Math.floor(Date.now() / 1000);
const TEN_YEARS_SECONDS = 10 * 365 * 24 * 60 * 60;

const anonKey = signJwt({ role: 'anon', iss: 'supabase-self-hosted', iat: now, exp: now + TEN_YEARS_SECONDS }, secret);
const serviceRoleKey = signJwt({ role: 'service_role', iss: 'supabase-self-hosted', iat: now, exp: now + TEN_YEARS_SECONDS }, secret);

console.log('anon key (→ SUPABASE_ANON_KEY / EXPO_PUBLIC_SUPABASE_ANON_KEY):');
console.log(anonKey);
console.log('');
console.log('service_role key (not currently used by this app — keep for future admin-SDK needs):');
console.log(serviceRoleKey);

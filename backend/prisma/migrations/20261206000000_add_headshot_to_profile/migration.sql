-- Additive, nullable — no backfill, no destructive change. Previously the
-- user's profile headshot existed only as a local file:// URI on-device
-- (types/profile.ts) or transiently per-haircut-session (HaircutSession.
-- headshotImageUrl) — never persisted against the user's own profile, so
-- the outfit-generation pipeline had no server-reachable identity image to
-- use at all. This column is the server-side counterpart of the frontend's
-- already-uploaded headshot (components/forms/useProfileForm.ts already
-- uploads it to Supabase Storage and gets a public URL back — it just
-- never reached the backend).
ALTER TABLE "UserProfile"
ADD COLUMN "headshotImageUrl" TEXT;

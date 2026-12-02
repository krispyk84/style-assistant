-- Self-hosting migration: bring `saved_outfits`/`week_plan` in from direct
-- Supabase PostgREST access to Prisma-managed tables. See schema.prisma's
-- SavedOutfitSync/WeekPlanSync doc comments for why.
--
-- Includes syncVersion/deletedAt from day one (unlike ClosetOutfitFavourite/
-- ClosetOutfitWeekPlanItem, which gained these in a later phase) since the
-- outfit-history-sync module ships with the version-aware CAS contract
-- already built, not retrofitted.
CREATE TABLE "SavedOutfitSync" (
    "id"             TEXT NOT NULL,
    "supabaseUserId" TEXT NOT NULL,
    "requestId"      TEXT NOT NULL,
    "savedAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "input"          JSONB NOT NULL,
    "recommendation" JSONB NOT NULL,
    "syncVersion"    INTEGER NOT NULL DEFAULT 1,
    "deletedAt"      TIMESTAMP(3),

    CONSTRAINT "SavedOutfitSync_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SavedOutfitSync_supabaseUserId_idx" ON "SavedOutfitSync"("supabaseUserId");

CREATE TABLE "WeekPlanSync" (
    "id"             TEXT NOT NULL,
    "supabaseUserId" TEXT NOT NULL,
    "dayKey"         TEXT NOT NULL,
    "dayLabel"       TEXT NOT NULL,
    "requestId"      TEXT NOT NULL,
    "assignedAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "input"          JSONB NOT NULL,
    "recommendation" JSONB NOT NULL,
    "syncVersion"    INTEGER NOT NULL DEFAULT 1,
    "deletedAt"      TIMESTAMP(3),

    CONSTRAINT "WeekPlanSync_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WeekPlanSync_supabaseUserId_dayKey_key" ON "WeekPlanSync"("supabaseUserId", "dayKey");
CREATE INDEX "WeekPlanSync_supabaseUserId_idx" ON "WeekPlanSync"("supabaseUserId");

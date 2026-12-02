import { z } from 'zod';

// Field shapes mirror types/style.ts's SavedOutfit/WeekPlannedOutfit exactly
// (frontend TS-only types, never Prisma models) — `input`/`recommendation`
// are opaque JSON blobs here, same as closet-outfit-sync.validation.ts's
// `outfit` field; this backend never needs to interpret their contents.

export const upsertSavedOutfitSchema = z.object({
  id: z.string().min(1),
  requestId: z.string().min(1),
  savedAt: z.string().min(1),
  input: z.unknown(),
  recommendation: z.unknown(),
});

export const createSavedOutfitSchema = upsertSavedOutfitSchema;

export const updateSavedOutfitVersionedSchema = z.object({
  baseVersion: z.number().int().nonnegative(),
  requestId: z.string().min(1),
  savedAt: z.string().min(1),
  input: z.unknown(),
  recommendation: z.unknown(),
});

export const deleteVersionedQuerySchema = z.object({
  baseVersion: z.coerce.number().int().nonnegative(),
});

export const upsertWeekPlanItemSchema = z.object({
  dayKey: z.string().min(1),
  dayLabel: z.string().min(1),
  requestId: z.string().min(1),
  assignedAt: z.string().min(1),
  input: z.unknown(),
  recommendation: z.unknown(),
});

export const createWeekPlanItemSchema = upsertWeekPlanItemSchema;

export const updateWeekPlanItemVersionedSchema = z.object({
  baseVersion: z.number().int().nonnegative(),
  dayLabel: z.string().min(1),
  requestId: z.string().min(1),
  assignedAt: z.string().min(1),
  input: z.unknown(),
  recommendation: z.unknown(),
});

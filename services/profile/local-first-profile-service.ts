// On-device implementation of the profile service, as part of the
// local-first migration. Backed by lib/db/repositories/profiles.repository.ts,
// which already existed (used by both the outfits and trips on-device
// generation services) and is already documented as "exactly one profile
// per device under the local-first model" — this just wires the Settings/
// onboarding read-write path to that same single row instead of the
// backend, closing the last gap where profile data still round-tripped to
// a server that every on-device AI call already reads from locally.

import { db } from '@/lib/db/client';
import { randomUuid } from '@/lib/uuid';
import { imageUriFor, pathFromUri } from '@/lib/images/local-image-store';
import { getProfile, upsertProfile, type ProfileRow } from '@/lib/db/repositories/profiles.repository';
import type { ApiResponse, ProfileSessionResponse, ProfileUpsertRequest } from '@/types/api';
import type { Profile } from '@/types/profile';
import type { ProfileService } from '@/services/profile/profile-service';

function toProfile(row: ProfileRow): Profile {
  return {
    name: row.name ?? '',
    gender: row.gender as Profile['gender'],
    heightCm: String(Math.round(row.heightCm)),
    weightKg: String(Math.round(row.weightKg)),
    fitPreference: row.fitPreference as Profile['fitPreference'],
    stylePreference: row.stylePreference as Profile['stylePreference'],
    budget: row.budget as Profile['budget'],
    hairColor: row.hairColor as Profile['hairColor'],
    skinTone: row.skinTone as Profile['skinTone'],
    summerBottomPreference: row.summerBottomPreference as Profile['summerBottomPreference'],
    temperatureUnit: row.temperatureUnit as Profile['temperatureUnit'],
    bodyType: (row.bodyType as Profile['bodyType']) ?? undefined,
    weightDistribution: (row.weightDistribution as Profile['weightDistribution']) ?? undefined,
    fitTendency: (row.fitTendency as Profile['fitTendency']) ?? undefined,
    notes: row.notes ?? '',
    headshotImageUrl: row.headshotImagePath ? imageUriFor(row.headshotImagePath) : null,
  };
}

export const localFirstProfileService: ProfileService = {
  async loadSession(): Promise<ApiResponse<ProfileSessionResponse>> {
    try {
      const row = await getProfile(db);
      return {
        success: true,
        data: row ? { onboardingCompleted: row.onboardingCompleted, profile: toProfile(row) } : { onboardingCompleted: false, profile: null },
        error: null,
      };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: { code: 'PROFILE_LOAD_FAILED', message: error instanceof Error ? error.message : 'Failed to load profile.' },
      };
    }
  },

  async saveProfile(request: ProfileUpsertRequest): Promise<ApiResponse<ProfileSessionResponse>> {
    try {
      const row = await upsertProfile(
        {
          id: randomUuid(),
          name: request.profile.name,
          gender: request.profile.gender,
          heightCm: parseFloat(request.profile.heightCm) || 0,
          weightKg: parseFloat(request.profile.weightKg) || 0,
          fitPreference: request.profile.fitPreference,
          stylePreference: request.profile.stylePreference,
          budget: request.profile.budget,
          hairColor: request.profile.hairColor,
          skinTone: request.profile.skinTone,
          summerBottomPreference: request.profile.summerBottomPreference,
          temperatureUnit: request.profile.temperatureUnit,
          bodyType: request.profile.bodyType ?? null,
          weightDistribution: request.profile.weightDistribution ?? null,
          fitTendency: request.profile.fitTendency ?? null,
          notes: request.profile.notes,
          // D16: store the RELATIVE storage key, never the absolute file://
          // URI the uploads service hands back — an absolute container path
          // goes stale on reinstall/restore, while the relative key resolves
          // against whatever Paths.document is today. pathFromUri also
          // reduces an already-stale absolute URI from an older save.
          headshotImagePath: request.profile.headshotImageUrl ? pathFromUri(request.profile.headshotImageUrl) : null,
          onboardingCompleted: request.onboardingCompleted,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        db,
      );
      return {
        success: true,
        data: { onboardingCompleted: row.onboardingCompleted, profile: toProfile(row) },
        error: null,
      };
    } catch (error) {
      return {
        success: false,
        data: null,
        error: { code: 'PROFILE_SAVE_FAILED', message: error instanceof Error ? error.message : 'Failed to save profile.' },
      };
    }
  },
};

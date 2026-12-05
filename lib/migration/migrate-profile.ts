// One-time "Import Profile from Cloud" migration, following the same
// pattern as migrate-closet-items.ts and friends: a pure, testable
// transform function, invoked by a Settings action that fetches the real
// data from the still-live backend (see useMigrateProfile.ts).
//
// Unlike every other domain migrated so far, there's only ever one profile
// row -- no batch, no per-item id matching, no images to download. Still
// idempotent in the same spirit: if a local profile already exists, it is
// left untouched rather than silently overwritten, since the user may have
// already edited their on-device profile (e.g. during onboarding) and a
// cloud import should never clobber unsaved local changes.

import type { AnyVestureDb } from '../db/repositories/closet-items.repository';
import { getProfile, upsertProfile } from '../db/repositories/profiles.repository';
import type { Profile } from '@/types/profile';

export type ProfileMigrationResult =
  | { status: 'migrated' }
  | { status: 'already-present' }
  | { status: 'no-cloud-profile' };

export async function migrateProfile(
  cloudProfile: Profile | null,
  onboardingCompleted: boolean,
  database: AnyVestureDb,
): Promise<ProfileMigrationResult> {
  const existing = await getProfile(database);
  if (existing) return { status: 'already-present' };

  if (!cloudProfile) return { status: 'no-cloud-profile' };

  const now = new Date();
  await upsertProfile(
    {
      id: `profile-${now.getTime()}`,
      name: cloudProfile.name,
      gender: cloudProfile.gender,
      heightCm: parseFloat(cloudProfile.heightCm) || 0,
      weightKg: parseFloat(cloudProfile.weightKg) || 0,
      fitPreference: cloudProfile.fitPreference,
      stylePreference: cloudProfile.stylePreference,
      budget: cloudProfile.budget,
      hairColor: cloudProfile.hairColor,
      skinTone: cloudProfile.skinTone,
      summerBottomPreference: cloudProfile.summerBottomPreference,
      temperatureUnit: cloudProfile.temperatureUnit,
      bodyType: cloudProfile.bodyType ?? null,
      weightDistribution: cloudProfile.weightDistribution ?? null,
      fitTendency: cloudProfile.fitTendency ?? null,
      notes: cloudProfile.notes,
      onboardingCompleted,
      createdAt: now,
      updatedAt: now,
    },
    database,
  );

  return { status: 'migrated' };
}

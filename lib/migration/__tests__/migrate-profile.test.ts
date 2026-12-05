import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from '../../db/__tests__/test-db';
import { migrateProfile } from '../migrate-profile';
import { getProfile, upsertProfile } from '../../db/repositories/profiles.repository';
import type { Profile } from '@/types/profile';

function baseProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    name: 'Karim',
    gender: 'man',
    heightCm: '183',
    weightKg: '79',
    fitPreference: 'tailored',
    stylePreference: 'smart-casual',
    budget: 'premium',
    hairColor: 'brown',
    skinTone: 'olive',
    summerBottomPreference: 'prefer-trousers',
    temperatureUnit: 'celsius',
    notes: '',
    ...overrides,
  };
}

describe('migrateProfile', () => {
  it('migrates a cloud profile into an empty local profile table', async () => {
    const db: TestDb = createTestDb();
    const result = await migrateProfile(baseProfile(), true, db);
    expect(result.status).toBe('migrated');

    const stored = await getProfile(db);
    expect(stored?.name).toBe('Karim');
    expect(stored?.heightCm).toBe(183);
    expect(stored?.weightKg).toBe(79);
    expect(stored?.onboardingCompleted).toBe(true);
  });

  it('reports no-cloud-profile without touching the local table when the cloud has nothing', async () => {
    const db: TestDb = createTestDb();
    const result = await migrateProfile(null, false, db);
    expect(result.status).toBe('no-cloud-profile');
    expect(await getProfile(db)).toBeNull();
  });

  it('leaves an existing local profile untouched rather than overwriting it', async () => {
    const db: TestDb = createTestDb();
    const now = new Date();
    await upsertProfile(
      {
        id: 'local-1',
        name: 'Local Edit',
        gender: 'man',
        heightCm: 180,
        weightKg: 75,
        fitPreference: 'slim',
        stylePreference: 'minimal',
        budget: 'mid-range',
        hairColor: 'black',
        skinTone: 'fair',
        summerBottomPreference: 'shorts-ok',
        temperatureUnit: 'celsius',
        notes: null,
        onboardingCompleted: true,
        createdAt: now,
        updatedAt: now,
      },
      db,
    );

    const result = await migrateProfile(baseProfile({ name: 'Cloud Profile' }), true, db);
    expect(result.status).toBe('already-present');

    const stored = await getProfile(db);
    expect(stored?.name).toBe('Local Edit');
  });
});

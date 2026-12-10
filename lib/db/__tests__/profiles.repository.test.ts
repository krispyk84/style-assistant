import { describe, it, expect } from 'vitest';
import { createTestDb, type TestDb } from './test-db';
import { getProfile, upsertProfile } from '../repositories/profiles.repository';
import { profiles } from '../schema';

function baseProfile() {
  const now = new Date();
  return {
    id: 'profile-1',
    gender: 'man',
    heightCm: 180,
    weightKg: 80,
    fitPreference: 'slim',
    stylePreference: 'smart-casual',
    budget: 'mid-range',
    hairColor: 'brown',
    skinTone: 'medium',
    createdAt: now,
    updatedAt: now,
  };
}

describe('profiles.repository', () => {
  it('returns null when no profile exists yet', async () => {
    const db: TestDb = createTestDb();
    expect(await getProfile(db)).toBeNull();
  });

  it('creates a profile on first upsert, updates it on the next', async () => {
    const db: TestDb = createTestDb();
    const created = await upsertProfile(baseProfile(), db);
    expect(created.gender).toBe('man');

    const updated = await upsertProfile({ ...baseProfile(), gender: 'woman' }, db);
    expect(updated.id).toBe(created.id);
    expect(updated.gender).toBe('woman');

    const rows = await db.select().from(profiles);
    expect(rows).toHaveLength(1); // upsert, never a second row
  });
});

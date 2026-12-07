import { describe, expect, it } from 'vitest';

import { upsertProfileSchema } from '../profile.validation.js';

function baseProfile() {
  return {
    name: 'Karim',
    gender: 'man',
    heightCm: 180,
    weightKg: 80,
    fitPreference: 'tailored',
    stylePreference: 'modern',
    budget: 'mid',
    hairColor: 'brown',
    skinTone: 'medium',
    summerBottomPreference: 'prefer-trousers',
    temperatureUnit: 'celsius',
    onboardingCompleted: true,
  };
}

// A real, confirmed bug: the identity-reference photo was uploaded and
// locally saved, but the field was never part of the upsert contract at
// all — silently dropped before it ever reached the backend. See
// DESIGN.md's "Canonical identity-reference pipeline" section.
describe('upsertProfileSchema — headshotImageUrl', () => {
  it('accepts a real https:// headshot URL', () => {
    const result = upsertProfileSchema.safeParse({ ...baseProfile(), headshotImageUrl: 'https://storage.example.com/u/headshot.jpg' });
    expect(result.success).toBe(true);
  });

  it('accepts a profile with no headshot at all (omitted)', () => {
    const result = upsertProfileSchema.safeParse(baseProfile());
    expect(result.success).toBe(true);
  });

  it('accepts an explicit null to clear a previously-saved headshot', () => {
    const result = upsertProfileSchema.safeParse({ ...baseProfile(), headshotImageUrl: null });
    expect(result.success).toBe(true);
  });

  it('rejects a non-URL string', () => {
    const result = upsertProfileSchema.safeParse({ ...baseProfile(), headshotImageUrl: 'not-a-url' });
    expect(result.success).toBe(false);
  });
});

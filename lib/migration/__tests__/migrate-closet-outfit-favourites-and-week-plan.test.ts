import { describe, it, expect, vi } from 'vitest';
import { createTestDb, type TestDb } from '../../db/__tests__/test-db';
import { migrateClosetOutfitFavourites } from '../migrate-closet-outfit-favourites';
import { migrateClosetOutfitWeekPlan } from '../migrate-closet-outfit-week-plan';
import { getSavedOutfitById } from '../../db/repositories/saved-outfits.repository';
import { getWeekPlanItemByDayKey } from '../../db/repositories/week-plan-items.repository';
import type { DownloadImage, SaveImage } from '../migrate-closet-items';
import type { SavedClosetOutfit, ClosetWeekPlanItem } from '@/lib/closet-outfit-storage';
import type { ClosetGeneratedOutfit } from '@/types/api';

function baseOutfit(overrides: Partial<ClosetGeneratedOutfit> = {}): ClosetGeneratedOutfit {
  return {
    id: 'outfit-1',
    title: 'Weekend Look',
    whyItWorks: 'works',
    items: [],
    framework: { frameworkLabel: 'Casual', slots: [] },
    feedbackId: 'fb-1',
    feedback: null,
    sketchJobId: 'job-1',
    sketchStatus: 'ready',
    sketchImageUrl: 'https://example.com/tier-sketch/outfit-1.jpg',
    ...overrides,
  };
}

function fakeDeps() {
  const downloadImage: DownloadImage = vi.fn(async (url: string) => ({
    bytes: new TextEncoder().encode(`bytes-for-${url}`),
    mimeType: 'image/jpeg',
  }));
  const saveImage: SaveImage = vi.fn(async (category, id) => ({
    imagePath: `${category}/${id}.jpg`,
    thumbnailPath: `${category}/${id}.thumb.jpg`,
  }));
  const resolveImageUri = (path: string) => `file:///documents/images/${path}`;
  return { downloadImage, saveImage, resolveImageUri };
}

describe('migrateClosetOutfitFavourites', () => {
  it('migrates a new favourite as source=closet-only, downloading and localizing its sketch', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    const item: SavedClosetOutfit = { id: 'outfit-1', formality: 'casual', outfit: baseOutfit(), savedAt: new Date(2024, 0, 1).toISOString() };

    const result = await migrateClosetOutfitFavourites([item], db, deps);

    expect(result.migrated).toBe(1);
    expect(deps.downloadImage).toHaveBeenCalledWith('https://example.com/tier-sketch/outfit-1.jpg');
    const stored = await getSavedOutfitById('outfit-1', db);
    expect(stored?.source).toBe('closet-only');
    expect((stored?.input as { formality: string }).formality).toBe('casual');
    expect((stored?.recommendation as ClosetGeneratedOutfit).sketchImageUrl).toBe('file:///documents/images/tier-sketch/outfit-1.jpg');
  });

  it('is idempotent and never re-downloads an already-migrated favourite', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    const item: SavedClosetOutfit = { id: 'outfit-1', formality: 'casual', outfit: baseOutfit(), savedAt: new Date().toISOString() };

    await migrateClosetOutfitFavourites([item], db, deps);
    const second = await migrateClosetOutfitFavourites([item], db, deps);

    expect(second.alreadyPresent).toBe(1);
    expect(deps.downloadImage).toHaveBeenCalledTimes(1);
  });

  it('skips the download when the sketch has no usable (already-local or missing) URL', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    const item: SavedClosetOutfit = { id: 'outfit-2', formality: 'casual', outfit: baseOutfit({ id: 'outfit-2', sketchImageUrl: null }), savedAt: new Date().toISOString() };

    const result = await migrateClosetOutfitFavourites([item], db, deps);
    expect(result.migrated).toBe(1);
    expect(deps.downloadImage).not.toHaveBeenCalled();
  });
});

describe('migrateClosetOutfitWeekPlan', () => {
  it('migrates a new day assignment as source=closet-only, downloading and localizing its sketch', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    const item: ClosetWeekPlanItem = { dayKey: '2026-01-01', dayLabel: 'Thu', formality: 'casual', outfit: baseOutfit(), assignedAt: new Date().toISOString() };

    const result = await migrateClosetOutfitWeekPlan([item], db, deps);

    expect(result.migrated).toBe(1);
    const stored = await getWeekPlanItemByDayKey('2026-01-01', db);
    expect(stored?.source).toBe('closet-only');
    expect((stored?.recommendation as ClosetGeneratedOutfit).sketchImageUrl).toBe('file:///documents/images/tier-sketch/outfit-1.jpg');
  });

  it('never replaces a day already occupied locally', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    const item: ClosetWeekPlanItem = { dayKey: '2026-01-01', dayLabel: 'Thu', formality: 'casual', outfit: baseOutfit(), assignedAt: new Date().toISOString() };

    await migrateClosetOutfitWeekPlan([item], db, deps);
    const second = await migrateClosetOutfitWeekPlan([item], db, deps);
    expect(second.alreadyPresent).toBe(1);
    expect(deps.downloadImage).toHaveBeenCalledTimes(1);
  });
});

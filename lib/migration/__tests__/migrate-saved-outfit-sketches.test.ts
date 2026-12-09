import { describe, it, expect, vi } from 'vitest';
import { createTestDb, type TestDb } from '../../db/__tests__/test-db';
import { migrateSavedOutfitSketches } from '../migrate-saved-outfit-sketches';
import { getSavedOutfitById, upsertSavedOutfit } from '../../db/repositories/saved-outfits.repository';
import { getWeekPlanItemByDayKey, upsertWeekPlanItemForDay } from '../../db/repositories/week-plan-items.repository';
import type {
  DownloadAuthenticatedImage,
  DownloadImage,
  SaveImage,
} from '../migrate-closet-items';

const API_BASE_URL = 'https://api.example.com';

function baseRecommendation(overrides: Record<string, unknown> = {}) {
  return {
    tier: 'casual',
    title: 'Weekend Look',
    sketchStatus: 'ready',
    sketchImageUrl: `${API_BASE_URL}/outfits/req-1/sketch/casual`,
    ...overrides,
  };
}

async function seedSavedOutfit(
  db: TestDb,
  overrides: { id?: string; requestId?: string; source?: string; recommendation?: Record<string, unknown> } = {},
) {
  const id = overrides.id ?? 'req-1:casual';
  await upsertSavedOutfit(
    {
      id,
      requestId: overrides.requestId ?? 'req-1',
      source: overrides.source ?? 'create-a-look',
      input: { anchorItems: [] },
      recommendation: baseRecommendation(overrides.recommendation),
      savedAt: new Date(2026, 0, 1),
      deletedAt: null,
    },
    db,
  );
  return id;
}

async function seedWeekPlanItem(
  db: TestDb,
  overrides: { id?: string; dayKey?: string; requestId?: string; recommendation?: Record<string, unknown> } = {},
) {
  const dayKey = overrides.dayKey ?? '2026-12-10';
  await upsertWeekPlanItemForDay(
    {
      id: overrides.id ?? 'week-row-1',
      dayKey,
      dayLabel: 'Thu',
      source: 'create-a-look',
      requestId: overrides.requestId ?? 'req-1',
      input: { anchorItems: [] },
      recommendation: baseRecommendation(overrides.recommendation),
      assignedAt: new Date(2026, 0, 1),
      deletedAt: null,
    },
    db,
  );
  return dayKey;
}

function fakeDeps() {
  const downloadImage = vi.fn<DownloadImage>(async (url: string) => ({
    bytes: new TextEncoder().encode(`bytes-for-${url}`),
    mimeType: 'image/jpeg',
  }));
  const downloadAuthenticatedImage = vi.fn<DownloadAuthenticatedImage>(async (url: string) => ({
    status: 'ok' as const,
    bytes: new TextEncoder().encode(`bytes-for-${url}`),
    mimeType: 'image/jpeg',
  }));
  const saveImage = vi.fn<SaveImage>(async (category, id) => ({
    imagePath: `${category}/${id}.jpg`,
    thumbnailPath: `${category}/${id}.thumb.jpg`,
  }));
  const resolveImageUri = (path: string) => `file:///documents/images/${path}`;
  const getAuthToken = vi.fn<() => string | null>(() => 'session-token-123');
  return { downloadImage, downloadAuthenticatedImage, saveImage, resolveImageUri, getAuthToken, apiBaseUrl: API_BASE_URL };
}

describe('migrateSavedOutfitSketches', () => {
  it('migrates a saved-outfit row with a backend URL, downloading it authenticated and rewriting it local', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    const id = await seedSavedOutfit(db);

    const result = await migrateSavedOutfitSketches(db, deps);

    expect(result.migrated).toBe(1);
    expect(deps.downloadAuthenticatedImage).toHaveBeenCalledWith(
      `${API_BASE_URL}/outfits/req-1/sketch/casual`,
      'session-token-123',
    );
    expect(deps.downloadImage).not.toHaveBeenCalled();
    expect(deps.saveImage).toHaveBeenCalledWith(
      'tier-sketch',
      id,
      expect.any(Uint8Array),
      'image/jpeg',
    );
    const stored = await getSavedOutfitById(id, db);
    const rec = stored?.recommendation as Record<string, unknown>;
    expect(rec.sketchImageUrl).toBe('file:///documents/images/tier-sketch/req-1:casual.jpg');
    expect(rec.sketchImagePath).toBe('tier-sketch/req-1:casual.jpg');
    expect(rec.sketchStatus).toBe('ready');
  });

  it('migrates a week-plan row, saving under requestId-tier and preserving the row id', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    const dayKey = await seedWeekPlanItem(db);

    const result = await migrateSavedOutfitSketches(db, deps);

    expect(result.migrated).toBe(1);
    expect(deps.saveImage).toHaveBeenCalledWith('tier-sketch', 'req-1-casual', expect.any(Uint8Array), 'image/jpeg');
    const stored = await getWeekPlanItemByDayKey(dayKey, db);
    expect(stored?.id).toBe('week-row-1');
    const rec = stored?.recommendation as Record<string, unknown>;
    expect(rec.sketchImageUrl).toBe('file:///documents/images/tier-sketch/req-1-casual.jpg');
    expect(rec.sketchImagePath).toBe('tier-sketch/req-1-casual.jpg');
  });

  it('skips rows that are already local and never re-downloads them', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    await seedSavedOutfit(db, {
      recommendation: {
        sketchImageUrl: 'file:///documents/images/tier-sketch/req-1-casual-0.jpg',
        sketchImagePath: 'tier-sketch/req-1-casual-0.jpg',
      },
    });
    await seedSavedOutfit(db, {
      id: 'req-2:casual',
      requestId: 'req-2',
      recommendation: { sketchImagePath: 'tier-sketch/req-2-casual-0.jpg', sketchImageUrl: null },
    });

    const result = await migrateSavedOutfitSketches(db, deps);

    expect(result.alreadyPresent).toBe(2);
    expect(result.migrated).toBe(0);
    expect(deps.downloadAuthenticatedImage).not.toHaveBeenCalled();
    expect(deps.downloadImage).not.toHaveBeenCalled();

    const second = await migrateSavedOutfitSketches(db, deps);
    expect(second.alreadyPresent).toBe(2);
    expect(deps.downloadAuthenticatedImage).not.toHaveBeenCalled();
  });

  it('is idempotent: a migrated row is already-present on the second run', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    await seedSavedOutfit(db);

    await migrateSavedOutfitSketches(db, deps);
    const second = await migrateSavedOutfitSketches(db, deps);

    expect(second.alreadyPresent).toBe(1);
    expect(second.migrated).toBe(0);
    expect(deps.downloadAuthenticatedImage).toHaveBeenCalledTimes(1);
  });

  it('marks a 404 row as failed sketch and rewrites it, without saving an image', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    deps.downloadAuthenticatedImage.mockImplementation(async () => ({ status: 'not-found' as const }));
    const id = await seedSavedOutfit(db);

    const result = await migrateSavedOutfitSketches(db, deps);

    expect(result.failed).toBe(1);
    expect(result.outcomes[0]?.status).toBe('failed');
    expect(deps.saveImage).not.toHaveBeenCalled();
    const stored = await getSavedOutfitById(id, db);
    const rec = stored?.recommendation as Record<string, unknown>;
    expect(rec.sketchStatus).toBe('failed');
    expect(rec.sketchErrorMessage).toMatch(/no longer available/);
  });

  it('leaves a row untouched when the download fails transiently, and records it failed-to-download', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    deps.downloadAuthenticatedImage.mockImplementation(async () => ({ status: 'failed' as const, reason: 'backend answered HTTP 503' }));
    const id = await seedSavedOutfit(db);

    const result = await migrateSavedOutfitSketches(db, deps);

    expect(result.failed).toBe(1);
    expect(result.outcomes[0]?.status).toBe('failed');
    expect(deps.saveImage).not.toHaveBeenCalled();
    const stored = await getSavedOutfitById(id, db);
    const rec = stored?.recommendation as Record<string, unknown>;
    expect(rec.sketchStatus).toBe('ready');
    expect(rec.sketchImageUrl).toBe(`${API_BASE_URL}/outfits/req-1/sketch/casual`);
    expect(rec.sketchImagePath).toBeUndefined();
  });

  it('leaves a row untouched and records it skipped when there is no session token', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    deps.getAuthToken.mockImplementation(() => null);
    const id = await seedSavedOutfit(db);

    const result = await migrateSavedOutfitSketches(db, deps);

    expect(result.skipped).toBe(1);
    expect(result.failed).toBe(0);
    expect(result.outcomes[0]?.status).toBe('skipped');
    expect(deps.downloadAuthenticatedImage).not.toHaveBeenCalled();
    expect(deps.saveImage).not.toHaveBeenCalled();
    const stored = await getSavedOutfitById(id, db);
    expect((stored?.recommendation as Record<string, unknown>).sketchImageUrl).toBe(
      `${API_BASE_URL}/outfits/req-1/sketch/casual`,
    );
  });

  it('uses the plain download for a non-backend https URL', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    const id = await seedSavedOutfit(db, {
      recommendation: { sketchImageUrl: 'https://cdn.example.org/sketches/req-1.jpg' },
    });

    const result = await migrateSavedOutfitSketches(db, deps);

    expect(result.migrated).toBe(1);
    expect(deps.downloadImage).toHaveBeenCalledWith('https://cdn.example.org/sketches/req-1.jpg');
    expect(deps.downloadAuthenticatedImage).not.toHaveBeenCalled();
    const stored = await getSavedOutfitById(id, db);
    expect((stored?.recommendation as Record<string, unknown>).sketchImagePath).toBe('tier-sketch/req-1:casual.jpg');
  });

  it('produces no outcome for a pending row with no sketch to fetch', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    await seedSavedOutfit(db, {
      recommendation: { sketchStatus: 'pending', sketchImageUrl: null },
    });

    const result = await migrateSavedOutfitSketches(db, deps);

    expect(result).toEqual({ outcomes: [], migrated: 0, alreadyPresent: 0, skipped: 0, failed: 0 });
    expect(deps.downloadAuthenticatedImage).not.toHaveBeenCalled();
  });

  it('records a ready row with no URL as failed and leaves it untouched', async () => {
    const db: TestDb = createTestDb();
    const deps = fakeDeps();
    await seedSavedOutfit(db, { recommendation: { sketchImageUrl: null } });

    const result = await migrateSavedOutfitSketches(db, deps);

    expect(result.failed).toBe(1);
    expect(deps.downloadAuthenticatedImage).not.toHaveBeenCalled();
    expect(deps.saveImage).not.toHaveBeenCalled();
  });
});

import { describe, expect, it, vi, beforeEach } from 'vitest';

import { createTestDb, type TestDb } from '@/lib/db/__tests__/test-db';
import {
  createPendingTrendSketch,
  findTrendSketchByKey,
  updateTrendSketch,
} from '@/lib/db/repositories/trend-sketches.repository';
import { ensureSketchesForFreshProfileLocally } from '../trend-sketch-service';
import type { TrendSketchInput } from '@/domain/ai-prompts/trend-sketch.prompts';

// ── What this file is ───────────────────────────────────────────────────────
//
// R4-W: pins the stuck-row fix in ensureSketchesForFreshProfileLocally —
// a trend row stuck at 'pending' (app killed mid-generation) or 'failed'
// is regenerated instead of skipped, while a 'ready' row is still reused
// untouched. Runs against a real migrated SQLite engine (test-db.ts) with
// the image client mocked; the ensure call is fire-and-forget, so tests
// poll the row until it settles.

const generateImageMock = vi.hoisted(() => vi.fn());
const resolveModelConfigMock = vi.hoisted(() => vi.fn());
const saveImageBase64Mock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/ai/openai-client', () => ({
  openAiClient: { generateImage: generateImageMock },
}));

vi.mock('@/lib/ai/model-config', () => ({
  resolveModelConfig: resolveModelConfigMock,
}));

vi.mock('@/lib/images/local-image-store', () => ({
  saveImageBase64: saveImageBase64Mock,
  imageUriFor: (path: string) => `file://${path}`,
}));

const TREND: TrendSketchInput = {
  name: 'Oversized Blazer',
  summary: 'Relaxed tailoring with strong shoulders.',
  formality: 'smart-casual',
  garmentCategories: ['Blazer'],
  silhouettes: ['Oversized'],
  colours: ['Navy'],
  materialsOrTextures: ['Wool'],
  footwear: ['Loafers'],
  accessories: [],
};

async function waitForRowReady(db: TestDb, name: string, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const row = await findTrendSketchByKey('menswear', name, db);
    if (row?.status === 'ready') return;
    if (Date.now() > deadline) throw new Error(`timed out waiting for trend sketch "${name}" to become ready (last status: ${row?.status})`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 100));
}

beforeEach(() => {
  generateImageMock.mockReset();
  generateImageMock.mockResolvedValue({ base64: 'aGVsbG8=', mimeType: 'image/jpeg' });
  resolveModelConfigMock.mockReset();
  resolveModelConfigMock.mockResolvedValue({
    garmentSketchModel: 'gpt-image-2.6-flare',
    garmentSketchQuality: 'medium',
    outfitSketchModel: 'gpt-image-2.6-sunburst',
    outfitSketchQuality: 'high',
    textModel: 'gpt-4o-mini',
    imageModelFallbacks: ['gpt-image-2.6-flare'],
  });
  saveImageBase64Mock.mockReset();
  saveImageBase64Mock.mockResolvedValue({
    imagePath: 'trend-sketch/x.jpg',
    thumbnailPath: 'trend-sketch/x-thumb.jpg',
    mimeType: 'image/jpeg',
  });
});

describe('ensureSketchesForFreshProfileLocally — stuck-row regeneration', () => {
  it('regenerates a row stuck at failed', async () => {
    const db: TestDb = createTestDb();
    await createPendingTrendSketch('row-failed', 'menswear', TREND, db);
    await updateTrendSketch('row-failed', { status: 'failed', errorMessage: 'boom' }, db);

    ensureSketchesForFreshProfileLocally('menswear', [TREND], db);
    await waitForRowReady(db, TREND.name);

    expect(generateImageMock).toHaveBeenCalledTimes(1);
    const row = await findTrendSketchByKey('menswear', TREND.name, db);
    expect(row?.status).toBe('ready');
    expect(row?.imagePath).toBe('trend-sketch/x.jpg');
  });

  it('regenerates a row stuck at pending (app killed mid-generation)', async () => {
    const db: TestDb = createTestDb();
    await createPendingTrendSketch('row-pending', 'menswear', TREND, db);
    // Still 'pending' — no update call, exactly the orphaned state a kill leaves behind.

    ensureSketchesForFreshProfileLocally('menswear', [TREND], db);
    await waitForRowReady(db, TREND.name);

    expect(generateImageMock).toHaveBeenCalledTimes(1);
    const row = await findTrendSketchByKey('menswear', TREND.name, db);
    expect(row?.status).toBe('ready');
  });

  it('reuses a ready row without regenerating it', async () => {
    const db: TestDb = createTestDb();
    await createPendingTrendSketch('row-ready', 'menswear', TREND, db);
    await updateTrendSketch('row-ready', { status: 'ready', imagePath: 'trend-sketch/existing.jpg' }, db);

    ensureSketchesForFreshProfileLocally('menswear', [TREND], db);
    await flush();

    expect(generateImageMock).not.toHaveBeenCalled();
    const row = await findTrendSketchByKey('menswear', TREND.name, db);
    expect(row?.status).toBe('ready');
    expect(row?.imagePath).toBe('trend-sketch/existing.jpg');
  });
});

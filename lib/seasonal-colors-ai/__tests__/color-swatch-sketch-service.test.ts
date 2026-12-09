import { describe, expect, it, vi, beforeEach } from 'vitest';

import { createTestDb, type TestDb } from '@/lib/db/__tests__/test-db';
import {
  createPendingColorSwatchSketch,
  findColorSwatchSketchByKey,
  updateColorSwatchSketch,
} from '@/lib/db/repositories/color-swatch-sketches.repository';
import { ensureSketchesForFreshPaletteLocally } from '../color-swatch-sketch-service';
import type { ColorSwatchSketchInput } from '@/domain/ai-prompts/color-swatch-sketch.prompts';

// ── What this file is ───────────────────────────────────────────────────────
//
// R4-W: pins the stuck-row fix in ensureSketchesForFreshPaletteLocally —
// mirrors lib/seasonal-trends-ai/__tests__/trend-sketch-service.test.ts:
// a colour row stuck at 'pending' or 'failed' is regenerated instead of
// skipped, while a 'ready' row is still reused untouched. Real migrated
// SQLite engine (test-db.ts), image client mocked; the ensure call is
// fire-and-forget, so tests poll the row until it settles.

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

const COLOR: ColorSwatchSketchInput = {
  name: 'Deep Navy',
  hex: '#1B2A4A',
  description: 'A dark, saturated navy.',
};

async function waitForRowReady(db: TestDb, name: string, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const row = await findColorSwatchSketchByKey('menswear', name, db);
    if (row?.status === 'ready') return;
    if (Date.now() > deadline) throw new Error(`timed out waiting for color swatch sketch "${name}" to become ready (last status: ${row?.status})`);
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
    imagePath: 'color-swatch/x.jpg',
    thumbnailPath: 'color-swatch/x-thumb.jpg',
    mimeType: 'image/jpeg',
  });
});

describe('ensureSketchesForFreshPaletteLocally — stuck-row regeneration', () => {
  it('regenerates a row stuck at failed', async () => {
    const db: TestDb = createTestDb();
    await createPendingColorSwatchSketch('row-failed', 'menswear', COLOR, db);
    await updateColorSwatchSketch('row-failed', { status: 'failed', errorMessage: 'boom' }, db);

    ensureSketchesForFreshPaletteLocally('menswear', [COLOR], db);
    await waitForRowReady(db, COLOR.name);

    expect(generateImageMock).toHaveBeenCalledTimes(1);
    const row = await findColorSwatchSketchByKey('menswear', COLOR.name, db);
    expect(row?.status).toBe('ready');
    expect(row?.imagePath).toBe('color-swatch/x.jpg');
  });

  it('regenerates a row stuck at pending (app killed mid-generation)', async () => {
    const db: TestDb = createTestDb();
    await createPendingColorSwatchSketch('row-pending', 'menswear', COLOR, db);

    ensureSketchesForFreshPaletteLocally('menswear', [COLOR], db);
    await waitForRowReady(db, COLOR.name);

    expect(generateImageMock).toHaveBeenCalledTimes(1);
    const row = await findColorSwatchSketchByKey('menswear', COLOR.name, db);
    expect(row?.status).toBe('ready');
  });

  it('reuses a ready row without regenerating it', async () => {
    const db: TestDb = createTestDb();
    await createPendingColorSwatchSketch('row-ready', 'menswear', COLOR, db);
    await updateColorSwatchSketch('row-ready', { status: 'ready', imagePath: 'color-swatch/existing.jpg' }, db);

    ensureSketchesForFreshPaletteLocally('menswear', [COLOR], db);
    await flush();

    expect(generateImageMock).not.toHaveBeenCalled();
    const row = await findColorSwatchSketchByKey('menswear', COLOR.name, db);
    expect(row?.status).toBe('ready');
    expect(row?.imagePath).toBe('color-swatch/existing.jpg');
  });
});

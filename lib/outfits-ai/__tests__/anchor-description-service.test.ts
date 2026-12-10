import { describe, expect, it, vi, beforeEach } from 'vitest';

import {
  resolveAnchorDescriptionForSketchCached,
  clearAnchorDescriptionCache,
} from '../anchor-description-service';

// ── What this file is ───────────────────────────────────────────────────────
//
// Corrective Pass Phase 2 (P1 decoupling): proves the anchor description
// is resolved once per brief and reused across variant slots and tier
// regenerations — one vision call per brief, not one per slot — while a
// different brief still pays for its own description.

const createStructuredResponseMock = vi.hoisted(() => vi.fn());
const resolveModelConfigMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/ai/openai-client', () => ({
  openAiClient: { createStructuredResponse: createStructuredResponseMock },
}));

vi.mock('@/lib/ai/model-config', () => ({
  resolveModelConfig: resolveModelConfigMock,
}));

function outfit(requestId: string) {
  return {
    input: {
      anchorItems: [{ description: 'Navy unstructured blazer', imagePath: 'anchor/blazer.jpg' }],
      anchorItemDescription: 'Navy unstructured blazer',
      anchorImagePath: 'anchor/blazer.jpg',
      photoPending: false,
      selectedTiers: ['smart-casual' as const],
    },
  };
}

const resolveImage = () => 'data:image/jpeg;base64,AAAA';

beforeEach(() => {
  clearAnchorDescriptionCache();
  createStructuredResponseMock.mockReset();
  resolveModelConfigMock.mockReset();
  resolveModelConfigMock.mockResolvedValue({ textModel: 'gpt-4o-mini' });
  createStructuredResponseMock.mockResolvedValue({
    description: 'Navy single-breasted unstructured blazer, notch lapels',
    antiDrift: 'not double-breasted',
    colorMetadata: { dominantColorName: 'navy', dominantHex: '#1F2A44' },
  });
});

describe('resolveAnchorDescriptionForSketchCached', () => {
  it('describes the anchor once and reuses it for the same brief (variant slots)', async () => {
    const first = await resolveAnchorDescriptionForSketchCached('req-1', outfit('req-1'), resolveImage);
    const second = await resolveAnchorDescriptionForSketchCached('req-1', outfit('req-1'), resolveImage);

    expect(createStructuredResponseMock).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
    expect(first.description).toContain('Navy single-breasted');
  });

  it('variant slot ids share the brief cache entry via their base requestId', async () => {
    // Slot 1 (req-1) and slot 2 (req-1-v2) are the same brief — the
    // identical anchor must not be re-described for look 2.
    const { baseRequestIdForAnchorCache } = await import('../anchor-description-service');
    expect(baseRequestIdForAnchorCache('req-1-v2')).toBe('req-1');

    await resolveAnchorDescriptionForSketchCached(baseRequestIdForAnchorCache('req-1'), outfit('req-1'), resolveImage);
    await resolveAnchorDescriptionForSketchCached(baseRequestIdForAnchorCache('req-1-v2'), outfit('req-1-v2'), resolveImage);
    expect(createStructuredResponseMock).toHaveBeenCalledTimes(1);
  });

  it('a different brief pays for its own description', async () => {
    await resolveAnchorDescriptionForSketchCached('req-1', outfit('req-1'), resolveImage);
    await resolveAnchorDescriptionForSketchCached('req-2', outfit('req-2'), resolveImage);
    expect(createStructuredResponseMock).toHaveBeenCalledTimes(2);
  });

  it('concurrent callers for the same brief share one in-flight vision call', async () => {
    let resolveVision!: (value: unknown) => void;
    createStructuredResponseMock.mockImplementationOnce(
      () => new Promise((resolve) => { resolveVision = resolve; }),
    );
    const first = resolveAnchorDescriptionForSketchCached('req-1', outfit('req-1'), resolveImage);
    const second = resolveAnchorDescriptionForSketchCached('req-1', outfit('req-1'), resolveImage);
    // The vision call itself is async (model config resolves first), so
    // let the mock's promise executor run before resolving it.
    await new Promise((resolve) => setTimeout(resolve, 0));
    resolveVision({
      description: 'Navy blazer',
      antiDrift: 'not double-breasted',
      colorMetadata: null,
    });
    await expect(first).resolves.toMatchObject({ description: 'Navy blazer' });
    await expect(second).resolves.toMatchObject({ description: 'Navy blazer' });
    expect(createStructuredResponseMock).toHaveBeenCalledTimes(1);
  });

  it('clearing the cache forces a fresh description on the next call', async () => {
    await resolveAnchorDescriptionForSketchCached('req-1', outfit('req-1'), resolveImage);
    clearAnchorDescriptionCache('req-1');
    await resolveAnchorDescriptionForSketchCached('req-1', outfit('req-1'), resolveImage);
    expect(createStructuredResponseMock).toHaveBeenCalledTimes(2);
  });
});

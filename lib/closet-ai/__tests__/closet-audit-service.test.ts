import { describe, expect, it, vi, beforeEach } from 'vitest';

import { analyzeClosetItemForAudit } from '../closet-audit-service';

// Item 2 P1 — the audit's vision call: one structured call per item,
// five audit fields only, never title/category. The OpenAI client and
// the image reader are mocked; the prompt/schema wiring is what's under
// test here (the domain validation of the returned values lives in
// domain/closet/__tests__/closet-audit.test.ts).

const { createStructuredResponseMock, localImageToDataUrlMock } = vi.hoisted(() => ({
  createStructuredResponseMock: vi.fn(),
  localImageToDataUrlMock: vi.fn(),
}));

vi.mock('@/lib/ai/openai-client', () => ({
  openAiClient: { createStructuredResponse: createStructuredResponseMock },
}));
vi.mock('../closet-ai-service', () => ({
  localImageToDataUrl: localImageToDataUrlMock,
}));

beforeEach(() => {
  vi.clearAllMocks();
  localImageToDataUrlMock.mockReturnValue('data:image/jpeg;base64,AAA');
  createStructuredResponseMock.mockResolvedValue({
    length: 'knee',
    structuredSubtype: 'overcoat',
    layeringRole: 'outer',
    closure: 'button',
    collar: 'notch-lapel',
    confidence: 92,
  });
});

describe('analyzeClosetItemForAudit', () => {
  it('returns the five audit fields + confidence from the vision response', async () => {
    const result = await analyzeClosetItemForAudit({
      imageUri: 'file:///closet-item-upload/item-1.jpg',
      title: 'Grey wool-blend overcoat',
      category: 'Coat',
    });
    expect(result).toEqual({
      length: 'knee',
      structuredSubtype: 'overcoat',
      layeringRole: 'outer',
      closure: 'button',
      collar: 'notch-lapel',
      confidence: 92,
    });
  });

  it('calls the audit schema (not the analyze schema) with the closet-audit feature tag', async () => {
    await analyzeClosetItemForAudit({
      imageUri: 'file:///closet-item-upload/item-1.jpg',
      title: 'Grey wool-blend overcoat',
      category: 'Coat',
    });
    const call = createStructuredResponseMock.mock.calls[0]?.[0];
    expect(call.jsonSchema.name).toBe('closet_item_audit');
    expect(call.feature).toBe('closet-audit');
    // The recorded title/category ride along as context — the model is
    // told not to change them, and the response has no fields for them.
    expect(call.userContent[1].text).toContain('Grey wool-blend overcoat');
    expect(call.userContent[1].text).toContain('Coat');
  });

  it('returns null when the item has no photo — the runner records that as skipped, not a failure', async () => {
    const result = await analyzeClosetItemForAudit({
      imageUri: null,
      title: 'Grey wool-blend overcoat',
      category: 'Coat',
    });
    expect(result).toBeNull();
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });

  it('returns null when the photo file can no longer be read', async () => {
    localImageToDataUrlMock.mockReturnValue(null);
    const result = await analyzeClosetItemForAudit({
      imageUri: 'file:///closet-item-upload/gone.jpg',
      title: 'Grey wool-blend overcoat',
      category: 'Coat',
    });
    expect(result).toBeNull();
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });

  it('normalizes missing fields to null', async () => {
    createStructuredResponseMock.mockResolvedValue({
      length: null,
      structuredSubtype: 'chelsea',
      layeringRole: undefined,
      closure: 'slip-on',
      collar: undefined,
      confidence: 88,
    });
    const result = await analyzeClosetItemForAudit({
      imageUri: 'file:///closet-item-upload/item-2.jpg',
      title: 'Brown suede Chelsea boots',
      category: 'Boots',
    });
    expect(result).toEqual({
      length: null,
      structuredSubtype: 'chelsea',
      layeringRole: null,
      closure: 'slip-on',
      collar: null,
      confidence: 88,
    });
  });
});

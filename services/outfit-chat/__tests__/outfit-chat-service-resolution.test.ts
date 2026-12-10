import { describe, expect, it, vi, beforeEach } from 'vitest';

const { canUseRealApiMock } = vi.hoisted(() => ({
  canUseRealApiMock: vi.fn(() => true),
}));

vi.mock('@/lib/api/api-client', () => ({ canUseRealApi: canUseRealApiMock }));

beforeEach(() => {
  vi.resetModules();
  canUseRealApiMock.mockReset();
});

describe('outfitChatService resolution (R4-A)', () => {
  // NOTE — why there is no "resolves to the local-first service" test
  // here: services/outfit-chat/index.ts loads the local-first module via
  // a runtime require('@/services/...') inside a try/catch (the standard
  // pattern all 17 services/*/index.ts files use, because a top-level
  // import of the expo-sqlite/expo-secure-store modules breaks vitest).
  // Under Vitest, require() is Node's native CJS loader: it cannot
  // resolve the '@/' alias and never goes through vi.mock, so it always
  // throws here and the resolver falls back to the API service — the same
  // limitation applies to every other index.ts, none of which has a
  // resolution test either. The local-first implementation itself is
  // covered by local-first-outfit-chat-service.test.ts; that index.ts
  // resolves to it in the real app is verified by pattern-conformance
  // with the 17 working services plus on-device verification (still owed
  // — see the R4-A report).
  it('resolves to the mock service when no API is configured', async () => {
    canUseRealApiMock.mockReturnValue(false);

    const { outfitChatService } = await import('../index');
    const result = await outfitChatService.askQuestion({ question: 'Does this work for dinner?' });

    expect(result.success).toBe(true);
    expect(result.data?.answer).toContain('Mock answer to:');
  });
});

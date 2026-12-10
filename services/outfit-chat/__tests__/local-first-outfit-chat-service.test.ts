import { describe, expect, it, vi, beforeEach } from 'vitest';

import { buildOutfitChatInstructions, buildOutfitChatUserPrompt } from '@/domain/ai-prompts/outfit-chat.prompts';
import { outfitChatJsonSchema, outfitChatModelSchema } from '@/domain/ai-prompts/outfit-chat.schemas';
import { AiRequestError } from '@/lib/ai/ai-request-error';
import type { OutfitChatMessage } from '@/types/api';

const { createStructuredResponseMock, getProfileMock } = vi.hoisted(() => ({
  createStructuredResponseMock: vi.fn(),
  getProfileMock: vi.fn(),
}));

vi.mock('@/lib/ai/openai-client', () => ({
  openAiClient: { createStructuredResponse: createStructuredResponseMock },
}));

// lib/db/client pulls in expo-sqlite and lib/ai/openai-client pulls in
// expo-secure-store (via api-key-store) — both break vitest's transform
// (same transitive-react-native Flow-syntax failure
// services/uploads/index.ts documents). Mocked here; the real modules only
// ever load in the Expo runtime.
vi.mock('@/lib/db/client', () => ({ db: {} }));

vi.mock('@/lib/db/repositories/profiles.repository', () => ({
  getProfile: getProfileMock,
}));

const { localFirstOutfitChatService, OUTFIT_CHAT_HISTORY_CAP } = await import('../local-first-outfit-chat-service');

const mockProfile = {
  gender: 'woman',
  heightCm: 168,
  weightKg: 60,
  fitPreference: 'tailored',
  stylePreference: 'minimal',
  budget: 'mid',
  hairColor: 'brown',
  skinTone: 'light',
  summerBottomPreference: 'prefer-trousers',
  bodyType: null,
  fitTendency: null,
  notes: null,
};

const baseRequest = {
  question: 'Does this work for dinner?',
  outfitTitle: 'Navy blazer look',
  tier: 'smart-casual',
  anchorItem: 'Navy unstructured blazer',
  keyPieces: ['White Oxford shirt', 'Charcoal trousers'],
  shoes: ['Brown leather loafers'],
  accessories: ['Leather belt'],
  fitNotes: ['Blazer runs slim'],
  whyItWorks: 'The navy/white contrast is clean.',
  stylingDirection: 'Keep it relaxed.',
};

beforeEach(() => {
  createStructuredResponseMock.mockReset();
  getProfileMock.mockReset();
  getProfileMock.mockResolvedValue(mockProfile);
  createStructuredResponseMock.mockResolvedValue({ answer: 'Wear the navy blazer.' });
});

describe('localFirstOutfitChatService.askQuestion (R4-A)', () => {
  it('calls createStructuredResponse once with the same inputs as the backend service', async () => {
    const history: OutfitChatMessage[] = [
      { role: 'user', content: 'What shoes go with this?' },
      { role: 'assistant', content: 'The brown loafers.' },
    ];

    const result = await localFirstOutfitChatService.askQuestion({ ...baseRequest, history });

    expect(getProfileMock).toHaveBeenCalledTimes(1);
    expect(createStructuredResponseMock).toHaveBeenCalledTimes(1);
    expect(createStructuredResponseMock).toHaveBeenCalledWith({
      schema: outfitChatModelSchema,
      jsonSchema: {
        name: 'outfit_chat_answer',
        description: 'A stylist\'s direct answer to a follow-up question about a specific recommended outfit.',
        schema: outfitChatJsonSchema,
      },
      instructions: buildOutfitChatInstructions(mockProfile.gender),
      userContent: [
        {
          type: 'input_text',
          text: buildOutfitChatUserPrompt({ profile: mockProfile, history, ...baseRequest }),
        },
      ],
      feature: 'outfit-chat',
    });
    expect(result).toEqual({ success: true, data: { answer: 'Wear the navy blazer.' }, error: null });
  });

  it('caps history at the 10 most recent turns', async () => {
    expect(OUTFIT_CHAT_HISTORY_CAP).toBe(10);

    const history: OutfitChatMessage[] = Array.from({ length: 12 }, (_, i) => ({
      role: (i % 2 === 0 ? 'user' : 'assistant') as OutfitChatMessage['role'],
      content: `turn ${i + 1}`,
    }));

    await localFirstOutfitChatService.askQuestion({ ...baseRequest, history });

    const sentText = createStructuredResponseMock.mock.calls[0][0].userContent[0].text as string;
    expect(sentText).toBe(
      buildOutfitChatUserPrompt({ profile: mockProfile, history: history.slice(-10), ...baseRequest }),
    );
    // Line-exact: 'turn 11'/'turn 12' contain 'turn 1'/'turn 2' as substrings.
    const lines = sentText.split('\n');
    expect(lines).not.toContain('User: turn 1');
    expect(lines).not.toContain('You: turn 2');
    expect(lines).toContain('User: turn 11');
    expect(lines).toContain('You: turn 12');
  });

  it('works with no saved profile', async () => {
    getProfileMock.mockResolvedValue(null);

    const result = await localFirstOutfitChatService.askQuestion({ question: 'Does this work?' });

    expect(createStructuredResponseMock).toHaveBeenCalledWith(
      expect.objectContaining({
        instructions: buildOutfitChatInstructions(undefined),
        userContent: [
          {
            type: 'input_text',
            text: buildOutfitChatUserPrompt({ profile: null, question: 'Does this work?' }),
          },
        ],
      }),
    );
    expect(result.success).toBe(true);
  });

  it('enforces the 500-character answer cap from the shared schema', () => {
    expect(outfitChatJsonSchema.properties.answer.maxLength).toBe(500);
    expect(outfitChatModelSchema.parse({ answer: 'x'.repeat(500) })).toEqual({ answer: 'x'.repeat(500) });
    expect(() => outfitChatModelSchema.parse({ answer: 'x'.repeat(501) })).toThrow();
    expect(() => outfitChatModelSchema.parse({ answer: '' })).toThrow();
  });

  it('returns the BYOK error (with its code) when the key is missing', async () => {
    createStructuredResponseMock.mockRejectedValue(
      new AiRequestError('OPENAI_API_KEY_MISSING', 'Add your OpenAI API key in Settings to use AI features.', false),
    );

    const result = await localFirstOutfitChatService.askQuestion({ question: 'Does this work?' });

    expect(result).toEqual({
      success: false,
      data: null,
      error: { code: 'OPENAI_API_KEY_MISSING', message: 'Add your OpenAI API key in Settings to use AI features.' },
    });
  });

  it('returns OUTFIT_CHAT_FAILED for unexpected errors', async () => {
    createStructuredResponseMock.mockRejectedValue(new Error('boom'));

    const result = await localFirstOutfitChatService.askQuestion({ question: 'Does this work?' });

    expect(result).toEqual({
      success: false,
      data: null,
      error: { code: 'OUTFIT_CHAT_FAILED', message: 'boom' },
    });
  });
});

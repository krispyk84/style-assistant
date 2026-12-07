import { describe, it, expect, vi, beforeEach } from 'vitest';

// Phase 01B — authorization regression tests for the ACTIVE outfit-chat
// path (re-audit defect D5).
//
// POST /outfit-chat is the one chat endpoint the local-first app still
// calls at runtime: outfit-chat has no local-first implementation, so
// services/outfit-chat/index.ts resolves straight to the API service.
// The route already requires auth; these tests cover the service resolving
// the profile from the authenticated user instead of a client-supplied
// profileId. Every test uses controlled fixture accounts/resources only —
// no real user data.

const profileFindById = vi.fn();
const profileFindByUserId = vi.fn();

vi.mock('../../profile/profile.repository.js', () => ({
  profileRepository: { findById: profileFindById, findByUserId: profileFindByUserId },
}));

const createStructuredResponse = vi.fn();

vi.mock('../../../ai/openai-client.js', () => ({
  openAiClient: { createStructuredResponse },
}));

const { outfitChatService } = await import('../outfit-chat.service.js');

const CALLER = 'user-caller';
const OTHER = 'user-other';

beforeEach(() => {
  profileFindById.mockReset();
  profileFindByUserId.mockReset();
  createStructuredResponse.mockReset();
  createStructuredResponse.mockResolvedValue({ answer: 'Wear the navy blazer.' });
  profileFindByUserId.mockResolvedValue({ id: 'profile-caller', gender: 'man' });
  profileFindById.mockResolvedValue({ id: 'profile-other', gender: 'woman' });
});

describe('outfitChatService.askQuestion — D5 profile resolution (active path)', () => {
  it('resolves the profile from the authenticated user when no profileId is sent', async () => {
    const result = await outfitChatService.askQuestion(
      { question: 'Does this work for dinner?' },
      CALLER,
    );

    expect(result.answer).toBe('Wear the navy blazer.');
    expect(profileFindByUserId).toHaveBeenCalledWith(CALLER);
    expect(profileFindById).not.toHaveBeenCalled();
  });

  it('ignores a client-supplied profileId and still resolves from the authenticated user', async () => {
    const result = await outfitChatService.askQuestion(
      // profile-other belongs to a different user; a caller passing it must
      // not pull that user's profile (gender, measurements, headshot) into
      // the AI prompt.
      { profileId: 'profile-other', question: 'Does this work for dinner?' },
      CALLER,
    );

    expect(result.answer).toBe('Wear the navy blazer.');
    expect(profileFindById).not.toHaveBeenCalled();
    expect(profileFindByUserId).toHaveBeenCalledWith(CALLER);
    expect(profileFindByUserId).not.toHaveBeenCalledWith(OTHER);
  });
});

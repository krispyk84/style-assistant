import { db } from '@/lib/db/client';
import { recordAiUsage } from '@/lib/ai/usage-tracker';
import {
  createHaircutSessionLocally,
  getHaircutSessionLocally,
  addMoreHaircutOptionsLocally,
  generateHaircutAngleShotsLocally,
  generateHaircutGuideLocally,
  saveHaircutSessionLocally,
  unsaveHaircutSessionLocally,
  listSavedHaircutSessionsLocally,
} from '@/lib/haircut-ai/haircut-generation-service';
import type { HaircutService } from '@/services/haircut/haircut-service';
import type { ApiResponse } from '@/types/api';

function ok<T>(data: T): ApiResponse<T> {
  return { success: true, data, error: null };
}

function fail<T>(code: string, error: unknown): ApiResponse<T> {
  return { success: false, data: null, error: { code, message: error instanceof Error ? error.message : 'Something went wrong.' } };
}

export const localFirstHaircutService: HaircutService = {
  async createSession(request) {
    try {
      return ok(await createHaircutSessionLocally(request, db, recordAiUsage));
    } catch (error) {
      return fail('HAIRCUT_CREATE_SESSION_FAILED', error);
    }
  },

  async getSession(sessionId) {
    try {
      return ok(await getHaircutSessionLocally(sessionId, db));
    } catch (error) {
      return fail('HAIRCUT_GET_SESSION_FAILED', error);
    }
  },

  async addMoreOptions(sessionId) {
    try {
      return ok(await addMoreHaircutOptionsLocally(sessionId, db, recordAiUsage));
    } catch (error) {
      return fail('HAIRCUT_ADD_MORE_FAILED', error);
    }
  },

  async generateAngleShots(sessionId, request) {
    try {
      return ok(await generateHaircutAngleShotsLocally(sessionId, request.optionId, db, recordAiUsage));
    } catch (error) {
      return fail('HAIRCUT_ANGLE_SHOTS_FAILED', error);
    }
  },

  async generateGuide(request) {
    try {
      return ok(await generateHaircutGuideLocally(request, recordAiUsage));
    } catch (error) {
      return fail('HAIRCUT_GUIDE_FAILED', error);
    }
  },

  async saveSession(sessionId, request) {
    try {
      return ok(await saveHaircutSessionLocally(sessionId, request, db));
    } catch (error) {
      return fail('HAIRCUT_SAVE_FAILED', error);
    }
  },

  async unsaveSession(sessionId) {
    try {
      return ok(await unsaveHaircutSessionLocally(sessionId, db));
    } catch (error) {
      return fail('HAIRCUT_UNSAVE_FAILED', error);
    }
  },

  async listSavedSessions() {
    try {
      return ok({ sessions: await listSavedHaircutSessionsLocally(db) });
    } catch (error) {
      return fail('HAIRCUT_LIST_SAVED_FAILED', error);
    }
  },
};

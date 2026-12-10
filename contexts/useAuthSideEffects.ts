import { useCallback } from 'react';
import type { Session } from '@supabase/supabase-js';

import { setApiAuthToken } from '@/lib/api/api-client';
import { logAuthEvent } from '@/lib/auth-event-log';
import { clearAllLocalUserData, syncUserDataOnSignIn } from '@/lib/user-data-sync';
import { setAnalyticsUserId } from '@/lib/analytics';
import { recordError, setCrashlyticsUserId } from '@/lib/crashlytics';

// Synthetic event emitted by useSupabaseAuth during getSession() hydration.
// Supabase's onAuthStateChange does not fire for the restored session on launch,
// so we need a distinct event name to trigger the same ID-setting side effects.
export const AUTH_EVENT_HYDRATED = 'HYDRATED' as const;

export type AuthEventCallback = (event: string, session: Session | null) => void;

/**
 * Returns a stable callback that fires all auth-driven side effects.
 * Called by useSupabaseAuth from within getSession() and onAuthStateChange —
 * both fire synchronously in the same execution context as the state updates,
 * preserving the original effect order.
 *
 * Effect matrix:
 *   setApiAuthToken        — every event (token sync + sign-out clear)
 *   setAnalyticsUserId     — HYDRATED and SIGNED_IN only
 *   setCrashlyticsUserId   — HYDRATED and SIGNED_IN only
 *   syncUserDataOnSignIn   — SIGNED_IN only (not on hydration); no longer
 *                            covers saved-outfits/week-plan/closet-outfit-*
 *                            (see below)
 *   clearAllLocalUserData  — SIGNED_OUT only
 *
 * Local-first migration: saved-outfits, week-plan, and both closet-outfit
 * favourites/week-plan domains now live entirely in lib/db (SQLite) --
 * this database IS the source of truth, so the reconcileSavedOutfits/
 * reconcileWeekPlan/reconcileClosetOutfitFavourites/reconcileClosetOutfitWeekPlan
 * calls that used to run here on every HYDRATED/SIGNED_IN (Phase 3A1-3A4's
 * version-aware CAS reconciliation against a remote Supabase/backend copy)
 * are gone -- there is no remote copy left for any of these four domains to
 * reconcile against. See lib/saved-outfits-storage.ts's header comment.
 */
export function useAuthSideEffects(): AuthEventCallback {
  return useCallback((event: string, session: Session | null) => {
    void logAuthEvent(event, session?.user?.id ?? null);

    // Keep the API client bearer token in sync with the current session.
    // Covers sign-in, sign-out, and automatic token refreshes.
    setApiAuthToken(session?.access_token ?? null);

    if (session?.user) {
      if (event === AUTH_EVENT_HYDRATED || event === 'SIGNED_IN') {
        setAnalyticsUserId(session.user.id);
        setCrashlyticsUserId(session.user.id);
      }
      if (event === 'SIGNED_IN') {
        // syncUserDataOnSignIn logs each entity's own result as it settles
        // (lib/user-data-sync.ts) — this catch is only a backstop in case
        // something throws before any per-entity logging happens.
        void syncUserDataOnSignIn(session.user.id).catch((error) =>
          logAuthEvent(`sync: unexpected top-level error — ${error instanceof Error ? error.message : String(error)}`, session.user.id),
        );
      }
    } else {
      if (event === 'SIGNED_OUT') {
        void clearAllLocalUserData().catch((error) => recordError(error, 'clear_all_local_user_data'));
      }
    }
  }, []);
}

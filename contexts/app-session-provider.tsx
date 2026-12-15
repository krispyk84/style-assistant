import { PropsWithChildren, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/contexts/auth-context';
import { resetSubjectBriefCache } from '@/lib/closet-ai/closet-outfit-sketch-service';
import { defaultProfile } from '@/lib/default-profile';
import { ensureSeasonalTrends } from '@/lib/seasonal-trends-ensure';
import { ensureClosetSketchReconciliation } from '@/lib/closet-sketch-reconcile';
import { ensureCareBatchesReconciliation } from '@/domain/care/care-batches-reconcile';
import { db } from '@/lib/db/client';
import { loadAppSettings } from '@/lib/app-settings-storage';
import type { Profile } from '@/types/profile';
import { profileService } from '@/services/profile';
import { AppSessionContext } from '@/contexts/app-session-context';

const APP_RELAUNCH_RESET_MS = 1000 * 60 * 10; // 10 minutes
const ONBOARDING_TEST_MODE = false;

// Local-first migration: profile now lives entirely in the on-device
// profiles table (lib/db/repositories/profiles.repository.ts) -- there is
// no remote copy left to reconcile against, so the old "cache locally in
// AsyncStorage, then refresh from the backend" two-step, the AppState-
// foreground staleness refresh, and the per-identity-change backend
// re-fetch are all gone. loadFromDevice is the one load path now, reused
// by initial hydration and by the sign-out/sign-in UX reset below (both
// just need to re-read the same on-device row, not pull anything remote).
export function AppSessionProvider({ children }: PropsWithChildren) {
  const { user, isAuthLoading } = useAuth();
  const [profile, setProfile] = useState(defaultProfile);
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [testModeActive, setTestModeActive] = useState(ONBOARDING_TEST_MODE);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [appInstanceKey, setAppInstanceKey] = useState(0);
  const lastBackgroundedAtRef = useRef<number | null>(null);
  // undefined = not yet initialized (auth still loading); null = signed out
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  // Project Rotation Package 5, Workstream G — fire-and-forget, never
  // throws (ensureCareBatchesReconciliation already swallows its own
  // errors; loadAppSettings itself never throws per its own try/catch).
  // Reads careServiceAutoAssumeReturn fresh on every call rather than
  // caching it, since this fires rarely (cold launch, resume) and a
  // stale cached preference is a worse failure mode than one extra
  // AsyncStorage read.
  const triggerCareBatchesReconciliation = useCallback(() => {
    void (async () => {
      const settings = await loadAppSettings();
      ensureCareBatchesReconciliation(db, { autoAssumeReturn: settings.careServiceAutoAssumeReturn });
    })();
  }, []);

  const loadFromDevice = useCallback(async () => {
    const response = await profileService.loadSession();
    if (!response.success) {
      setErrorMessage(response.error?.message ?? 'Failed to load profile.');
      return;
    }
    setErrorMessage(null);
    setProfile(response.data?.profile ?? defaultProfile);
    setHasCompletedOnboarding(response.data?.onboardingCompleted ?? false);
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function hydrate() {
      try {
        await loadFromDevice();
      } catch {
        if (!isMounted) return;
        setProfile(defaultProfile);
        setHasCompletedOnboarding(false);
        setErrorMessage('Failed to load profile.');
      } finally {
        if (isMounted) setIsHydrated(true);
      }
    }

    void hydrate();

    return () => {
      isMounted = false;
    };
  }, [loadFromDevice]);

  // Resets navigation after a long background — unrelated to profile
  // sourcing specifically, kept as its own general app-freshness policy
  // (other screens' own data, e.g. weather, can be stale after 10+ minutes
  // backgrounded even though profile itself never goes stale on-device).
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        lastBackgroundedAtRef.current = Date.now();
        return;
      }
      if (nextState !== 'active') return;

      const lastBackgroundedAt = lastBackgroundedAtRef.current;
      const elapsed = lastBackgroundedAt ? Date.now() - lastBackgroundedAt : 0;
      if (elapsed > APP_RELAUNCH_RESET_MS) {
        setAppInstanceKey((current) => current + 1);
      }

      // Project Rotation Package 5, Workstream G: app-resume reconciliation —
      // unconditional on every return to 'active' (not gated by the 10-minute
      // nav-reset threshold above), since even a short background could cross
      // a pickup/return date's own cutoff. ensureCareBatchesReconciliation's
      // in-flight guard makes this safe to also fire alongside the cold-start
      // effect's own call without double-running.
      triggerCareBatchesReconciliation();
    });

    return () => subscription.remove();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── React to user identity changes (sign-out / sign-in after sign-out) ───
  // The on-device profile itself is no longer account-scoped (one profile
  // per device), so this no longer re-fetches anything remote on sign-in —
  // it only re-reads the same local row, to restore the UI out of the
  // blanked sign-out state.
  useEffect(() => {
    // Skip until auth is fully restored — prevents the null→userId transition
    // from being misread as a post-sign-out sign-in.
    if (isAuthLoading) return;

    const currentUserId = user?.id ?? null;
    const prevUserId = prevUserIdRef.current;
    prevUserIdRef.current = currentUserId;

    // First auth resolution — hydrate() already handles the initial load
    if (prevUserId === undefined) return;
    // No change in identity
    if (currentUserId === prevUserId) return;

    if (!currentUserId) {
      // Signed out: blank the UI (the on-device profile itself is untouched).
      setProfile(defaultProfile);
      setHasCompletedOnboarding(false);
      setIsHydrated(false);
      setErrorMessage(null);
      return;
    }

    // Signed back in — restore the same on-device profile.
    void loadFromDevice().finally(() => setIsHydrated(true));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, isAuthLoading]);

  const saveProfile = useCallback(async (nextProfile: Profile, completeOnboarding?: boolean) => {
    const willCompleteOnboarding = completeOnboarding ?? hasCompletedOnboarding;
    setIsSaving(true);
    setErrorMessage(null);
    const response = await profileService.saveProfile({
      profile: nextProfile,
      onboardingCompleted: willCompleteOnboarding,
    });

    if (response.success && response.data) {
      setTestModeActive(false);
      setProfile(response.data.profile ?? defaultProfile);
      setHasCompletedOnboarding(response.data.onboardingCompleted);
      // The on-device closet-outfit sketch path caches the resolved
      // headshot/subject-brief for the app session's lifetime (see that
      // file's own header comment) — without this, a headshot or body-type
      // change wouldn't take effect in Build-from-closet illustrations
      // until the app was restarted. A real, previously-unwired gap (the
      // reset function existed but was never called anywhere).
      resetSubjectBriefCache();
      setIsSaving(false);
      return true;
    } else {
      setErrorMessage(response.error?.message ?? 'Failed to save profile.');
    }

    setIsSaving(false);
    return false;
  }, [hasCompletedOnboarding]);

  // Fires once per cold start (once the real profile has hydrated) and again
  // whenever the gender setting actually changes thereafter — matching the
  // seasonal-trends spec's "check on launch, and on fashion-gender change"
  // requirement in a single effect. Never blocks the UI; failures are swallowed
  // inside ensureSeasonalTrends so this can never surface an error to the user.
  // The stuck-closet-sketch reconciliation rides the same effect (same
  // cold-start hook, no second startup path): it is idempotent, so re-running
  // it on a gender change is a harmless no-op.
  useEffect(() => {
    if (!isHydrated) return;
    ensureSeasonalTrends(profile.gender);
    ensureClosetSketchReconciliation();
    // Project Rotation Package 5, Workstream G: cold-launch reconciliation.
    // Runs only after this provider has mounted and hydrated, which itself
    // only happens after app/_layout.tsx's migrations.success gate — never
    // before DB init/migration readiness.
    triggerCareBatchesReconciliation();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHydrated, profile.gender]);

  // Stable context value — only recreated when actual values change, preventing
  // broad consumer re-renders when unrelated session state updates.
  const contextValue = useMemo(() => ({
    appInstanceKey,
    hasCompletedOnboarding: testModeActive ? false : hasCompletedOnboarding,
    isHydrated,
    isSaving,
    profile,
    errorMessage,
    saveProfile,
  }), [appInstanceKey, hasCompletedOnboarding, isHydrated, isSaving, profile, errorMessage, saveProfile]);

  return (
    <AppSessionContext.Provider value={contextValue}>
      {children}
    </AppSessionContext.Provider>
  );
}

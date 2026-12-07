import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { appConfig } from '@/constants/config';
import {
  buildDiagnosticsText,
  getBuildInfo,
  probeBackendConnectivity,
  type BackendConnectivityStatus,
  type BuildInfo,
} from '@/lib/build-info';
import { generationArchitecture } from '@/services/outfits';

// Project Swiss, Phase 02 — Build Information (Settings). Owns the
// BuildInfo state for BuildInfoSection: static fields from getBuildInfo(),
// a backend connectivity probe, and the Copy diagnostics action.
//
// The probe runs once when Settings opens. It is a plain GET /health with
// a 5s timeout; the Render backend is currently SUSPENDED, so the honest
// live result is 'Unreachable' — reported as a status, never treated as
// an error to fix. Re-checking is a deliberate tap, not a poll.

export function useBuildInfo() {
  const [backendStatus, setBackendStatus] = useState<BackendConnectivityStatus>('not-checked');
  const [isCheckingConnectivity, setIsCheckingConnectivity] = useState(false);
  const [copyMessage, setCopyMessage] = useState<string | null>(null);

  const info: BuildInfo = getBuildInfo({
    generationArchitecture,
    platform: Platform.OS,
    backendStatus,
  });

  const checkConnectivity = useCallback(async () => {
    setIsCheckingConnectivity(true);
    try {
      setBackendStatus(await probeBackendConnectivity(appConfig.apiBaseUrl));
    } finally {
      setIsCheckingConnectivity(false);
    }
  }, []);

  useEffect(() => {
    void checkConnectivity();
  }, [checkConnectivity]);

  const copyDiagnostics = useCallback(async () => {
    try {
      await Clipboard.setStringAsync(buildDiagnosticsText(info));
      setCopyMessage('Copied.');
    } catch {
      setCopyMessage('Could not copy.');
    }
  }, [info]);

  return {
    info,
    isCheckingConnectivity,
    checkConnectivity,
    copyDiagnostics,
    copyMessage,
  };
}

import * as Clipboard from 'expo-clipboard';
import { useCallback, useState } from 'react';
import { Platform } from 'react-native';

import { buildDiagnosticsText, getBuildInfo, type BuildInfo } from '@/lib/build-info';
import { generationArchitecture } from '@/services/outfits';

// Project Swiss, Phase 02 — Build Information (Settings). Owns the
// BuildInfo state for BuildInfoSection: static fields from getBuildInfo()
// and the Copy diagnostics action. No backend connectivity probe — the
// backend has been fully retired (CLAUDE.md's "no server-side code"
// decision), not just deprioritized.

export function useBuildInfo() {
  const [copyMessage, setCopyMessage] = useState<string | null>(null);

  const info: BuildInfo = getBuildInfo({
    generationArchitecture,
    platform: Platform.OS,
  });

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
    copyDiagnostics,
    copyMessage,
  };
}

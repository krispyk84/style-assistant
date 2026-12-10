import { View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { PrimaryButton } from '@/components/ui/primary-button';
import { PropertyRow } from '@/components/ui/property-row';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { formatBuildDate } from '@/lib/build-info';
import { useBuildInfo } from './useBuildInfo';

// Project Swiss, Phase 02 — Build Information (Settings). A read-only
// provenance record: the exact build installed on this device. Added as
// one section; the rest of Settings is untouched.
//
// design-system + schema versions, generation architecture). Nothing here
// is a secret: Copy diagnostics copies only the allow-listed fields in
// buildDiagnosticsText() — no API key, token, URL, or email.
//
// Lives under components/, not app/(app)/ — Project Swiss, Phase 02B
// physical-device follow-up (Dec 2026): Expo Router evaluates every file
// in a route directory to build its route manifest, even one hidden from
// the tab bar via `href: null`. On a simulator dev-client build this file
// (via useBuildInfo's `expo-clipboard` import) threw "Cannot find native
// module 'ExpoClipboard'" at that eager, route-table-building eval time —
// real evidence that href:null suppression alone, used for this pair
// until now, doesn't fully remove a non-screen file's evaluation risk
// from the route graph. Moving it here is the underlying-architecture fix
// the nav-regression finding called for, not just hiding its tab icon.

export function BuildInfoSection() {
  const { theme } = useTheme();
  const { info, copyDiagnostics, copyMessage } = useBuildInfo();

  return (
    <View
      style={{
        backgroundColor: theme.colors.surface,
        borderColor: theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: 1,
        gap: spacing.md,
        padding: spacing.lg,
      }}>
      <View style={{ gap: spacing.xs }}>
        <AppText variant="itemTitle">Build Information</AppText>
        <AppText tone="muted">Identifies the exact build installed on this device.</AppText>
      </View>

      <View>
        <PropertyRow label="App version" value={`${info.appVersion} (build ${info.appBuild})`} />
        <PropertyRow
          label="Git revision"
          value={info.gitRevisionShort === 'unknown' ? undefined : info.gitRevisionShort}
          placeholder="Not recorded"
        />
        <PropertyRow
          label="Build date"
          value={info.buildDate === 'unknown' ? undefined : formatBuildDate(info.buildDate)}
          placeholder="Not recorded"
        />
        <PropertyRow label="Design system" value={info.designSystemVersion} />
        <PropertyRow label="Generation" value={info.generationArchitectureLabel} />
        <PropertyRow label="Data schema" value={String(info.schemaVersion)} last />
      </View>

      <PrimaryButton label="Copy diagnostics" onPress={() => void copyDiagnostics()} />
      {copyMessage ? (
        <AppText variant="metadata" tone="muted">
          {copyMessage}
        </AppText>
      ) : null}
    </View>
  );
}

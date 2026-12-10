import { View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { PrimaryButton } from '@/components/ui/primary-button';
import { PropertyRow } from '@/components/ui/property-row';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { BACKEND_STATUS_LABELS, formatBuildDate } from '@/lib/build-info';
import { useBuildInfo } from './useBuildInfo';

// Project Swiss, Phase 02 — Build Information (Settings). A read-only
// provenance record: the exact build installed on this device. Added as
// one section; the rest of Settings is untouched.
//
// Values come from lib/build-info.ts (prebuild-captured Git revision,
// design-system + schema versions, generation architecture, backend
// connectivity probe). Nothing here is a secret: Copy diagnostics copies
// only the allow-listed fields in buildDiagnosticsText() — no API key,
// token, URL, or email.

export function BuildInfoSection() {
  const { theme } = useTheme();
  const { info, isCheckingConnectivity, checkConnectivity, copyDiagnostics, copyMessage } =
    useBuildInfo();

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
        <PropertyRow label="Data schema" value={String(info.schemaVersion)} />
        <PropertyRow
          label="Backend"
          value={isCheckingConnectivity ? 'Checking…' : BACKEND_STATUS_LABELS[info.backendStatus]}
          last
        />
      </View>

      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <PrimaryButton
          variant="secondary"
          label={isCheckingConnectivity ? 'Checking' : 'Check connectivity'}
          loading={isCheckingConnectivity}
          onPress={() => void checkConnectivity()}
          containerStyle={{ flex: 1 }}
        />
        <PrimaryButton
          label="Copy diagnostics"
          onPress={() => void copyDiagnostics()}
          containerStyle={{ flex: 1 }}
        />
      </View>
      {copyMessage ? (
        <AppText variant="metadata" tone="muted">
          {copyMessage}
        </AppText>
      ) : null}
    </View>
  );
}

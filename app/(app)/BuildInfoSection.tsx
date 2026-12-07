import { View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PropertyRow } from '@/components/ui/property-row';
import { radius, spacing, typography } from '@/constants/theme';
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
        <AppText variant="sectionTitle">Build Information</AppText>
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
        <PressableScale
          disabled={isCheckingConnectivity}
          onPress={() => void checkConnectivity()}
          accessibilityRole="button"
          accessibilityLabel="Check backend connectivity"
          style={{
            alignItems: 'center',
            backgroundColor: theme.colors.subtleSurface,
            borderColor: theme.colors.border,
            borderRadius: radius.sm,
            borderWidth: 1,
            flex: 1,
            justifyContent: 'center',
            minHeight: 48,
            opacity: isCheckingConnectivity ? 0.6 : 1,
            paddingHorizontal: spacing.md,
          }}>
          <AppText style={typography.button}>
            {isCheckingConnectivity ? 'Checking…' : 'Check connectivity'}
          </AppText>
        </PressableScale>
        <PressableScale
          onPress={() => void copyDiagnostics()}
          accessibilityRole="button"
          accessibilityLabel="Copy diagnostics"
          style={{
            alignItems: 'center',
            backgroundColor: theme.colors.accent,
            borderRadius: radius.sm,
            flex: 1,
            justifyContent: 'center',
            minHeight: 48,
            paddingHorizontal: spacing.md,
          }}>
          <AppText
            style={{
              ...typography.button,
              color: theme.colors.inverseText,
            }}>
            Copy diagnostics
          </AppText>
        </PressableScale>
      </View>
      {copyMessage ? (
        <AppText tone="muted" style={{ fontSize: 12 }}>
          {copyMessage}
        </AppText>
      ) : null}
    </View>
  );
}

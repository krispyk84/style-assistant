import { Image } from 'expo-image';
import { TextInput, View } from 'react-native';

import { ImagePickerField } from '@/components/forms/image-picker-field';
import { AppIcon } from '@/components/ui/app-icon';
import { AppScreen } from '@/components/ui/app-screen';
import { AppText, textRoleStyle } from '@/components/ui/app-text';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { ScreenHeader } from '@/components/ui/screen-header';
import { fontFamilies, radius, spacing } from '@/constants/theme';
import type { AppTheme } from '@/constants/themes';
import { useTheme } from '@/contexts/theme-context';
import { getShareDiagnostics } from '@/lib/share-handoff';
import { STYLISTS, type StylistId } from '@/lib/stylists';
import type {
  ClosetFitCheckReasoning,
  ClosetFitCheckResponse,
  ClosetFitCheckScores,
  ClosetFitCheckVerdict,
} from '@/types/api';
import type { ClosetItem } from '@/types/closet';
import { useClosetFitCheck } from './useClosetFitCheck';

// The notes field's text — body role, applied to the bare TextInput.
const INPUT_TEXT = textRoleStyle('body');

// ── Verdict copy + colors ─────────────────────────────────────────────────────

const VERDICT_LABEL: Record<ClosetFitCheckVerdict, string> = {
  'strong-buy': 'Strong buy',
  'worth-considering': 'Worth considering',
  'only-if-you-love-it': 'Only if you love it',
  skip: 'Skip',
};

// A function of the active theme, not a module-level constant — the old
// VERDICT_TONE read the static light-only theme, so the verdict pill
// would have carried light values on a dark screen.
function verdictTone(theme: AppTheme, verdict: ClosetFitCheckVerdict): { bg: string; text: string } {
  return {
    'strong-buy': { bg: theme.colors.accent, text: theme.colors.inverseText },
    'worth-considering': { bg: theme.colors.card, text: theme.colors.text },
    'only-if-you-love-it': { bg: theme.colors.subtleSurface, text: theme.colors.text },
    skip: { bg: theme.colors.danger, text: theme.colors.onImageText },
  }[verdict];
}

// ── Dimension labels — order matters; matches the weights ordering ───────────

const DIMENSIONS: { key: keyof ClosetFitCheckScores; label: string; description: string }[] = [
  { key: 'profileFit', label: 'Profile fit', description: 'Suits your style, color, and aesthetic' },
  { key: 'utility', label: 'Utility', description: 'How many outfits you can build with it' },
  { key: 'redundancyComplementarity', label: 'Closet additivity', description: 'Adds vs duplicates what you own' },
  { key: 'stylistOpinion', label: 'Stylist opinion', description: 'Independent design judgment' },
  { key: 'trendiness', label: 'Trendiness', description: 'Cool, current, relevant right now' },
];

// ── Screen ────────────────────────────────────────────────────────────────────

export function ClosetFitCheckScreen() {
  const { theme } = useTheme();
  const hook = useClosetFitCheck();
  const canAnalyze = Boolean(hook.image.uploadedImage) && !hook.image.isUploading;

  if (hook.isAnalyzing) {
    return (
      <AppScreen>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <LoadingState label="Considering the possibilities." />
        </View>
      </AppScreen>
    );
  }

  if (hook.report) {
    return <ReportView report={hook.report} closetItems={hook.closetItems} onNewCheck={hook.reset} />;
  }

  return (
    <AppScreen scrollable avoidsKeyboard>
      <View style={{ gap: spacing.xl, paddingBottom: spacing.xl }}>
        <ScreenHeader title="Closet Fit Check" showBack />

        <View style={{ gap: spacing.xs }}>
          <AppText variant="pageTitle">Does this work in my closet?</AppText>
          <AppText tone="muted">
            Take a photo in store, pick from your library, or upload a screenshot. We&apos;ll check it honestly against your profile and your existing pieces.
          </AppText>
        </View>

        <ImagePickerField
          image={hook.image.image}
          isPicking={hook.image.isPicking || hook.image.isUploading}
          error={hook.image.error}
          statusMessage={
            hook.image.isUploading
              ? `Uploading ${Math.round(hook.image.uploadProgress * 100)}%`
              : hook.image.uploadedImage
                ? hook.image.uploadSuccessMessage ?? 'Upload complete.'
                : null
          }
          pickLabel={hook.image.isUploading ? `Uploading ${Math.round(hook.image.uploadProgress * 100)}%` : 'Choose from library'}
          futureCameraHint="Use the camera in store, or upload a screenshot from your library."
          onPick={() => {
            hook.clearReport();
            void hook.image.pickFromLibrary();
          }}
          onTakePhoto={() => {
            hook.clearReport();
            void hook.image.takePhoto();
          }}
          onRemove={() => {
            hook.image.removeImage();
            hook.clearReport();
          }}
        />

        <View style={{ gap: spacing.sm }}>
          <AppText variant="eyebrow" tone="muted">
            Notes (optional)
          </AppText>
          <TextInput
            multiline
            autoCapitalize="sentences"
            onChangeText={hook.setNotes}
            placeholder="Anything we should know? e.g. found at Aritzia for $250, or considering it for a wedding"
            placeholderTextColor={theme.colors.subtleText}
            maxLength={500}
            style={{
              ...INPUT_TEXT,
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: radius.lg,
              borderWidth: 1,
              color: theme.colors.text,
              minHeight: 84,
              paddingHorizontal: spacing.md,
              paddingTop: spacing.md,
              textAlignVertical: 'top',
            }}
            value={hook.notes}
          />
        </View>

        {hook.analysisError ? (
          <ErrorState title="We couldn't evaluate this piece" message={hook.analysisError} />
        ) : null}

        <PrimaryButton
          label={hook.image.isUploading ? 'Uploading' : 'Evaluate this piece'}
          loading={hook.image.isUploading}
          onPress={() => void hook.runAnalysis()}
          disabled={!canAnalyze}
        />

        <ShareDiagnosticsPanel />
      </View>
    </AppScreen>
  );
}

// Visible only when the user opens this screen WITHOUT a pending share, and
// only if the share-handoff system has any state worth showing (it'll be empty
// on fresh installs that never used share-to-app). Lets the user see at a
// glance whether the App Group bridge is reachable from the main app.

function ShareDiagnosticsPanel() {
  const { theme } = useTheme();
  const diag = getShareDiagnostics();
  const everScanned = diag.lastScan !== null || diag.lastUrlHandoff !== null || diag.lastIngest !== null;
  if (!everScanned) return null;
  return (
    <View
      style={{
        backgroundColor: theme.colors.subtleSurface,
        borderColor: theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: 1,
        gap: spacing.xs,
        padding: spacing.md,
      }}>
      <AppText variant="eyebrow" tone="muted">
        Share handoff
      </AppText>
      <AppText variant="secondaryBody" tone="muted">
        App Group: {diag.appGroupContainerResolved ? 'connected' : 'not reachable'}
        {diag.appGroupId ? ` (${diag.appGroupId})` : ''}
      </AppText>
      {diag.lastScan ? (
        <AppText variant="secondaryBody" tone="muted">
          Last scan: {diag.lastScan.candidatesFound} pending share
          {diag.lastScan.candidatesFound === 1 ? '' : 's'} found.
        </AppText>
      ) : null}
      {diag.lastIngest ? (
        <AppText variant="caption" tone="muted">
          Last ingest: {diag.lastIngest.shareId} → {diag.lastIngest.destExists ? 'file present' : 'FILE MISSING'}
        </AppText>
      ) : null}
      {diag.lastError ? (
        <AppText variant="caption" style={{ color: theme.colors.danger }}>
          {diag.lastError}
        </AppText>
      ) : null}
    </View>
  );
}

export { ClosetFitCheckScreen as default };

// ── Report view ──────────────────────────────────────────────────────────────

function ReportView({
  report,
  closetItems,
  onNewCheck,
}: {
  report: ClosetFitCheckResponse;
  closetItems: ClosetItem[];
  onNewCheck: () => void;
}) {
  const { theme } = useTheme();
  const tone = verdictTone(theme, report.verdict);
  const similar = report.similarClosetItemIds
    .map((id) => closetItems.find((item) => item.id === id))
    .filter((item): item is ClosetItem => !!item);

  return (
    <AppScreen scrollable avoidsKeyboard={false}>
      <View style={{ gap: spacing.xl, paddingBottom: spacing.xl }}>
        <ScreenHeader title="Closet Fit Check" showBack />

        {/* Hero image -- `contain`, not `cover`: a single item being
            evaluated, so cropping its edges to fill the box would hide
            real detail (same containment convention as
            ClosetItemSheetView's item image). */}
        <View
          style={{
            alignItems: 'center',
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.border,
            borderRadius: radius.lg,
            borderWidth: 1,
            overflow: 'hidden',
          }}>
          <Image
            contentFit="contain"
            source={{ uri: report.imageUrl }}
            style={{ aspectRatio: 3 / 4, width: '100%' }}
          />
        </View>

        {/* Item header */}
        <View style={{ gap: spacing.xs }}>
          <AppText variant="eyebrow" tone="muted">
            {report.item.category}
            {report.item.formality ? ` · ${report.item.formality}` : ''}
          </AppText>
          <AppText variant="pageTitle">{report.item.title}</AppText>
          {report.item.material || report.item.primaryColor ? (
            <AppText tone="muted">
              {[report.item.primaryColor, report.item.material].filter(Boolean).join(' · ')}
            </AppText>
          ) : null}
        </View>

        {/* Verdict card */}
        <View
          style={{
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: radius.lg,
            borderWidth: 1,
            gap: spacing.lg,
            padding: spacing.lg,
          }}>
          <View style={{ alignItems: 'center', gap: spacing.sm }}>
            <View
              style={{
                alignSelf: 'center',
                backgroundColor: tone.bg,
                borderRadius: radius.pill,
                paddingHorizontal: spacing.lg,
                paddingVertical: spacing.xs + 2,
              }}>
              <AppText
                variant="eyebrow"
                style={{
                  color: tone.text,
                }}>
                {VERDICT_LABEL[report.verdict]}
              </AppText>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
              <AppText style={{ fontSize: 56, fontFamily: fontFamilies.semibold, lineHeight: 64 }}>
                {report.overallScore}
              </AppText>
              <AppText variant="numeric" tone="muted"> / 100</AppText>
            </View>
            <AppText variant="secondaryBody" style={{ textAlign: 'center' }}>
              {report.summary}
            </AppText>
          </View>
        </View>

        {/* Five-dimension breakdown */}
        <View style={{ gap: spacing.md }}>
          <AppText variant="eyebrow" tone="muted">
            Breakdown
          </AppText>
          {DIMENSIONS.map(({ key, label, description }) => (
            <DimensionRow
              key={key}
              label={label}
              description={description}
              score={report.scores[key]}
              weight={report.weights[key]}
              reasoning={report.reasoning[key as keyof ClosetFitCheckReasoning]}
            />
          ))}
        </View>

        {/* Closet impact */}
        <Section title="Closet impact" body={report.closetImpact}>
          {similar.length > 0 ? (
            <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
              <AppText variant="eyebrow" tone="subtle">
                Similar to what you own
              </AppText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                {similar.map((item) => (
                  <SimilarItemChip key={item.id} item={item} />
                ))}
              </View>
            </View>
          ) : null}
        </Section>

        {/* Stylist take — two perspectives */}
        <View style={{ gap: spacing.md }}>
          <AppText variant="eyebrow" tone="muted">
            Stylist take
          </AppText>
          <StylistTakeCard stylistId="vittorio" body={report.stylistTake.vittorio} />
          <StylistTakeCard stylistId="alessandra" body={report.stylistTake.alessandra} />
        </View>

        {/* Actions */}
        <View style={{ gap: spacing.sm }}>
          <PrimaryButton label="Check another piece" onPress={onNewCheck} />
        </View>
      </View>
    </AppScreen>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function DimensionRow({
  label,
  description,
  score,
  weight,
  reasoning,
}: {
  label: string;
  description: string;
  score: number;
  weight: number;
  reasoning: string;
}) {
  const { theme } = useTheme();
  return (
    <View
      style={{
        backgroundColor: theme.colors.surface,
        borderColor: theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: 1,
        gap: spacing.sm,
        padding: spacing.md,
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.md }}>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="secondaryBody" style={{ fontFamily: theme.fonts.sansMedium }}>{label}</AppText>
          <AppText variant="caption" tone="muted">
            {description} · weight {Math.round(weight * 100)}%
          </AppText>
        </View>
        <AppText variant="numeric">{Math.round(score)}</AppText>
      </View>
      <View
        style={{
          backgroundColor: theme.colors.border,
          borderRadius: radius.pill,
          height: 5,
          overflow: 'hidden',
        }}>
        <View
          style={{
            backgroundColor: theme.colors.accent,
            borderRadius: radius.pill,
            height: '100%',
            width: `${Math.max(2, Math.min(100, score))}%`,
          }}
        />
      </View>
      <AppText variant="secondaryBody" tone="muted">{reasoning}</AppText>
    </View>
  );
}

function Section({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="eyebrow" tone="muted">
        {title}
      </AppText>
      <View
        style={{
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          borderRadius: radius.lg,
          borderWidth: 1,
          gap: spacing.sm,
          padding: spacing.md,
        }}>
        <AppText variant="secondaryBody">{body}</AppText>
        {children}
      </View>
    </View>
  );
}

function StylistTakeCard({ stylistId, body }: { stylistId: StylistId; body: string }) {
  const { theme } = useTheme();
  const stylist = STYLISTS.find((s) => s.id === stylistId);
  if (!stylist) return null;
  return (
    <View
      style={{
        backgroundColor: theme.colors.surface,
        borderColor: theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: 1,
        gap: spacing.sm,
        padding: spacing.md,
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View
          style={{
            borderColor: theme.colors.border,
            borderRadius: radius.pill,
            borderWidth: 1,
            height: 44,
            overflow: 'hidden',
            width: 44,
          }}>
          <Image
            contentFit="cover"
            contentPosition="top"
            source={stylist.image}
            style={{ height: '100%', width: '100%' }}
          />
        </View>
        <View style={{ gap: 1 }}>
          <AppText variant="secondaryBody" style={{ fontFamily: theme.fonts.sansMedium }}>{stylist.name}</AppText>
          <AppText variant="caption" tone="muted">{stylist.title}</AppText>
        </View>
      </View>
      <AppText variant="secondaryBody" style={{ fontFamily: fontFamilies.italic }}>
        &ldquo;{body}&rdquo;
      </AppText>
    </View>
  );
}

function SimilarItemChip({ item }: { item: ClosetItem }) {
  const { theme } = useTheme();
  const uri = item.sketchImageUrl ?? item.uploadedImageUrl ?? null;
  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: theme.colors.card,
        borderColor: theme.colors.border,
        borderRadius: radius.lg,
        borderWidth: 1,
        flexDirection: 'row',
        gap: spacing.sm,
        paddingHorizontal: spacing.sm,
        paddingVertical: spacing.xs,
      }}>
      <View
        style={{
          alignItems: 'center',
          backgroundColor: theme.colors.background,
          borderRadius: radius.md,
          height: 36,
          justifyContent: 'center',
          overflow: 'hidden',
          width: 36,
        }}>
        {uri ? (
          <Image contentFit="cover" source={{ uri }} style={{ height: '100%', width: '100%' }} />
        ) : (
          <AppIcon color={theme.colors.subtleText} name="shirt" size={14} />
        )}
      </View>
      <AppText variant="metadata" style={{ maxWidth: 140 }} numberOfLines={2}>
        {item.title}
      </AppText>
    </View>
  );
}

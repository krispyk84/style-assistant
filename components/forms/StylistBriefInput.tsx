import { TextInput, View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText, textRoleStyle } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useVoiceTranscription } from '@/hooks/use-voice-transcription';
import { trackAskStylistVoiceUsed } from '@/lib/analytics';
import type { Stylist } from '@/lib/stylists';

// The brief field's text — body role, applied to the bare TextInput.
const INPUT_TEXT = textRoleStyle('body');

type StylistBriefInputProps = {
  value: string;
  onChangeText: (text: string) => void;
  stylist: Stylist | null;
};

/**
 * "Tell your stylist" — the conversational flow's single free-text brief,
 * replacing the original form's Season/Style Keywords/Optional Items/
 * Additional Details/Occasion Formality fields entirely. Typing always
 * works; the mic button is an additional input METHOD, not a separate
 * workflow — a transcription failure only surfaces an inline error and
 * never disables the text field.
 */
export function StylistBriefInput({ value, onChangeText, stylist }: StylistBriefInputProps) {
  const { theme } = useTheme();

  // Shared by the manual mic-tap stop AND the 120s auto-stop (see
  // useVoiceTranscription's onAutoStop) — same append-or-replace rule either
  // way: an empty field is replaced, a non-empty one is appended to.
  function applyTranscript(transcript: string | null) {
    if (!transcript) return;
    if (stylist) trackAskStylistVoiceUsed({ stylist_id: stylist.id });
    onChangeText(value.trim() ? `${value.trim()} ${transcript}` : transcript);
  }

  const voice = useVoiceTranscription({ onAutoStop: applyTranscript });

  // #53c (Package 03): gender-neutral for every stylist — no pronoun at all,
  // so the same sentence is correct for Vittorio and Alessandra alike.
  const placeholder = buildStylistBriefPlaceholder(stylist?.name ?? null);

  async function handleMicPress() {
    if (voice.isRecording) {
      const transcript = await voice.stopRecordingAndTranscribe();
      applyTranscript(transcript);
      return;
    }
    voice.startRecording();
  }

  const micActive = voice.isRecording || voice.isTranscribing;

  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <AppText variant="sectionHeading">Your brief.</AppText>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={voice.isRecording ? 'Stop recording' : 'Speak your stylist brief'}
          disabled={voice.isTranscribing}
          onPress={() => void handleMicPress()}
          containerStyle={voice.isTranscribing ? { opacity: 0.6 } : undefined}
          style={{
            alignItems: 'center',
            backgroundColor: micActive ? theme.colors.accent : theme.colors.subtleSurface,
            borderRadius: radius.pill,
            flexDirection: 'row',
            gap: spacing.xs,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.xs,
          }}>
          <AppIcon color={micActive ? theme.colors.inverseText : theme.colors.text} name="mic" size={14} />
          <AppText variant="metadata" style={{ color: micActive ? theme.colors.inverseText : theme.colors.text }}>
            {voice.isTranscribing ? 'Transcribing...' : voice.isRecording ? 'Listening — tap to stop' : 'Speak'}
          </AppText>
        </PressableScale>
      </View>

      <TextInput
        multiline
        autoCapitalize="sentences"
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.subtleText}
        maxLength={1000}
        style={{
          ...INPUT_TEXT,
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          borderRadius: radius.lg,
          borderWidth: 1,
          color: theme.colors.text,
          minHeight: 120,
          paddingHorizontal: spacing.md,
          paddingTop: spacing.md,
          textAlignVertical: 'top',
        }}
        value={value}
      />

      {voice.permissionDenied ? (
        <AppText variant="metadata" style={{ color: theme.colors.danger }}>
          Vesture needs microphone access to record your brief. You can still type it above, or enable the microphone in Settings.
        </AppText>
      ) : voice.error ? (
        <AppText variant="metadata" style={{ color: theme.colors.danger }}>{voice.error}</AppText>
      ) : null}
    </View>
  );
}

/** The brief's placeholder — names the stylist, never a pronoun. */
export function buildStylistBriefPlaceholder(stylistName: string | null): string {
  return `Tell ${stylistName ?? 'your stylist'} what you're dressing for, the vibe you want and anything to avoid…`;
}

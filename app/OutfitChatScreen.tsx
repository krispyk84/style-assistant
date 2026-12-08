import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText, textRoleStyle } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { RemoteImagePanel } from '@/components/ui/remote-image-panel';
import { ScreenHeader } from '@/components/ui/screen-header';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { useImmersiveViewer } from '@/contexts/immersive-viewer-context';
import { outfitChatFlow } from '@/lib/outfit-chat-flow';
import { useOutfitChat } from './useOutfitChat';

// The composer field's text — body role, applied to the bare TextInput.
const INPUT_TEXT = textRoleStyle('body');

const SUGGESTED_QUESTIONS = [
  'What kind of tie works with this?',
  'Would a different shirt color work?',
  'Is this too casual for the occasion?',
];

export function OutfitChatScreen() {
  const { theme } = useTheme();
  const viewer = useImmersiveViewer();
  const { context, messages, isSending, errorMessage, sendQuestion } = useOutfitChat();
  const [draft, setDraft] = useState('');
  const scrollRef = useRef<ScrollView>(null);

  function handleSend() {
    const question = draft.trim();
    if (!question) return;
    setDraft('');
    void sendQuestion(question);
  }

  useEffect(() => {
    if (!messages.length && !isSending) return;
    const timeout = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(timeout);
  }, [messages, isSending]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={{ gap: spacing.lg, padding: spacing.lg }}
          showsVerticalScrollIndicator={false}>
          <ScreenHeader title="Ask About This Look" showBack />

          {context?.sketchImageUrl ? (
            <RemoteImagePanel
              uri={context.sketchImageUrl}
              aspectRatio={7 / 4}
              minHeight={200}
              resizeMode="cover"
              borderRadius={radius.lg}
              fallbackTitle="Outfit image unavailable"
              fallbackMessage="This outfit's sketch couldn't be loaded."
              imageAccessibilityLabel={context.outfitTitle ?? 'Outfit image'}
              onPressImage={() => {
                const imageUrl = context.sketchImageUrl;
                if (!imageUrl) return;
                // The viewer navigates to the chat-scoped details
                // destination (/outfit-chat-details) via detailHref — the
                // same context is stashed for that route to read
                // (lib/outfit-chat-flow's one-way handoff, mirroring how
                // this screen itself received it). CP01b: no more silent
                // dismiss for a chat outfit — "Outfit details" opens a
                // real destination. Never a second lightbox for this image.
                outfitChatFlow.setPendingDetailsContext(context);
                viewer.open({
                  looks: [
                    {
                      id: imageUrl,
                      imageUrl,
                      accessibilityLabel: context.outfitTitle ?? 'Outfit',
                      detail: {
                        title: context.outfitTitle ?? 'Outfit',
                        whyItWorks: context.whyItWorks,
                        stylingDirection: context.stylingDirection,
                        fitNotes: context.fitNotes,
                      },
                      detailHref: '/outfit-chat-details',
                    },
                  ],
                });
              }}
            />
          ) : null}

          {context?.outfitTitle ? <AppText variant="sectionHeading">{context.outfitTitle}</AppText> : null}

          <View style={{ gap: spacing.md }}>
            {messages.length === 0 ? (
              <View style={{ gap: spacing.sm }}>
                <AppText tone="muted">Ask anything about this outfit — swaps, alternatives, whether something works.</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <PressableScale
                      key={q}
                      onPress={() => void sendQuestion(q)}
                      style={{
                        backgroundColor: theme.colors.subtleSurface,
                        borderRadius: radius.pill,
                        paddingHorizontal: spacing.md,
                        paddingVertical: spacing.sm,
                      }}>
                      <AppText variant="label">{q}</AppText>
                    </PressableScale>
                  ))}
                </View>
              </View>
            ) : null}

            {messages.map((message, index) => (
              <View
                key={index}
                style={{
                  alignSelf: message.role === 'user' ? 'flex-end' : 'flex-start',
                  backgroundColor: message.role === 'user' ? theme.colors.text : theme.colors.subtleSurface,
                  borderRadius: radius.lg,
                  maxWidth: '85%',
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.sm + 2,
                }}>
                <AppText style={{ color: message.role === 'user' ? theme.colors.inverseText : theme.colors.text }}>
                  {message.content}
                </AppText>
              </View>
            ))}

            {isSending ? (
              <View style={{ alignSelf: 'flex-start', paddingVertical: spacing.sm }}>
                <VestureOrbit size="small" color={theme.colors.subtleText} accessibilityLabel="Waiting for a reply" />
              </View>
            ) : null}

            {errorMessage ? (
              <AppText variant="metadata" style={{ color: theme.colors.danger }}>{errorMessage}</AppText>
            ) : null}
          </View>
        </ScrollView>

        <View style={{
          alignItems: 'center',
          backgroundColor: theme.colors.background,
          borderTopColor: theme.colors.border,
          borderTopWidth: 1,
          flexDirection: 'row',
          gap: spacing.sm,
          paddingBottom: spacing.md,
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.sm,
        }}>
          <View style={{
            alignItems: 'center',
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: radius.pill,
            borderWidth: 1,
            flex: 1,
            flexDirection: 'row',
            gap: spacing.sm,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.xs,
          }}>
            <TextInput
              multiline
              onChangeText={setDraft}
              placeholder="Ask a question..."
              placeholderTextColor={theme.colors.subtleText}
              style={{ ...INPUT_TEXT, color: theme.colors.text, flex: 1, maxHeight: 100, paddingVertical: spacing.sm }}
              value={draft}
            />
            <PressableScale
              accessibilityLabel="Send question"
              accessibilityRole="button"
              disabled={!draft.trim() || isSending}
              hitSlop={4}
              onPress={handleSend}
              containerStyle={(!draft.trim() || isSending) ? { opacity: 0.5 } : undefined}
              style={{
                alignItems: 'center',
                backgroundColor: theme.colors.text,
                borderRadius: radius.pill,
                height: 36,
                justifyContent: 'center',
                width: 36,
              }}>
              <AppIcon color={theme.colors.inverseText} name="arrow-right" size={16} />
            </PressableScale>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

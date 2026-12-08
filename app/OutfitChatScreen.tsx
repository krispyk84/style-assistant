import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText, textRoleStyle } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { ScreenHeader } from '@/components/ui/screen-header';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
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
  const insets = useSafeAreaInsets();
  const { context, messages, isSending, errorMessage, sendQuestion } = useOutfitChat();
  const [draft, setDraft] = useState('');
  const [isImageExpanded, setIsImageExpanded] = useState(false);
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
            <PressableScale accessibilityLabel="View outfit image full screen" accessibilityRole="button" onPress={() => setIsImageExpanded(true)} style={{
              backgroundColor: theme.colors.card,
              borderRadius: radius.lg,
              height: 200,
              overflow: 'hidden',
            }}>
              <Image contentFit="cover" source={{ uri: context.sketchImageUrl }} style={{ height: '100%', width: '100%' }} />
              <View style={{
                alignItems: 'center',
                backgroundColor: theme.colors.imageScrim,
                borderRadius: radius.pill,
                bottom: spacing.sm,
                height: 32,
                justifyContent: 'center',
                position: 'absolute',
                right: spacing.sm,
                width: 32,
              }}>
                <AppIcon color={theme.colors.onImageText} name="add" size={16} />
              </View>
            </PressableScale>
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

      {context?.sketchImageUrl ? (
        <Modal animationType="fade" transparent visible={isImageExpanded} onRequestClose={() => setIsImageExpanded(false)}>
          <View style={{ backgroundColor: 'rgba(0,0,0,0.92)', flex: 1 }}>
            <PressableScale
              accessibilityLabel="Close"
              hitSlop={12}
              onPress={() => setIsImageExpanded(false)}
              style={{
                alignItems: 'center',
                backgroundColor: 'rgba(255,255,255,0.15)',
                borderRadius: radius.pill,
                height: 40,
                justifyContent: 'center',
                position: 'absolute',
                right: spacing.lg,
                top: insets.top + spacing.md,
                width: 40,
                zIndex: 1,
              }}>
              <AppIcon color={theme.colors.onImageText} name="close" size={20} />
            </PressableScale>
            <Image contentFit="contain" source={{ uri: context.sketchImageUrl }} style={{ flex: 1 }} />
          </View>
        </Modal>
      ) : null}
    </SafeAreaView>
  );
}

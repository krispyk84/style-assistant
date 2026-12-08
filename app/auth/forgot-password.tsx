import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { PrimaryButton } from '@/components/ui/primary-button';
import { TextInput } from '@/components/ui/text-input';
import { spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/contexts/theme-context';

export default function ForgotPasswordScreen() {
  const { theme } = useTheme();
  const { sendPasswordResetEmail } = useAuth();

  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  function validate(): boolean {
    const trimmed = email.trim();
    if (!trimmed) {
      setEmailError('Email is required.');
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setEmailError('Please enter a valid email address.');
      return false;
    }
    setEmailError(null);
    return true;
  }

  async function handleSubmit() {
    if (!validate()) return;

    setIsLoading(true);
    // sendPasswordResetEmail always returns { error: null } — we never reveal
    // whether the email exists in our system.
    await sendPasswordResetEmail(email.trim());
    setIsLoading(false);
    setSubmitted(true);
  }

  if (submitted) {
    return (
      <AppScreen scrollable avoidsKeyboard={false}>
        <View style={{ flex: 1, gap: spacing.xl, paddingTop: spacing.xl }}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="eyebrow">
              Email sent
            </AppText>
            <AppText variant="pageTitle">Check your{'\n'}inbox.</AppText>
          </View>
          <AppText tone="muted">
            If an account exists for that address, we&apos;ve sent a password reset link.
            The link expires after one hour.
          </AppText>
          <PrimaryButton
            label="Back to Sign In"
            onPress={() => router.replace('/auth/sign-in')}
          />
        </View>
      </AppScreen>
    );
  }

  return (
    <AppScreen scrollable avoidsKeyboard>
      <View style={{ gap: spacing.xl, paddingBottom: spacing.xl }}>

        {/* Header */}
        <View style={{ gap: spacing.xs, paddingTop: spacing.md }}>
          <AppText variant="eyebrow">
            Reset password
          </AppText>
          <AppText variant="pageTitle">Forgot your{'\n'}password?</AppText>
          <AppText tone="muted">
            Enter the email address associated with your account and we&apos;ll send you a reset link.
          </AppText>
        </View>

        {/* Form */}
        <TextInput
          label="Email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          textContentType="emailAddress"
          autoComplete="email"
          placeholder="you@example.com"
          returnKeyType="done"
          onSubmitEditing={handleSubmit}
          error={emailError ?? undefined}
        />

        {/* Submit */}
        <PrimaryButton
          label={isLoading ? 'Sending reset link' : 'Send Reset Link'}
          loading={isLoading}
          onPress={handleSubmit}
        />

        {/* Back */}
        <View style={{ alignItems: 'center' }}>
          <PressableScale
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Back to Sign In"
            hitSlop={8}>
            <AppText variant="secondaryBody" tone="muted">
              Back to{' '}
              <AppText variant="secondaryBody" style={{ color: theme.colors.accent }}>Sign In</AppText>
            </AppText>
          </PressableScale>
        </View>

      </View>
    </AppScreen>
  );
}

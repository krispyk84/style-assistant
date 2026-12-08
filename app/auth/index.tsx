import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AppScreen } from '@/components/ui/app-screen';
import { AppText } from '@/components/ui/app-text';
import { PrimaryButton } from '@/components/ui/primary-button';
import { Wordmark } from '@/components/ui/wordmark';
import { spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/contexts/theme-context';

export default function AuthWelcomeScreen() {
  const { theme } = useTheme();
  const { signInWithApple, signInWithGoogle } = useAuth();
  const [loadingProvider, setLoadingProvider] = useState<'apple' | 'google' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleApple() {
    setError(null);
    setLoadingProvider('apple');
    const { error: err } = await signInWithApple();
    setLoadingProvider(null);
    if (err) setError(err);
  }

  async function handleGoogle() {
    setError(null);
    setLoadingProvider('google');
    const { error: err } = await signInWithGoogle();
    setLoadingProvider(null);
    if (err) setError(err);
  }

  const isLoading = loadingProvider !== null;

  return (
    <AppScreen scrollable avoidsKeyboard={false}>
      <View style={{ flex: 1, gap: spacing.xl, paddingBottom: spacing.xl }}>

        {/* Brand header */}
        <View style={{ alignItems: 'center', gap: spacing.sm, paddingTop: 56 }}>
          <Wordmark size={32} />
          <AppText tone="muted" style={{ textAlign: 'center' }}>
            Personal style, intelligently arranged.
          </AppText>
        </View>

        {/* Social sign-in */}
        <View style={{ gap: spacing.sm }}>
          <PrimaryButton
            icon="apple"
            label="Continue with Apple"
            loading={loadingProvider === 'apple'}
            disabled={isLoading}
            onPress={handleApple}
          />
          <PrimaryButton
            variant="secondary"
            icon="google"
            label="Continue with Google"
            loading={loadingProvider === 'google'}
            disabled={isLoading}
            onPress={handleGoogle}
          />
        </View>

        {/* Divider */}
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1, height: 1, backgroundColor: theme.colors.border }} />
          <AppText variant="metadata" tone="subtle">or</AppText>
          <View style={{ flex: 1, height: 1, backgroundColor: theme.colors.border }} />
        </View>

        {/* Email options */}
        <View style={{ gap: spacing.sm }}>
          <PrimaryButton
            label="Create account with email"
            disabled={isLoading}
            onPress={() => router.push('/auth/sign-up')}
          />
          <PrimaryButton
            variant="secondary"
            label="Sign in with email"
            disabled={isLoading}
            onPress={() => router.push('/auth/sign-in')}
          />
        </View>

        {/* Error */}
        {error ? (
          <AppText variant="secondaryBody" style={{ color: theme.colors.danger, textAlign: 'center' }}>
            {error}
          </AppText>
        ) : null}

        {/* Footer */}
        <View style={{ flex: 1 }} />
        <AppText variant="metadata" tone="subtle" style={{ textAlign: 'center' }}>
          By continuing you agree to our Terms of Service and Privacy Policy.
        </AppText>
      </View>
    </AppScreen>
  );
}

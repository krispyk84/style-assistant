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

export default function SignUpScreen() {
  const { theme } = useTheme();
  const { signUpWithEmail } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string; confirm?: string; general?: string }>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  function validate(): boolean {
    const next: typeof errors = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      next.email = 'Email is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      next.email = 'Please enter a valid email address.';
    }

    if (!password) {
      next.password = 'Password is required.';
    } else if (password.length < 8) {
      next.password = 'Password must be at least 8 characters.';
    }

    if (!confirmPassword) {
      next.confirm = 'Please confirm your password.';
    } else if (password !== confirmPassword) {
      next.confirm = 'Passwords do not match.';
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit() {
    if (!validate()) return;

    setIsLoading(true);
    setErrors({});
    const { error } = await signUpWithEmail(email.trim(), password);
    setIsLoading(false);

    if (error) {
      setErrors({ general: error });
      return;
    }

    // Supabase sends a confirmation email by default.
    // Show a confirmation message instead of navigating immediately.
    setSuccessMessage(
      'Check your email for a confirmation link, then sign in.'
    );
  }

  if (successMessage) {
    return (
      <AppScreen scrollable avoidsKeyboard={false}>
        <View style={{ flex: 1, gap: spacing.xl, paddingTop: spacing.xl }}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="eyebrow">
              Almost there
            </AppText>
            <AppText variant="pageTitle">Check your{'\n'}inbox.</AppText>
          </View>
          <AppText tone="muted">
            {successMessage}
          </AppText>
          <PrimaryButton
            label="Go to Sign In"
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
            New account
          </AppText>
          <AppText variant="pageTitle">Create your{'\n'}account.</AppText>
          <AppText tone="muted">
            Your style data stays private and linked to your account.
          </AppText>
        </View>

        {/* Form */}
        <View style={{ gap: spacing.md }}>
          <TextInput
            label="Email"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            placeholder="you@example.com"
            returnKeyType="next"
            error={errors.email}
          />
          <TextInput
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            textContentType="newPassword"
            autoComplete="new-password"
            placeholder="Min. 8 characters"
            returnKeyType="next"
            error={errors.password}
          />
          <TextInput
            label="Confirm password"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry
            textContentType="newPassword"
            autoComplete="new-password"
            placeholder="Repeat your password"
            returnKeyType="done"
            onSubmitEditing={handleSubmit}
            error={errors.confirm}
          />
        </View>

        {/* General error */}
        {errors.general ? (
          <AppText variant="secondaryBody" style={{ color: theme.colors.danger }}>
            {errors.general}
          </AppText>
        ) : null}

        {/* Submit */}
        <PrimaryButton
          label={isLoading ? 'Creating account' : 'Create Account'}
          loading={isLoading}
          onPress={handleSubmit}
        />

        {/* Sign-in link */}
        <View style={{ alignItems: 'center' }}>
          <PressableScale
            onPress={() => router.replace('/auth/sign-in')}
            accessibilityRole="button"
            accessibilityLabel="Already have an account? Sign in"
            hitSlop={8}>
            <AppText variant="secondaryBody" tone="muted">
              Already have an account?{' '}
              <AppText variant="secondaryBody" style={{ color: theme.colors.accent }}>Sign in</AppText>
            </AppText>
          </PressableScale>
        </View>

      </View>
    </AppScreen>
  );
}

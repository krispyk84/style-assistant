import { useState } from 'react';
import { View } from 'react-native';

import { ProfileSummaryCard } from '@/components/cards/profile-summary-card';
import { ProfileForm } from '@/components/forms/profile-form';
import { AppScreen } from '@/components/ui/app-screen';
import { LoadingState } from '@/components/ui/loading-state';
import { PrimaryButton } from '@/components/ui/primary-button';
import { SectionHeader } from '@/components/ui/section-header';
import { spacing } from '@/constants/theme';
import { useAuth } from '@/contexts/auth-context';
import { useAppSession } from '@/hooks/use-app-session';

// Maps Supabase's auth provider id to a human-readable label.
const PROVIDER_LABELS: Record<string, string> = {
  apple: 'Apple',
  email: 'Email',
  google: 'Google',
};

function formatProvider(provider: string | undefined): string {
  if (!provider) return 'Email';
  return PROVIDER_LABELS[provider] ?? provider.charAt(0).toUpperCase() + provider.slice(1);
}

export default function ProfileScreen() {
  const { isHydrated, isSaving, profile, saveProfile } = useAppSession();
  const { user } = useAuth();
  const [isEditing, setIsEditing] = useState(false);

  if (!isHydrated) {
    return (
      <AppScreen backButton>
        <LoadingState label="Loading your profile." />
      </AppScreen>
    );
  }

  return (
    <AppScreen scrollable backButton avoidsKeyboard>
      <View style={{ gap: spacing.xl }}>
        <SectionHeader title="Profile" />
        {isEditing ? (
          <ProfileForm
            initialValue={profile}
            submitLabel="Save profile"
            disabled={isSaving}
            onSubmit={async (nextProfile) => {
              await saveProfile(nextProfile, true);
              setIsEditing(false);
            }}
          />
        ) : (
          <>
            <ProfileSummaryCard
              profile={profile}
              email={user?.email ?? 'Unknown'}
              signInMethod={formatProvider(user?.app_metadata.provider)}
            />
            <PrimaryButton
              label="Edit profile"
              onPress={() => setIsEditing(true)}
              variant="secondary"
              style={{ marginTop: spacing.sm }}
            />
          </>
        )}
      </View>
    </AppScreen>
  );
}

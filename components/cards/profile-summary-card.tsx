import { Image } from 'expo-image';
import { View } from 'react-native';

import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { Profile } from '@/types/profile';
import { AppText } from '@/components/ui/app-text';

type ProfileSummaryCardProps = {
  profile: Profile;
  email?: string;
  signInMethod?: string;
};

type SummaryRow = { label: string; value: string; noCapitalize?: boolean };

const rows = (profile: Profile): SummaryRow[] => [
  { label: 'Gender', value: profile.gender },
  { label: 'Height', value: `${Math.round(parseFloat(profile.heightCm) || 0)} cm` },
  { label: 'Weight', value: `${Math.round(parseFloat(profile.weightKg) || 0)} kg` },
  { label: 'Fit', value: profile.fitPreference },
  { label: 'Style', value: profile.stylePreference },
  { label: 'Budget', value: profile.budget },
  { label: 'Hair', value: profile.hairColor },
  { label: 'Skin tone', value: profile.skinTone },
];

// A plain, hairline-divided row list -- no surrounding card (DESIGN.md:
// "ordinary information sections: no surrounding container"). Account info
// (signed-in email/method) renders as the same kind of row as every profile
// field, so the view reads as one coherent list rather than two disconnected
// boxes.
export function ProfileSummaryCard({ profile, email, signInMethod }: ProfileSummaryCardProps) {
  const { theme } = useTheme();
  const allRows: SummaryRow[] = [
    ...(email ? [{ label: 'Signed in as', value: email, noCapitalize: true }] : []),
    ...(signInMethod ? [{ label: 'Sign-in method', value: signInMethod, noCapitalize: true }] : []),
    ...rows(profile),
  ];

  return (
    <View style={{ gap: spacing.lg }}>
      {profile.headshotImageUrl ? (
        <Image
          source={{ uri: profile.headshotImageUrl }}
          style={{ alignSelf: 'center', aspectRatio: 4 / 5, borderRadius: radius.md, width: '60%' }}
          contentFit="cover"
          contentPosition="top"
        />
      ) : null}
      <View>
        {allRows.map((row, index) => (
          <View
            key={row.label}
            style={{
              borderTopColor: theme.colors.border,
              borderTopWidth: index === 0 ? 0 : 1,
              flexDirection: 'row',
              justifyContent: 'space-between',
              gap: spacing.md,
              paddingVertical: spacing.sm,
            }}>
            <AppText tone="muted">{row.label}</AppText>
            <AppText
              numberOfLines={1}
              style={{
                flexShrink: 1,
                textAlign: 'right',
                textTransform: row.noCapitalize ? 'none' : 'capitalize',
              }}>
              {row.value.replaceAll('-', ' ')}
            </AppText>
          </View>
        ))}
      </View>
      {profile.notes ? (
        <View style={{ gap: spacing.xs }}>
          <AppText tone="muted">Notes</AppText>
          <AppText>{profile.notes}</AppText>
        </View>
      ) : null}
    </View>
  );
}

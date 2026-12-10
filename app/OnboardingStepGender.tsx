import { View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { SelectorCard } from '@/components/ui/selector-card';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import type { Profile } from '@/types/profile';
import { ALESSANDRA_IMAGE, VITTORIO_IMAGE } from './onboarding-assets';

type Props = {
  selected: Profile['gender'] | undefined;
  onSelect: (gender: Profile['gender']) => void;
};

export function OnboardingStepGender({ selected, onSelect }: Props) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: spacing.md, alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignSelf: 'stretch' }}>
        <SelectorCard
          label="Man"
          selected={selected === 'man'}
          onPress={() => onSelect('man')}
          image={VITTORIO_IMAGE}
          imageResizeMode="cover"
          thumbnailHeight={220}
        />
        <SelectorCard
          label="Woman"
          selected={selected === 'woman'}
          onPress={() => onSelect('woman')}
          image={ALESSANDRA_IMAGE}
          imageResizeMode="cover"
          thumbnailHeight={220}
        />
      </View>
      {/* One `link` role for both states, per the label-role rule: selection
          is signalled by colour, not a weight swap. */}
      <PressableScale
        scaleOnPress={false}
        accessibilityRole="button"
        accessibilityLabel="Non-Binary or Prefer Not to Say"
        accessibilityState={{ selected: selected === 'non-binary' }}
        onPress={() => onSelect('non-binary')}
        hitSlop={12}
        style={{ paddingVertical: spacing.xs }}>
        <AppText
          variant="link"
          style={{
            color: selected === 'non-binary' ? theme.colors.accent : theme.colors.subtleText,
          }}>
          Non-Binary / Prefer Not to Say
        </AppText>
      </PressableScale>
    </View>
  );
}

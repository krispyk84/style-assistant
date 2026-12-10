import { type ReactNode, useState } from 'react';
import { View } from 'react-native';

import { AppIcon } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { PressableScale } from '@/components/ui/pressable-scale';
import { radius, spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

type OutfitActionsAccordionProps = {
  children: ReactNode;
};

/**
 * Collapsed-by-default "Actions" section shared by every outfit card. Save
 * outfit and Add to week now live outside it, directly below the sketch,
 * always visible — same as Love/Hate. Everything else (Selfie Check, Second
 * Opinion, Ask Questions, Redo sketch) lives inside.
 */
export function OutfitActionsAccordion({ children }: OutfitActionsAccordionProps) {
  const { theme } = useTheme();
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <View style={{ gap: spacing.md }}>
      <PressableScale
        scaleOnPress={false}
        accessibilityRole="button"
        accessibilityState={{ expanded: isExpanded }}
        accessibilityLabel={isExpanded ? 'Collapse actions' : 'Expand actions'}
        onPress={() => setIsExpanded((v) => !v)}
        style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <AppText variant="eyebrow" tone="muted">Actions</AppText>
        <View
          style={{
            alignItems: 'center',
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: radius.pill,
            borderWidth: 1,
            height: 28,
            justifyContent: 'center',
            width: 28,
          }}>
          <AppIcon color={theme.colors.text} name={isExpanded ? 'chevron-up' : 'chevron-down'} size={14} />
        </View>
      </PressableScale>
      {isExpanded ? <View style={{ gap: spacing.sm }}>{children}</View> : null}
    </View>
  );
}

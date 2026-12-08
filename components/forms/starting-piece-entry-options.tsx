import { Pressable, View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/app-icon';
import { AppText } from '@/components/ui/app-text';
import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';

// ── The four Starting Pieces entry points ─────────────────────────────────────
// Shared between the empty capture state (shown inline) and the "Add piece"
// tile's menu (shown in a sheet) — one definition, two presentations, so the
// four entry points can never drift apart.

type Props = {
  onCloset: () => void;
  onCamera: () => void;
  onLibrary: () => void;
  onDescribe: () => void;
  /** Optional — "Help me choose" (a stylist picks a starting piece from the
      closet). Only offered when the closet is ready for it; omitted
      elsewhere, e.g. a fresh closet with too few pieces. */
  onHelpMeChoose?: () => void;
};

const ROWS: { key: string; label: string; icon: AppIconName }[] = [
  { key: 'closet', label: 'Closet', icon: 'shirt' },
  { key: 'camera', label: 'Camera', icon: 'camera' },
  { key: 'library', label: 'Library', icon: 'image' },
  { key: 'describe', label: 'Describe', icon: 'pencil' },
];

export function StartingPieceEntryOptions({ onCloset, onCamera, onLibrary, onDescribe, onHelpMeChoose }: Props) {
  const { theme } = useTheme();
  const handlers: Record<string, () => void> = { closet: onCloset, camera: onCamera, library: onLibrary, describe: onDescribe };
  const rows = onHelpMeChoose
    ? [...ROWS, { key: 'help-me-choose', label: 'Help me choose', icon: 'sparkles' as AppIconName }]
    : ROWS;
  if (onHelpMeChoose) handlers['help-me-choose'] = onHelpMeChoose;

  return (
    <View>
      {rows.map((row, index) => (
        <Pressable
          key={row.key}
          accessibilityRole="button"
          onPress={handlers[row.key]}
          style={({ pressed }) => [
            {
              alignItems: 'center',
              borderTopColor: theme.colors.border,
              borderTopWidth: index === 0 ? 0 : 1,
              flexDirection: 'row',
              gap: spacing.md,
              paddingVertical: spacing.md,
            },
            pressed ? { backgroundColor: theme.colors.subtleSurface } : null,
          ]}>
          <AppIcon color={theme.colors.text} name={row.icon} size={18} />
          <AppText>{row.label}</AppText>
        </Pressable>
      ))}
    </View>
  );
}

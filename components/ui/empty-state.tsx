import { Href } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { PrimaryButton } from '@/components/ui/primary-button';
import { spacing } from '@/constants/theme';

type EmptyStateProps = {
  title: string;
  message: string;
  actionLabel?: string;
  /** Navigate on press. */
  actionHref?: Href;
  /** Run a callback on press (used when there's no route to go to, e.g. retry). `actionHref` wins if both are passed. */
  onAction?: () => void;
  /** Extra fine print under the message (ErrorState's `failedDetail`). */
  children?: ReactNode;
  /** Rendered after the action — e.g. ErrorState's secondary navigation beneath its retry. */
  footer?: ReactNode;
  /** Device-QA hooks (testID only, no visual/behaviour change). */
  titleTestID?: string;
  actionTestID?: string;
};

/**
 * A plain editorial empty state — DESIGN.md → Motion, Loading & Progress →
 * Error and recovery ("state the situation plainly, offer the one obvious
 * next action") and Surfaces ("cards are not the default"). No bordered
 * card, no decorative illustration: a left-aligned `itemTitle`, a
 * `secondaryBody` message, and at most one action, all on the screen's own
 * content margin. Theme-aware through AppText/PrimaryButton.
 */
export function EmptyState({ title, message, actionLabel, actionHref, onAction, children, footer, titleTestID, actionTestID }: EmptyStateProps) {
  const hasAction = Boolean(actionLabel && (actionHref || onAction));

  return (
    <View style={{ alignItems: 'flex-start', paddingVertical: spacing.xl }}>
      <AppText variant="itemTitle" testID={titleTestID}>{title}</AppText>
      <AppText tone="muted" variant="secondaryBody" style={{ marginTop: spacing.xs }}>
        {message}
      </AppText>
      {children}
      {hasAction ? (
        <View style={{ alignSelf: 'stretch', marginTop: spacing.lg }}>
          <PrimaryButton href={actionHref} label={actionLabel!} onPress={actionHref ? undefined : onAction} testID={actionTestID} />
        </View>
      ) : null}
      {footer}
    </View>
  );
}

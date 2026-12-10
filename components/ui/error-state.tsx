import { Href } from 'expo-router';
import { View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { EmptyState } from '@/components/ui/empty-state';
import { PrimaryButton } from '@/components/ui/primary-button';
import { spacing } from '@/constants/theme';

type ErrorStateProps = {
  title: string;
  message: string;
  actionLabel?: string;
  actionHref?: Href;
  /** Offer a retry where retry is meaningful (DESIGN.md → Error and recovery). Rendered as the primary action; an `actionHref` alongside it becomes the secondary. */
  onRetry?: () => void;
  /** Defaults to "Try again". */
  retryLabel?: string;
  /** The real underlying reason, when one is available — shown as `metadata` fine print rather than hidden behind the generic message (GeneratedSketchPanel's `failedDetail` pattern). */
  failedDetail?: string | null;
};

/**
 * The failed-operation sibling of EmptyState: same plain editorial layout,
 * plus an optional retry and the real failure reason as fine print. All new
 * props are optional, so existing `title/message/actionLabel/actionHref`
 * call sites render as before (minus the old bordered card).
 */
export function ErrorState({
  title,
  message,
  actionLabel,
  actionHref,
  onRetry,
  retryLabel = 'Try again',
  failedDetail,
}: ErrorStateProps) {
  const detail = failedDetail?.trim() ? (
    <AppText tone="subtle" variant="metadata" style={{ marginTop: spacing.xs }}>
      {failedDetail.trim()}
    </AppText>
  ) : null;

  if (!onRetry) {
    return (
      <EmptyState actionHref={actionHref} actionLabel={actionLabel} message={message} title={title}>
        {detail}
      </EmptyState>
    );
  }

  return (
    <EmptyState
      actionLabel={retryLabel}
      footer={
        actionLabel && actionHref ? (
          <View style={{ alignSelf: 'stretch', marginTop: spacing.sm }}>
            <PrimaryButton href={actionHref} label={actionLabel} variant="secondary" />
          </View>
        ) : null
      }
      message={message}
      onAction={onRetry}
      title={title}>
      {detail}
    </EmptyState>
  );
}

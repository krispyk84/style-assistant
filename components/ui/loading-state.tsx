import { View } from 'react-native';

import { spacing } from '@/constants/theme';
import { AppText } from '@/components/ui/app-text';
import { VestureLinear } from '@/components/ui/vesture-linear';
import { VestureOrbit } from '@/components/ui/vesture-orbit';

type LoadingStateProps = {
  /** A concise, editorial, present-tense message ending in a period — e.g. "Creating your look." Never a rotating list of unrelated messages (DESIGN.md's loading-language rules) and never generic technical language ("Processing...", "Please wait..."). */
  label: string;
  /**
   * Real, already-known progress (e.g. "2 of 3 looks ready", "day 3 of 7") —
   * never a fabricated percentage. When provided, a VestureLinear fill
   * replaces the indeterminate Orbit.
   */
  progress?: { current: number; total: number };
};

/** General-purpose loading panel — "Standard Orbit + contextual message" per DESIGN.md's loading hierarchy. For image-led list/grid content (Closet, Lookbook), prefer `SkeletonBlock` instead; this component is for a blocking wait with no content shape to preserve yet. */
export function LoadingState({ label, progress }: LoadingStateProps) {
  return (
    <View style={{ alignItems: 'center', gap: spacing.lg, padding: spacing.xl }}>
      {progress ? (
        <View style={{ gap: spacing.sm, width: '100%' }}>
          <VestureLinear progress={progress.total > 0 ? progress.current / progress.total : 0} />
          <AppText variant="metadata" tone="subtle" style={{ textAlign: 'center' }}>
            {progress.current} of {progress.total} ready
          </AppText>
        </View>
      ) : (
        <VestureOrbit size="standard" />
      )}
      <AppText tone="muted" style={{ textAlign: 'center' }}>
        {label}
      </AppText>
    </View>
  );
}

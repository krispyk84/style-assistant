import { View } from 'react-native';

import { spacing } from '@/constants/theme';
import { useTheme } from '@/contexts/theme-context';
import { AppText } from '@/components/ui/app-text';
import { SartorialWit } from '@/components/ui/sartorial-wit';
import { VestureOrbit } from '@/components/ui/vesture-orbit';
import { useSartorialWit } from '@/hooks/use-sartorial-wit';

type GenerationLoaderProps = {
  /** Operational heading — the existing approved copy, e.g. "Curating your looks." */
  heading: string;
  /**
   * Real, state-driven status line, e.g. "Creating look 1 of 3." Only this
   * line may change outside the 7 s wit cadence, and only when the
   * underlying state actually changes.
   */
  status?: string;
};

/**
 * The ONE full-screen generation loader composition (DESIGN.md's
 * "Sartorial Wit" subsection). Shared by the two full-screen loader
 * branches — `GenerateOutfitsScreen`'s `stage === 'loading'` branch and
 * `MultiLookResults`' initial gate — so there is exactly ONE rotating
 * instance in the app. Composition, top to bottom: VestureOrbit (the
 * sole motion indicator), the operational heading, the real status line,
 * a hairline divider, then the rotating quotation + "Vesture — On
 * style." sign-off.
 *
 * The wit timer is owned by this component's lifetime via
 * `useSartorialWit`: when the P1 stage flips to
 * first-recommendation-ready the loader unmounts immediately — the
 * interval is cleared mid-quotation, with no minimum display duration.
 * Nothing here delays, replaces, or competes with the real status: the
 * Orbit is the only animation and the status line stays the accessible
 * content (the quotation is aria-hidden).
 *
 * Never mount a second rotator, never put wit in the generic
 * `LoadingState`, and never reuse this composition for a per-slot
 * loader — illustration placeholders take at most one STATIC quotation
 * (`GeneratedSketchPanel` large mode), no timer.
 */
export function GenerationLoader({ heading, status }: GenerationLoaderProps) {
  const { theme } = useTheme();
  const { entry, opacity } = useSartorialWit();
  return (
    <View style={{ alignItems: 'center', gap: spacing.xl }}>
      <VestureOrbit size="large" />
      <AppText variant="itemTitle" style={{ textAlign: 'center' }}>
        {heading}
      </AppText>
      {status ? (
        <AppText variant="metadata" tone="muted" style={{ textAlign: 'center' }}>
          {status}
        </AppText>
      ) : null}
      <View style={{ alignSelf: 'stretch', backgroundColor: theme.colors.border, height: 1 }} />
      <SartorialWit entry={entry} opacity={opacity} />
    </View>
  );
}

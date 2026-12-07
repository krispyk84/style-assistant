import type { ViewStyle } from 'react-native';

import { spacing } from '@/constants/theme';

// Pure style constants, deliberately split out of week-row-primitives.tsx
// (which also defines React components that import real `react-native`
// view/text primitives) so these can be imported and unit-tested without
// pulling in the whole React Native runtime.
//
// A real on-device report showed Week's day rows stacking vertically
// instead of forming a row per day, twice now, despite static review of
// both the pre-rebuild and already-rebuilt code finding no single,
// calculable defect in either. Rather than trust another static-only pass,
// this pass stops routing the row's layout-critical flex styles through
// PressableScale's `style` prop (which lands on an inner `Animated.View`
// carrying an interpolated opacity/transform — an unusual, harder-to-
// reason-about wrapper for a styles array that also has to carry
// structural layout). PressableScale here only ever receives the
// hairline-divider style; the actual three-column flex row is a separate,
// plain, non-animated `<View>` nested as PressableScale's single child —
// the simplest possible layout primitive, with nothing else plausibly
// interfering with it. `gap` is avoided throughout in favor of explicit
// `marginRight`/`marginBottom` on individual children, so a Yoga/`gap`
// support discrepancy is also ruled out as a variable, not just the
// flex-direction chain.
export const WEEK_DAY_ROW_STYLE: ViewStyle = {
  flexDirection: 'row',
  alignItems: 'center',
  width: '100%',
};

export const WEEK_CONTENT_COLUMN_STYLE: ViewStyle = {
  flex: 1,
  minWidth: 0,
  marginRight: spacing.md,
};

export const WEEK_TRAILING_COLUMN_STYLE: ViewStyle = {
  flexDirection: 'row',
  alignItems: 'center',
  flexShrink: 0,
};

export const WEEK_DATE_COLUMN_WRAPPER_STYLE: ViewStyle = {
  flexShrink: 0,
  marginRight: spacing.md,
};

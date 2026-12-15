import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useTheme } from '@/contexts/theme-context';
import {
  HERO_BOTTOM_SCRIM_HEIGHT,
  HERO_BOTTOM_SCRIM_STOPS,
  HERO_TOP_SCRIM_HEIGHT,
  HERO_TOP_SCRIM_STOPS,
  type ScrimStop,
} from '@/lib/home-hero-scrim';

// Home hero's graduated legibility scrim (Project Swiss Package 06, #1) —
// replaces the old flat full-frame `imageScrim` wash. Geometry and the
// readability guarantee live in lib/home-hero-scrim.ts (unit-tested); this
// only draws it. The functional gradient DESIGN.md permits ("a functional
// legibility scrim under text over imagery") — concentrated behind the
// overlay text and the position dots, leaving the figure itself untouched.
// Non-interactive: it never intercepts the carousel's swipe or tap.

function ScrimBand({ id, height, stops, edge }: { id: string; height: number; stops: readonly ScrimStop[]; edge: 'top' | 'bottom' }) {
  const { theme } = useTheme();
  // Offsets are authored from the inner edge (0) to the hero edge (1); the
  // SVG gradient runs top → bottom, so a top band reverses them.
  const svgStops = edge === 'bottom' ? stops : [...stops].reverse().map((stop) => ({ ...stop, offset: 1 - stop.offset }));
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, height, [edge]: 0 }}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            {svgStops.map((stop) => (
              <Stop key={stop.offset} offset={stop.offset} stopColor={theme.colors.heroScrimInk} stopOpacity={stop.opacity} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

export function HomeHeroScrim({ showTopBand }: { showTopBand: boolean }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
      {showTopBand ? <ScrimBand id="home-hero-scrim-top" edge="top" height={HERO_TOP_SCRIM_HEIGHT} stops={HERO_TOP_SCRIM_STOPS} /> : null}
      <ScrimBand id="home-hero-scrim-bottom" edge="bottom" height={HERO_BOTTOM_SCRIM_HEIGHT} stops={HERO_BOTTOM_SCRIM_STOPS} />
    </View>
  );
}

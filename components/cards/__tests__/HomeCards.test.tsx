// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// "Build around a piece" is the canonical user-facing name for Vesture's
// open-ended anchor flow, shown here as Home's placeholder hero CTA.
// HeroCardContent was split out of HomeScreen.tsx into
// components/cards/HomeCards.tsx specifically so this file can render the
// exact same card-content components production uses without also pulling
// in HomeScreen's `require('../../logo.png')`-style static asset imports and
// carousel/splash-overlay data-loading machinery, none of which survive a
// bare vitest/jsdom environment. This file (and HomeCards.tsx itself) must
// live under components/, not app/(app)/ — any .tsx file directly inside
// app/(app)/ is auto-registered as a tab route by Expo Router unless
// explicitly hidden in _layout.tsx, and a pure presentational component has
// no reason to be a route at all.
//
// "Build From My Closet" and "Ask a Stylist" moved into the global Create
// sheet (components/create/CreateSheet.tsx) and are no longer separate
// promotional cards here — see that component's own tests.

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as any}</div>,
  Pressable: (props: { children?: unknown; onPress?: () => void }) => (
    <button onClick={props.onPress}>{props.children as any}</button>
  ),
  StyleSheet: { absoluteFillObject: {} },
}));
vi.mock('expo-router', () => ({
  Link: (props: { children?: unknown }) => <>{props.children as any}</>,
}));
vi.mock('expo-image', () => ({ Image: () => <div data-testid="carousel-image" /> }));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: () => void; disabled?: boolean }) => (
    <button onClick={props.onPress} disabled={props.disabled}>{props.children as any}</button>
  ),
}));
vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => <>{props.children}</> }));
vi.mock('@/contexts/theme-context', () => ({ useTheme: () => ({ theme: { colors: {}, fonts: { sansMedium: 'System' } } }) }));

const { HomePlaceholderHeroContent, HomeOutfitHeroContent } = await import('@/components/cards/HomeCards');

function textOf(container: HTMLElement) {
  return (container.textContent ?? '').replace(/\s+/g, ' ').trim();
}

afterEach(() => {
  cleanup();
});

describe('Home — placeholder hero (no plan, no saved look clears the bar)', () => {
  it('renders the canonical "Build around a piece" headline', () => {
    const { container } = render(<HomePlaceholderHeroContent onPress={vi.fn()} />);
    expect(textOf(container)).toContain('Build around a piece');
  });

  it('renders the empty-state copy explaining why nothing is shown', () => {
    render(<HomePlaceholderHeroContent onPress={vi.fn()} />);
    expect(screen.getByText("Save a few favorite looks and I'll surface the best match for your day automatically.")).toBeTruthy();
  });

  it('tapping it fires onPress', () => {
    const onPress = vi.fn();
    const { container } = render(<HomePlaceholderHeroContent onPress={onPress} />);
    (container.querySelector('button') as HTMLButtonElement).click();
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('Home — outfit hero (planned / carousel state shows the real selected outfit)', () => {
  const outfitProps = {
    dateLabel: 'Monday, December 7',
    weatherLabel: '3°C · Partly cloudy',
    onWeatherPress: vi.fn(),
    title: 'Olive Knit & Wide-Leg Trouser',
    onWearThis: vi.fn(),
    onSecondaryAction: vi.fn(),
    secondaryActionLabel: "Change today's plan",
  };

  it("renders the outfit's actual title, not generic marketing copy", () => {
    const { container } = render(<HomeOutfitHeroContent {...outfitProps} />);
    expect(textOf(container)).toContain('Olive Knit & Wide-Leg Trouser');
    expect(textOf(container)).toContain('3°C · Partly cloudy');
  });

  // Project Swiss, Phase 02B physical-device follow-up (Dec 2026): the
  // styling-reasoning paragraph used to render inline here and read as an
  // "excessively long... styling paragraph" on a real device. It still
  // exists (whyItWorks), just one tap away in canonical Outfit Details —
  // this component no longer accepts or renders it at all.
  it('does not render styling reasoning inline — that lives in Outfit Details, one tap away', () => {
    const { container } = render(<HomeOutfitHeroContent {...outfitProps} />);
    expect(textOf(container)).not.toContain('Soft texture for a cool, overcast morning.');
  });

  it('"Wear this" and the secondary action fire their own distinct handlers', () => {
    const onWearThis = vi.fn();
    const onSecondaryAction = vi.fn();
    const { container } = render(<HomeOutfitHeroContent {...outfitProps} onWearThis={onWearThis} onSecondaryAction={onSecondaryAction} />);
    // buttons[0] is the date/weather row (opens the forecast, not under test here).
    const buttons = container.querySelectorAll('button');
    (buttons[1] as HTMLButtonElement).click();
    expect(onWearThis).toHaveBeenCalledTimes(1);
    expect(onSecondaryAction).not.toHaveBeenCalled();
    (buttons[2] as HTMLButtonElement).click();
    expect(onSecondaryAction).toHaveBeenCalledTimes(1);
  });

  // Project Swiss Package 06 (#5, #17, #16): the context line under the
  // title says why the look is here, any season conflict, and unmatched
  // essential pieces — rendered verbatim, omitted when empty.
  it('renders the context line under the title when provided', () => {
    const { container } = render(
      <HomeOutfitHeroContent {...outfitProps} contextLine="From your favourites · Styled for spring · No closet match for 1 piece" />,
    );
    expect(textOf(container)).toContain('From your favourites · Styled for spring · No closet match for 1 piece');
  });

  it('renders no context line (and no stray separator) when there is none', () => {
    const { container } = render(<HomeOutfitHeroContent {...outfitProps} contextLine={null} />);
    expect(textOf(container)).not.toContain('favourites');
    expect(textOf(container)).not.toContain('closet match');
  });

  it('omits the weather segment entirely when weather has not resolved', () => {
    const { container } = render(<HomeOutfitHeroContent {...outfitProps} weatherLabel={null} />);
    expect(textOf(container)).not.toContain('Partly cloudy');
    expect(textOf(container)).toContain('Monday, December 7');
  });
});

// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { LookRecommendation } from '@/types/look-request';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// Feature: outfit-card UX — Save outfit / Add to week only render when the
// caller actually provides a handler (a context with neither, e.g. Tier
// Detail's already-planned outfit, gets no row at all rather than
// permanently-disabled buttons), and every other action (Second opinion,
// Love/Hate, Review my outfit) is always visible — no collapsible accordion
// gates them anymore (DESIGN.md's "Canonical Outfit Details" — crisp,
// always-visible compact action bar instead of a hidden-by-default one).
// Mirrors MultiLookResults.characterization.test.tsx's established pattern
// for this codebase: react-native itself can't be imported under
// vitest/rolldown (Flow syntax), so it's mocked at the module boundary with
// real DOM semantics (Pressable -> a real <button>, clickable via
// fireEvent) rather than the pass-through-only mock MultiLookResults' test
// uses, since this file specifically needs to prove onPress wiring, not
// just prop shapes.

vi.mock('react-native', () => ({
  // testID/width forwarded so Package 06's #18 preview sizing is observable.
  View: (props: { children?: unknown; testID?: string; style?: { width?: string } }) => (
    <div data-testid={props.testID} data-width={props.style?.width}>{props.children as any}</div>
  ),
  Pressable: (props: { children?: unknown; onPress?: () => void; disabled?: boolean; accessibilityLabel?: string }) => (
    <button
      aria-label={props.accessibilityLabel}
      onClick={props.disabled ? undefined : props.onPress}
      disabled={props.disabled}>
      {props.children as any}
    </button>
  ),
  ActivityIndicator: () => <div data-testid="activity-indicator" />,
}));

// tone/colour forwarded so Package 06's #21 affordance (not muted) is observable.
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown; tone?: string; style?: { color?: string } }) => (
    <span data-tone={props.tone} data-color={props.style?.color}>{props.children as any}</span>
  ),
}));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
// PrimaryButton / PressableScale are mocked at the boundary (their own
// contract is pinned by components/ui/__tests__/primary-button.test.tsx
// and pressable-scale.test.tsx): the mock renders a real <button> so this
// file keeps proving onPress wiring and disabled state, not the
// primitives' internals.
vi.mock('@/components/ui/primary-button', () => ({
  PrimaryButton: (props: { label: string; onPress?: () => void; disabled?: boolean; loading?: boolean }) => (
    <button
      onClick={props.disabled || props.loading ? undefined : props.onPress}
      disabled={props.disabled || props.loading}>
      {props.label}
    </button>
  ),
}));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: () => void; disabled?: boolean; accessibilityLabel?: string }) => (
    <button
      aria-label={props.accessibilityLabel}
      onClick={props.disabled ? undefined : props.onPress}
      disabled={props.disabled}>
      {props.children as any}
    </button>
  ),
}));
vi.mock('@/components/generated/GeneratedSketchPanel', () => ({
  GeneratedSketchPanel: (props: { minHeight?: number }) => <div data-testid="sketch-panel" data-min-height={props.minHeight} />,
}));
vi.mock('@/components/cards/FragranceRecommendationCard', () => ({
  FragranceRecommendationCard: (props: { recommendations: { brand: string; name: string }[] }) => (
    <div data-testid="fragrance-card">
      {props.recommendations.map((r, i) => <div key={i}>{r.brand} — {r.name}</div>)}
    </div>
  ),
}));
vi.mock('@/components/closet/closet-item-sheet', () => ({ ClosetItemSheet: () => null }));
// PiecesGrid pulls in GarmentTile -> expo-image, whose real source (via
// expo-modules-core) this vitest setup has never transformed (every other
// expo-image consumer in this file is already mocked) -- mocked the same
// way GeneratedSketchPanel is above. StylistsNote has no native deps but is
// mocked too for a lighter, more targeted render tree.
vi.mock('@/components/outfit-anatomy/PiecesGrid', () => ({ PiecesGrid: () => <div data-testid="pieces-grid" /> }));
vi.mock('@/components/outfit-anatomy/StylistsNote', () => ({ StylistsNote: () => null }));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#000', border: '#ccc', inverseText: '#fff', mutedText: '#666',
        subtleSurface: '#eee', surface: '#fff', text: '#000',
      },
    },
  }),
}));
vi.mock('expo-router', () => ({ router: { push: vi.fn() } }));
vi.mock('@/lib/outfit-chat-flow', () => ({ outfitChatFlow: { setPendingContext: vi.fn() } }));

const { LookResultCardView } = await import('@/components/cards/LookResultCardView');

function fakeRecommendation(overrides: Partial<LookRecommendation> = {}): LookRecommendation {
  return {
    tier: 'smart-casual',
    title: 'Weekend Look',
    anchorItem: 'White Sneakers',
    keyPieces: [],
    shoes: [],
    accessories: [],
    fitNotes: [],
    whyItWorks: 'It works.',
    stylingDirection: '',
    detailNotes: [],
    sketchStatus: 'ready',
    sketchImageUrl: 'https://example.com/sketch.jpg',
    ...overrides,
  } as unknown as LookRecommendation;
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe('LookResultCardView — Save outfit / Add to week placement', () => {
  it('Save outfit is visible when onSave is provided', () => {
    render(
      <LookResultCardView
        recommendation={fakeRecommendation()}
        detailHref="/results/req-1"
        onSave={vi.fn()}
      />,
    );
    expect(screen.getByText('Save')).toBeTruthy();
  });

  it('Add to week is visible when onAddToWeek is provided', () => {
    render(
      <LookResultCardView
        recommendation={fakeRecommendation()}
        detailHref="/results/req-1"
        onAddToWeek={vi.fn()}
      />,
    );
    expect(screen.getByText('Add to week')).toBeTruthy();
  });

  it('renders no Save/Add-to-week row at all when neither handler is provided (e.g. an already-planned outfit)', () => {
    render(<LookResultCardView recommendation={fakeRecommendation()} detailHref="/results/req-1" />);
    expect(screen.queryByText('Save')).toBeNull();
    expect(screen.queryByText('Add to week')).toBeNull();
  });

  it('every other action is always visible, with no accordion gating it', () => {
    render(
      <LookResultCardView
        recommendation={fakeRecommendation()}
        detailHref="/results/req-1"
        onSave={vi.fn()}
        onAddToWeek={vi.fn()}
        onSecondOpinion={vi.fn()}
        onOutfitFeedback={vi.fn()}
      />,
    );

    expect(screen.getAllByText('Save')).toHaveLength(1);
    expect(screen.getAllByText('Add to week')).toHaveLength(1);
    expect(screen.getByText('Review my outfit')).toBeTruthy();
    expect(screen.getByText('Second opinion')).toBeTruthy();
    expect(screen.getByText('Ask about this look')).toBeTruthy();
    expect(screen.getByText('Love it')).toBeTruthy();
    expect(screen.getByText('Not for me')).toBeTruthy();
  });

  it('action bar still invokes its handlers (Love / Not for me / Second opinion) through the migrated controls', () => {
    const onOutfitFeedback = vi.fn();
    const onSecondOpinion = vi.fn();
    render(
      <LookResultCardView
        recommendation={fakeRecommendation()}
        detailHref="/results/req-1"
        onSecondOpinion={onSecondOpinion}
        onOutfitFeedback={onOutfitFeedback}
      />,
    );

    fireEvent.click(screen.getByText('Love it'));
    expect(onOutfitFeedback).toHaveBeenCalledWith('love');

    fireEvent.click(screen.getByText('Not for me'));
    expect(onOutfitFeedback).toHaveBeenCalledWith('hate');

    fireEvent.click(screen.getByText('Second opinion'));
    expect(onSecondOpinion).toHaveBeenCalledTimes(1);
  });

  it('Save outfit still invokes the existing onSave handler with no arguments (unchanged payload/behavior)', () => {
    const onSave = vi.fn();
    render(
      <LookResultCardView recommendation={fakeRecommendation()} detailHref="/results/req-1" onSave={onSave} />,
    );
    fireEvent.click(screen.getByText('Save'));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('Add to week still invokes the existing onAddToWeek handler unchanged', () => {
    const onAddToWeek = vi.fn();
    render(
      <LookResultCardView recommendation={fakeRecommendation()} detailHref="/results/req-1" onAddToWeek={onAddToWeek} />,
    );
    fireEvent.click(screen.getByText('Add to week'));
    expect(onAddToWeek).toHaveBeenCalledTimes(1);
  });

  it('Save outfit reflects saved/saving state (disabled + label change; no ellipsis once the Orbit shows)', () => {
    const onSave = vi.fn();
    const { rerender } = render(
      <LookResultCardView recommendation={fakeRecommendation()} detailHref="/results/req-1" onSave={onSave} isSaved />,
    );
    expect(screen.getByText('Saved')).toBeTruthy();
    fireEvent.click(screen.getByText('Saved'));
    expect(onSave).not.toHaveBeenCalled(); // disabled once saved

    rerender(
      <LookResultCardView recommendation={fakeRecommendation()} detailHref="/results/req-1" onSave={onSave} isSaving />,
    );
    expect(screen.getByText('Saving')).toBeTruthy();
  });

  it('Package 07 (D04): opt-in save labels state the consequence; the default stays "Save"/"Saved"', () => {
    const onSave = vi.fn();
    const { rerender } = render(
      <LookResultCardView
        recommendation={fakeRecommendation()}
        detailHref="/results/req-1"
        onSave={onSave}
        saveLabel="Save to favourites"
        savedLabel="Saved to favourites"
      />,
    );
    fireEvent.click(screen.getByText('Save to favourites'));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Save')).toBeNull();

    rerender(
      <LookResultCardView
        recommendation={fakeRecommendation()}
        detailHref="/results/req-1"
        onSave={onSave}
        isSaved
        saveLabel="Save to favourites"
        savedLabel="Saved to favourites"
      />,
    );
    expect(screen.getByText('Saved to favourites')).toBeTruthy();
  });

  it('multi-card isolation: two cards for two different recommendations each invoke their OWN onSave/onAddToWeek', () => {
    const onSaveA = vi.fn();
    const onSaveB = vi.fn();
    const onAddToWeekA = vi.fn();
    const onAddToWeekB = vi.fn();

    render(
      <>
        <LookResultCardView
          recommendation={fakeRecommendation({ title: 'Look A' })}
          detailHref="/results/req-a"
          onSave={onSaveA}
          onAddToWeek={onAddToWeekA}
        />
        <LookResultCardView
          recommendation={fakeRecommendation({ title: 'Look B' })}
          detailHref="/results/req-b"
          onSave={onSaveB}
          onAddToWeek={onAddToWeekB}
        />
      </>,
    );

    const saveButtons = screen.getAllByText('Save');
    const addButtons = screen.getAllByText('Add to week');
    expect(saveButtons).toHaveLength(2);
    expect(addButtons).toHaveLength(2);

    fireEvent.click(saveButtons[0]!);
    expect(onSaveA).toHaveBeenCalledTimes(1);
    expect(onSaveB).not.toHaveBeenCalled();

    fireEvent.click(addButtons[1]!);
    expect(onAddToWeekB).toHaveBeenCalledTimes(1);
    expect(onAddToWeekA).not.toHaveBeenCalled();
  });
});

describe('LookResultCardView — fragrance recommendation card', () => {
  // 03.6 #10: the redundant textual outfit-framework breakdown
  // ("<label> framework" + slot rows) was removed outright — the Pieces
  // grid + stylist's note already carry the composition. A recommendation
  // that still carries framework data (persisted for D8) must not render it.
  it('never renders the outfit-framework breakdown, even when framework data is present', () => {
    render(
      <LookResultCardView
        recommendation={fakeRecommendation({
          framework: {
            frameworkLabel: 'Smart Casual',
            slots: [{ label: 'Top', items: [{ title: 'White shirt', closetItemId: 'shirt-1' }] }],
          },
        })}
        detailHref="/results/req-1"
      />,
    );
    expect(screen.queryByText('Smart Casual framework')).toBeNull();
  });

  it('does not render the fragrance card when fragranceRecommendations is absent', () => {
    render(<LookResultCardView recommendation={fakeRecommendation()} detailHref="/results/req-1" />);
    expect(screen.queryByTestId('fragrance-card')).toBeNull();
  });

  it('does not render the fragrance card when fragranceRecommendations is an empty array', () => {
    render(<LookResultCardView recommendation={fakeRecommendation({ fragranceRecommendations: [] })} detailHref="/results/req-1" />);
    expect(screen.queryByTestId('fragrance-card')).toBeNull();
  });

  it('renders the fragrance card when fragranceRecommendations is present', () => {
    render(
      <LookResultCardView
        recommendation={fakeRecommendation({
          fragranceRecommendations: [{
            userFragranceId: 'uf-1', fragranceId: 'f-1', brand: 'Le Labo', name: 'Santal 33',
            concentration: null, bottleSketchUrl: null, keyAccords: [], primaryVibe: null, reason: 'Fits the vibe.',
          }],
        })}
        detailHref="/results/req-1"
      />,
    );
    expect(screen.getByTestId('fragrance-card')).toBeTruthy();
    expect(screen.getByText('Le Labo — Santal 33')).toBeTruthy();
  });

  it('Look A never renders Look B\'s fragrance — each card only reflects its own recommendation prop', () => {
    render(
      <>
        <LookResultCardView
          recommendation={fakeRecommendation({
            title: 'Look A',
            fragranceRecommendations: [{
              userFragranceId: 'uf-a', fragranceId: 'f-a', brand: 'Brand A', name: 'Scent A',
              concentration: null, bottleSketchUrl: null, keyAccords: [], primaryVibe: null, reason: 'A reason.',
            }],
          })}
          detailHref="/results/req-a"
        />
        <LookResultCardView
          recommendation={fakeRecommendation({ title: 'Look B', fragranceRecommendations: [] })}
          detailHref="/results/req-b"
        />
      </>,
    );

    const fragranceCards = screen.getAllByTestId('fragrance-card');
    expect(fragranceCards).toHaveLength(1);
    expect(screen.getByText('Brand A — Scent A')).toBeTruthy();
  });
});

// Project Swiss Package 06 (#18): on a drill-down (Tier Detail) the ready
// illustration — already seen full-bleed on Home / in the viewer — renders
// as a reduced-width preview so "The pieces." starts materially higher.
// Every other caller keeps the full-width panel; non-ready states are never
// shrunk.
describe('LookResultCardView — illustration preview on drill-down (#18)', () => {
  it('defaults to the full-width illustration (results/generation surfaces unchanged)', () => {
    render(<LookResultCardView recommendation={fakeRecommendation()} detailHref="/results/req-1" />);
    expect(screen.getByTestId('outfit-details-illustration').getAttribute('data-width')).toBeNull();
    expect(screen.queryByTestId('outfit-details-illustration-preview')).toBeNull();
  });

  it("'preview' renders the same panel at reduced width, ahead of the pieces grid", () => {
    const { container } = render(
      <LookResultCardView recommendation={fakeRecommendation()} detailHref="/results/req-1" illustrationPresentation="preview" />,
    );
    const preview = screen.getByTestId('outfit-details-illustration-preview');
    expect(preview.getAttribute('data-width')).toBe('60%');
    // Still the canonical panel (tappable into the viewer), with a preview-sized floor.
    expect(preview.querySelector('[data-testid="sketch-panel"]')?.getAttribute('data-min-height')).toBe('240');
    // Order preserved: illustration, then the pieces grid.
    const order = Array.from(container.querySelectorAll('[data-testid]')).map((el) => el.getAttribute('data-testid'));
    expect(order.indexOf('outfit-details-illustration-preview')).toBeLessThan(order.indexOf('pieces-grid'));
  });

  it("'preview' never shrinks a pending illustration — only a ready image", () => {
    render(
      <LookResultCardView
        recommendation={fakeRecommendation({ sketchStatus: 'pending', sketchImageUrl: null })}
        detailHref="/results/req-1"
        illustrationPresentation="preview"
      />,
    );
    expect(screen.getByTestId('outfit-details-illustration')).toBeTruthy();
    expect(screen.queryByTestId('outfit-details-illustration-preview')).toBeNull();
  });
});

// Project Swiss Package 06 (#21): "Ask about this look" is enabled and must
// read as enabled — ink label, not the muted tone it used to share with
// disabled-looking text. Behaviour (Outfit Chat) unchanged.
describe('LookResultCardView — "Ask about this look" affordance (#21)', () => {
  it('renders in the primary ink colour, never the muted tone', () => {
    render(<LookResultCardView recommendation={fakeRecommendation()} detailHref="/results/req-1" />);
    const label = screen.getByText('Ask about this look');
    expect(label.getAttribute('data-tone')).not.toBe('muted');
    expect(label.getAttribute('data-color')).toBe('#000');
  });

  it('still opens Outfit Chat exactly as before', async () => {
    const { router } = await import('expo-router');
    const { outfitChatFlow } = await import('@/lib/outfit-chat-flow');
    render(<LookResultCardView recommendation={fakeRecommendation()} detailHref="/results/req-1" />);
    fireEvent.click(screen.getByText('Ask about this look'));
    expect(outfitChatFlow.setPendingContext).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/outfit-chat');
  });
});

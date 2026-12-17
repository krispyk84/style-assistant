// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { cleanup, render } from '@testing-library/react';

import { spacing } from '@/constants/theme';
import type { ClosetWeekPlanItem } from '@/lib/closet-outfit-storage';
import type { WeekPlannedOutfit } from '@/types/style';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// D32 structural regression guard. A real, twice-reported on-device defect
// showed Week's day rows stacking vertically instead of forming one
// horizontal row per day, with no defect findable by static review of the
// style constants alone (week-row-primitives.test.ts pins those). This file
// pins the other half of the contract: how the cards ASSEMBLE those
// constants into JSX —
//   1. the three-region row is a plain, non-animated `<View>` whose own
//      style carries `flexDirection: 'row'`;
//   2. that row has exactly three direct children (date / content /
//      trailing), in that order, with the documented flex behaviour;
//   3. the row's layout-critical styles do NOT live on the PressableScale
//      wrapper — neither on its outer Pressable (`containerStyle`) nor on
//      its inner Animated.View (`style`, which also carries the interpolated
//      opacity/transform for touch feedback). That shared-node arrangement
//      was the one structurally unusual thing left in the chain after the
//      rebuild, and it is what the current implementation deliberately
//      avoids (DESIGN.md's "Week — a disciplined editorial calendar").
//   4. no `gap` anywhere in the row subtree (explicit margins only).
//
// `react-native` is a recording stand-in in the established style of
// LookResultCardView.test.tsx / bottom-sheet-modal.test.tsx: host elements
// render as divs/buttons carrying their flattened style as a `data-style`
// attribute, so the test can read the assembled layout back out of the
// DOM. This proves the JSX structure, not Yoga's runtime behaviour — the
// physical-device check in docs/week-planner-device-verification.md is
// still the only proof the rows render horizontally on a real iPhone.

vi.mock('react-native', () => {
  function flattenStyle(style: unknown): Record<string, unknown> {
    if (!style) return {};
    if (Array.isArray(style)) return Object.assign({}, ...style.map(flattenStyle));
    if (typeof style === 'object') return style as Record<string, unknown>;
    return {};
  }
  class Value {
    interpolate() {
      return 'interpolated';
    }
    setValue() {
      // No-op: the test never presses, so no animation runs.
    }
  }
  const host = (testId: string) => (props: { children?: unknown; style?: unknown }) => (
    <div data-testid={testId} data-style={JSON.stringify(flattenStyle(props.style))}>
      {props.children as never}
    </div>
  );
  return {
    AccessibilityInfo: {
      isReduceMotionEnabled: () => Promise.resolve(false),
      addEventListener: () => ({ remove: () => undefined }),
    },
    Animated: {
      Value,
      View: host('animated-view'),
      timing: () => ({ start: (cb?: (r: { finished: boolean }) => void) => cb?.({ finished: true }) }),
    },
    View: host('rn-view'),
    // A div, not a button: the row Pressable nests the ellipsis Pressable,
    // and a button-in-button makes jsdom/React warn on every render.
    Pressable: (props: { children?: unknown; style?: unknown }) => (
      <div role="button" data-testid="rn-pressable" data-style={JSON.stringify(flattenStyle(props.style))}>
        {props.children as never}
      </div>
    ),
  };
});

vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => <>{props.children}</> }));
vi.mock('@/components/ui/app-icon', () => ({ AppIcon: () => null }));
vi.mock('@/components/generated/GeneratedSketchPanel', () => ({
  GeneratedSketchPanel: () => <div data-testid="sketch-panel" />,
}));
vi.mock('@/components/cards/week-day-actions-sheet', () => ({ WeekDayActionsSheet: () => null }));
vi.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#1C1C1E',
        border: '#E5E5EA',
        brandAccent: '#C83B32',
        danger: '#FF3B30',
        inverseText: '#FFFFFF',
        mutedText: '#6E6E73',
        subtleSurface: '#F7F7F7',
        subtleText: '#8E8E93',
        surface: '#FFFFFF',
        text: '#1C1C1E',
      },
    },
  }),
}));
vi.mock('@/contexts/immersive-viewer-context', () => ({ useImmersiveViewer: () => ({ open: vi.fn() }) }));
vi.mock('expo-router', () => ({
  Link: (props: { children?: unknown }) => <>{props.children}</>,
  router: { push: vi.fn() },
}));
vi.mock('@/lib/look-route', () => ({ buildTierHref: () => '/tier/smart-casual' }));

const { WeekDayCard } = await import('@/components/cards/WeekDayCard');
const { ClosetWeekDayCard } = await import('@/components/cards/ClosetWeekDayCard');

afterEach(cleanup);

function styleOf(el: Element | null): Record<string, unknown> {
  if (!el) return {};
  return JSON.parse(el.getAttribute('data-style') ?? '{}') as Record<string, unknown>;
}

/** The one full-width horizontal row in a rendered day card. */
function findRow(container: HTMLElement): Element {
  const rows = Array.from(container.querySelectorAll('[data-testid="rn-view"]')).filter(
    (el) => styleOf(el).flexDirection === 'row' && styleOf(el).width === '100%',
  );
  expect(rows).toHaveLength(1);
  return rows[0]!;
}

/**
 * The D32 structural assertions, shared by every day-card variant: three
 * regions in order, layout on the plain row View only, no `gap` anywhere
 * in the row subtree.
 */
function assertThreeRegionRow(container: HTMLElement, trailingIsRowStyle: boolean) {
  const row = findRow(container);

  // Exactly three regions: date / content / trailing.
  expect(row.children).toHaveLength(3);
  const [date, content, trailing] = Array.from(row.children);

  // Date: fixed-width region, never shrinks, separated by an explicit margin.
  expect(styleOf(date).flexShrink).toBe(0);
  expect(styleOf(date).marginRight).toBe(spacing.md);
  // Content: the flexible region, allowed to shrink to zero rather than
  // pushing its siblings out, separated by an explicit margin.
  expect(styleOf(content).flex).toBe(1);
  expect(styleOf(content).minWidth).toBe(0);
  expect(styleOf(content).marginRight).toBe(spacing.md);
  // Trailing: imagery/action region, horizontal internally. The planned
  // variants use the shared trailing style (a row that never shrinks); the
  // unplanned variant is a fixed 32pt box, which needs neither.
  if (trailingIsRowStyle) {
    expect(styleOf(trailing).flexDirection).toBe('row');
    expect(styleOf(trailing).flexShrink).toBe(0);
  }

  // The row's own layout lives on the plain View, NOT on the PressableScale
  // wrapper: the inner Animated.View (the row's parent) and the outer
  // Pressable (its parent) must carry no layout-critical flex styles.
  const animatedNode = row.parentElement;
  expect(animatedNode?.getAttribute('data-testid')).toBe('animated-view');
  expect(styleOf(animatedNode ?? null).flexDirection).toBeUndefined();
  expect(styleOf(animatedNode ?? null).width).toBeUndefined();
  expect(styleOf(animatedNode ?? null).flex).toBeUndefined();
  const pressableNode = animatedNode?.parentElement ?? null;
  expect(pressableNode?.getAttribute('data-testid')).toBe('rn-pressable');
  expect(styleOf(pressableNode).flexDirection).toBeUndefined();
  expect(styleOf(pressableNode).width).toBeUndefined();

  // No `gap` anywhere in the row subtree — explicit margins only.
  for (const el of [row, ...Array.from(row.querySelectorAll('[data-style]'))]) {
    expect(styleOf(el).gap).toBeUndefined();
  }
}

const day = { dayKey: '2026-12-07', dayLabel: 'Monday, December 7' };

function plannedAssignment(): WeekPlannedOutfit {
  return {
    dayKey: day.dayKey,
    requestId: 'req-1',
    input: {},
    recommendation: {
      tier: 'smart-casual',
      title: 'Smart casual with a stone bomber jacket',
      anchorItem: 'Stone bomber jacket',
      keyPieces: [],
      shoes: [],
      accessories: [],
      fitNotes: [],
      whyItWorks: 'It works.',
      stylingDirection: '',
      sketchStatus: 'ready',
      sketchImageUrl: 'https://example.com/sketch.png',
    },
  } as unknown as WeekPlannedOutfit;
}

function closetAssignment(): ClosetWeekPlanItem {
  return {
    dayKey: day.dayKey,
    dayLabel: day.dayLabel,
    formality: 'smart-casual',
    outfit: {
      id: 'closet-1',
      title: 'Closet outfit',
      sketchImageUrl: 'https://example.com/sketch.png',
      sketchStatus: 'ready',
    },
    assignedAt: '2026-12-07T00:00:00.000Z',
  } as unknown as ClosetWeekPlanItem;
}

describe('week day cards — three-region row structure (D32)', () => {
  it('WeekDayCard (planned) renders one plain-View row with three regions, layout off the PressableScale node', () => {
    const { container } = render(
      <WeekDayCard
        day={day}
        assignment={plannedAssignment()}
        temperatureUnit="celsius"
        isSaved={false}
        isSaving={false}
        onSave={() => undefined}
        onRemove={() => undefined}
        onMove={() => undefined}
      />,
    );
    assertThreeRegionRow(container, true);
  });

  it('WeekDayCard (unplanned) renders the same three-region row', () => {
    const { container } = render(
      <WeekDayCard
        day={day}
        temperatureUnit="celsius"
        isSaved={false}
        isSaving={false}
        onSave={() => undefined}
        onRemove={() => undefined}
        onMove={() => undefined}
      />,
    );
    assertThreeRegionRow(container, false);
  });

  it('ClosetWeekDayCard (planned) renders the same three-region row', () => {
    const { container } = render(
      <ClosetWeekDayCard
        day={day}
        assignment={closetAssignment()}
        temperatureUnit="celsius"
        isSaved={false}
        isSaving={false}
        onSave={() => undefined}
        onRemove={() => undefined}
      />,
    );
    assertThreeRegionRow(container, true);
  });
});

// Project Rotation — Daily Cycle package §1: the inline "Did you wear
// this?" action beneath the title/metadata, never buried in the ellipsis
// menu and never shown for a day with no wearConfirmation prop (future
// dates, no outfit planned).
describe('WeekDayCard — Daily Cycle wear-status row', () => {
  function wearConfirmation() {
    return {
      fastPathEligible: true,
      isConfirming: false,
      onConfirmUnchanged: vi.fn(),
      onOpenChecklist: vi.fn(),
      onDecline: vi.fn(),
      onReopenChecklist: vi.fn(),
    };
  }

  it('shows "Did you wear this?" for an unresolved day awaiting confirmation', () => {
    const { container } = render(
      <WeekDayCard
        day={day}
        assignment={plannedAssignment()}
        temperatureUnit="celsius"
        isSaved={false}
        isSaving={false}
        onSave={() => undefined}
        onRemove={() => undefined}
        onMove={() => undefined}
        wearConfirmation={wearConfirmation()}
        wearResolution="unresolved"
      />,
    );
    expect(container.textContent).toContain('Did you wear this?');
  });

  it('shows no wear-confirmation action at all when wearConfirmation is omitted (a future or already-passed-without-eligibility day)', () => {
    const { container } = render(
      <WeekDayCard
        day={day}
        assignment={plannedAssignment()}
        temperatureUnit="celsius"
        isSaved={false}
        isSaving={false}
        onSave={() => undefined}
        onRemove={() => undefined}
        onMove={() => undefined}
      />,
    );
    expect(container.textContent).not.toContain('Did you wear this?');
    expect(container.textContent).not.toContain('Worn');
    expect(container.textContent).not.toContain('Not worn');
  });

  it('shows a discreet "Worn" status once confirmed, replacing the prompt', () => {
    const { container } = render(
      <WeekDayCard
        day={day}
        assignment={plannedAssignment()}
        temperatureUnit="celsius"
        isSaved={false}
        isSaving={false}
        onSave={() => undefined}
        onRemove={() => undefined}
        onMove={() => undefined}
        wearConfirmation={wearConfirmation()}
        wearResolution="confirmed"
      />,
    );
    expect(container.textContent).toContain('Worn');
    expect(container.textContent).not.toContain('Did you wear this?');
  });

  it('shows "Not worn" once explicitly declined, without removing the planned outfit itself', () => {
    const { container } = render(
      <WeekDayCard
        day={day}
        assignment={plannedAssignment()}
        temperatureUnit="celsius"
        isSaved={false}
        isSaving={false}
        onSave={() => undefined}
        onRemove={() => undefined}
        onMove={() => undefined}
        wearConfirmation={wearConfirmation()}
        wearResolution="declined"
      />,
    );
    expect(container.textContent).toContain('Not worn');
    expect(container.textContent).toContain('stone bomber'); // the plan's own (editorially-shortened) title is still shown
  });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

// Project Swiss ER07: this section had zero onward navigation (a confirmed
// dead end — the Care Dashboard already exists and is reachable from
// Closet's own "⋯ Closet tools" menu, so this is the one link closing the
// gap, not a second entry point) and leaked the internal project codename
// ("Rotation") into customer-facing copy. Fixture data only — react-native
// and the UI primitives are shallow-mocked, same convention as
// app/tier/__tests__/tier-detail-d04-actions.test.tsx.

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  getActiveWearEventItemsForClosetItem: vi.fn(async () => [] as { event: { wornDate: string } }[]),
  loadAppSettings: vi.fn(async () => ({ dressShirtMandatoryPressing: false })),
}));

vi.mock('react-native', () => ({ View: (props: { children?: unknown }) => <div>{props.children as never}</div> }));
vi.mock('expo-router', () => ({ router: { push: mocks.push } }));
vi.mock('@/lib/db/client', () => ({ db: {} }));
vi.mock('@/lib/db/repositories/wear-events.repository', () => ({
  getActiveWearEventItemsForClosetItem: mocks.getActiveWearEventItemsForClosetItem,
}));
vi.mock('@/lib/app-settings-storage', () => ({ loadAppSettings: mocks.loadAppSettings }));
vi.mock('@/lib/garment-care/care-service', () => ({ setCareOverride: vi.fn() }));
vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => <span>{props.children as never}</span> }));
vi.mock('@/components/ui/property-row', () => ({
  PropertyRow: (props: { label: string; value?: string | null; onPress?: () => void }) => (
    <div>
      <span>{props.label}</span>
      <span>{props.value}</span>
    </div>
  ),
}));
vi.mock('@/components/ui/selection-sheet', () => ({ SelectionSheet: () => null }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: () => void; accessibilityRole?: string; accessibilityLabel?: string }) => (
    <div role={props.accessibilityRole} aria-label={props.accessibilityLabel} onClick={() => props.onPress?.()}>
      {props.children as never}
    </div>
  ),
}));
vi.mock('@/components/closet/wardrobe/WardrobePropertyList', () => ({ SectionLabel: (props: { label: string }) => <span>{props.label}</span> }));

const { WearAndCareSection } = await import('@/components/closet/wardrobe/WearAndCareSection');
const { getLocalDayKey } = await import('@/lib/week-days');

function suitItem(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'item-1',
    category: 'Suit',
    lastWornAt: null,
    lastCleanedAt: null,
    availabilityStatus: null,
    manualAvailabilityOverride: null,
    wearsSinceClean: 0,
    wearsBeforeCleanOverride: null,
    careMethodOverride: null,
    ...overrides,
  } as never;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.getActiveWearEventItemsForClosetItem.mockImplementation(async () => []);
  mocks.loadAppSettings.mockImplementation(async () => ({ dressShirtMandatoryPressing: false }));
});

describe('WearAndCareSection — Project Swiss ER07', () => {
  it('shows plain-language copy for an item with no recorded history, never the internal "Rotation" codename', async () => {
    render(<WearAndCareSection item={suitItem()} />);
    expect(await screen.findByText('No earlier wear history')).toBeTruthy();
    expect(screen.queryByText(/Rotation/)).toBeNull();
  });

  it('a genuinely zero-wear item (care history exists, just no wears) reads "0", not the no-history copy', async () => {
    render(<WearAndCareSection item={suitItem({ lastCleanedAt: getLocalDayKey(new Date()) })} />);
    expect(await screen.findByText('0')).toBeTruthy();
  });

  it('offers a direct link to the Care Dashboard for a care-tracked item, closing the previous dead end', async () => {
    render(<WearAndCareSection item={suitItem()} />);
    const link = await screen.findByRole('link', { name: 'Open care dashboard' });
    fireEvent.click(link);
    expect(mocks.push).toHaveBeenCalledWith('/care-dashboard');
  });
});

// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { LabeledPiece } from '@/lib/outfit-piece-display';
import type { ClosetItem } from '@/types/closet';

// ── Why this file exists ─────────────────────────────────────────────────────
// Project Rotation — Daily Cycle package §2 ("Wear confirmation
// checklist"). Pins the two behaviors the brief calls out explicitly:
// confidently-matched pieces start checked and unmatched ones don't,
// deselecting/swapping/adding changes exactly what gets submitted, and —
// the one correctness-critical rule — an unmatched/unchecked piece is
// NEVER silently included in the confirmed item list. Also pins the
// Round-3/Daily-Cycle copy ("What did you wear?" / "Confirm the pieces
// you wore." / "Log outfit").

vi.mock('react-native', () => ({
  Modal: (props: { children?: unknown; visible?: boolean }) => (props.visible ? <div data-testid="modal">{props.children as never}</div> : null),
  ScrollView: (props: { children?: unknown }) => <div>{props.children as never}</div>,
  View: (props: { children?: unknown }) => <div>{props.children as never}</div>,
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: (props: { children?: unknown }) => <div>{props.children as never}</div>,
  SafeAreaView: (props: { children?: unknown }) => <div>{props.children as never}</div>,
}));
vi.mock('@/components/ui/app-text', () => ({ AppText: (props: { children?: unknown }) => <>{props.children}</> }));
vi.mock('@/components/ui/pressable-scale', () => ({
  PressableScale: (props: { children?: unknown; onPress?: () => void; accessibilityLabel?: string }) => (
    <button aria-label={props.accessibilityLabel} onClick={props.onPress}>{props.children as never}</button>
  ),
}));
vi.mock('@/components/ui/primary-button', () => ({
  PrimaryButton: (props: { label: string; onPress?: () => void }) => <button onClick={props.onPress}>{props.label}</button>,
}));
vi.mock('@/components/ui/screen-header', () => ({ ScreenHeader: () => null }));
vi.mock('@/contexts/theme-context', () => ({ useTheme: () => ({ theme: { colors: {} } }) }));
// Avoids real garment-illustration/closet-match-scoring resolution, which
// expects real ClosetItem shapes (category, etc.) this test's minimal
// fixtures don't carry — the actual key/displayName derivation isn't what
// this file is testing.
vi.mock('@/lib/outfit-anatomy', () => ({
  buildAnatomyPieces: (pieces: LabeledPiece[]) =>
    pieces.map((p, index) => ({ ...p, key: `${p.label}-${p.value}-${index}`, displayName: p.value })),
}));
vi.mock('@/components/outfit-anatomy/PiecesGrid', () => ({
  PiecesGrid: (props: { pieces: LabeledPiece[]; wearConfirmation?: { wornPieceIds: Set<string>; onToggleWorn: (key: string) => void } }) => (
    <div>
      {props.pieces.map((piece, index) => {
        const key = `${piece.label}-${piece.value}-${index}`;
        const isWorn = props.wearConfirmation?.wornPieceIds.has(key) ?? false;
        return (
          <button key={key} aria-label={`toggle ${piece.value}`} onClick={() => props.wearConfirmation?.onToggleWorn(key)}>
            {piece.value} — {isWorn ? 'checked' : 'unchecked'}
          </button>
        );
      })}
    </div>
  ),
}));

const pickerState = vi.hoisted(() => ({ onSelect: null as ((item: ClosetItem) => void) | null }));
vi.mock('@/components/closet/closet-picker-modal', () => ({
  ClosetPickerModal: (props: { visible: boolean; items: ClosetItem[]; onSelect: (item: ClosetItem) => void }) => {
    pickerState.onSelect = props.onSelect;
    return props.visible ? (
      <button aria-label="pick-substitute" onClick={() => props.onSelect(props.items[0]!)}>Pick {props.items[0]?.title}</button>
    ) : null;
  },
}));

const { WearConfirmationChecklist } = await import('@/components/cards/wear-confirmation-checklist');

afterEach(cleanup);

function buildPieces(): LabeledPiece[] {
  return [
    { label: 'Starting piece', value: 'Navy Blazer', matchedClosetItem: { id: 'blazer-1' } as ClosetItem, confidencePercent: 100, isAnchor: true },
    { label: 'Shoes', value: 'Brown Loafers', matchedClosetItem: { id: 'shoes-1' } as ClosetItem, confidencePercent: 90 },
    { label: 'Accessory', value: 'Silk Pocket Square', matchedClosetItem: null, confidencePercent: 0 },
  ];
}

const closetItems = [{ id: 'swap-item-1', title: 'Grey Loafers' } as ClosetItem];

describe('WearConfirmationChecklist', () => {
  it('shows the Daily Cycle copy: heading, supporting text, and "Log outfit" button', () => {
    const { container } = render(
      <WearConfirmationChecklist
        visible
        dayLabel="Monday"
        outfitLabel="Sophisticated layers"
        initialPieces={buildPieces()}
        closetItems={closetItems}
        onClose={() => undefined}
        onConfirm={async () => undefined}
      />,
    );
    expect(container.textContent).toContain('What did you wear?');
    expect(container.textContent).toContain('Confirm the pieces you wore.');
    expect(container.textContent).toContain('Log outfit');
  });

  it('starts every confidently-matched piece checked, and an unmatched piece unchecked', () => {
    render(
      <WearConfirmationChecklist
        visible
        dayLabel="Monday"
        outfitLabel="Sophisticated layers"
        initialPieces={buildPieces()}
        closetItems={closetItems}
        onClose={() => undefined}
        onConfirm={async () => undefined}
      />,
    );
    expect(screen.getByText('Navy Blazer — checked')).toBeTruthy();
    expect(screen.getByText('Brown Loafers — checked')).toBeTruthy();
    expect(screen.getByText('Silk Pocket Square — unchecked')).toBeTruthy();
  });

  it('never submits an unmatched or deselected piece — only confidently-resolved, checked pieces reach onConfirm', async () => {
    const onConfirm = vi.fn(async (_items: { closetItemId: string; role: string; wasPlanned: boolean }[]) => undefined);
    render(
      <WearConfirmationChecklist
        visible
        dayLabel="Monday"
        outfitLabel="Sophisticated layers"
        initialPieces={buildPieces()}
        closetItems={closetItems}
        onClose={() => undefined}
        onConfirm={onConfirm}
      />,
    );
    // Uncheck the loafers.
    fireEvent.click(screen.getByLabelText('toggle Brown Loafers'));
    fireEvent.click(screen.getByText('Log outfit'));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled());

    const submitted = onConfirm.mock.calls[0]![0] as { closetItemId: string; wasPlanned: boolean }[];
    expect(submitted).toEqual([{ closetItemId: 'blazer-1', role: 'anchor', wasPlanned: true }]);
    // The pocket square (unmatched) never appears, regardless of toggling — it has no closet identity to log.
    expect(submitted.some((i) => i.closetItemId == null)).toBe(false);
  });

  it('a swapped-in substitute piece is marked wasPlanned: false and IS included once resolved', async () => {
    const onConfirm = vi.fn(async (_items: { closetItemId: string; role: string; wasPlanned: boolean }[]) => undefined);
    render(
      <WearConfirmationChecklist
        visible
        dayLabel="Monday"
        outfitLabel="Sophisticated layers"
        initialPieces={buildPieces()}
        closetItems={closetItems}
        onClose={() => undefined}
        onConfirm={onConfirm}
      />,
    );
    // The pocket square starts unchecked, so its "Swap" link is offered
    // (exact wording depends on shortenGarmentDisplayName, not asserted here).
    fireEvent.click(screen.getByText(/^Swap /));
    fireEvent.click(screen.getByLabelText('pick-substitute'));
    fireEvent.click(screen.getByText('Log outfit'));
    await vi.waitFor(() => expect(onConfirm).toHaveBeenCalled());

    const submitted = onConfirm.mock.calls[0]![0] as { closetItemId: string; wasPlanned: boolean }[];
    expect(submitted).toContainEqual({ closetItemId: 'swap-item-1', role: 'accessory', wasPlanned: false });
  });
});

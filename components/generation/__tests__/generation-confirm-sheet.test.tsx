// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// D01 (Project Swiss Package 02, #47): the conditional confirmation sheet.
// Confirm submits exactly once and only after the sheet has dismissed;
// "Keep editing", a backdrop tap or a drag-down submits nothing.

vi.mock('react-native', () => ({
  View: (props: { children?: unknown }) => <div>{props.children as never}</div>,
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown }) => <span>{props.children as never}</span>,
}));
vi.mock('@/components/ui/bottom-sheet-modal', async () => {
  const { useEffect, useRef } = await import('react');
  return {
    BottomSheetModal: (props: { visible: boolean; onClose: () => void; onDismissed?: () => void; children?: unknown }) => {
      const wasVisible = useRef(props.visible);
      useEffect(() => {
        if (wasVisible.current && !props.visible) props.onDismissed?.();
        wasVisible.current = props.visible;
      }, [props.visible]);
      return props.visible ? (
        <div>
          <button aria-label="Backdrop" onClick={props.onClose} />
          {props.children as never}
        </div>
      ) : null;
    },
  };
});
vi.mock('@/components/ui/primary-button', () => ({
  PrimaryButton: (props: { label: string; onPress?: () => void }) => <button onClick={props.onPress}>{props.label}</button>,
}));

const { GenerationConfirmSheet } = await import('@/components/generation/GenerationConfirmSheet');

afterEach(() => {
  cleanup();
});

function renderSheet() {
  const onConfirm = vi.fn();
  const onClose = vi.fn();
  render(
    <GenerationConfirmSheet
      summary="5 looks, using only pieces you own."
      triggers={['look-count-above-default', 'closet-only-off']}
      confirmLabel="Create 5 looks"
      onConfirm={onConfirm}
      onClose={onClose}
    />,
  );
  return { onConfirm, onClose };
}

describe('GenerationConfirmSheet', () => {
  it('shows the summary and one plain line per trigger', () => {
    renderSheet();
    expect(screen.getByText('5 looks, using only pieces you own.')).toBeTruthy();
    expect(screen.getByText("That's more than the usual 3 looks.")).toBeTruthy();
    expect(screen.getByText("Closet-only is off, so looks may include pieces you don't own.")).toBeTruthy();
  });

  it('Confirm closes, then submits exactly once — even on a repeated tap', () => {
    const { onConfirm, onClose } = renderSheet();
    const confirm = screen.getByText('Create 5 looks');
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose.mock.invocationCallOrder[0]).toBeLessThan(onConfirm.mock.invocationCallOrder[0]!);
  });

  it('"Keep editing" submits nothing', () => {
    const { onConfirm, onClose } = renderSheet();
    fireEvent.click(screen.getByText('Keep editing'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('dismissing by backdrop / drag submits nothing', () => {
    const { onConfirm, onClose } = renderSheet();
    fireEvent.click(screen.getByLabelText('Backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

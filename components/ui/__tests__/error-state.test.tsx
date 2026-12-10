// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';

// ── Why this file exists ─────────────────────────────────────────────────────
//
// DESIGN.md → Motion, Loading & Progress → Error and recovery: an empty state
// states the situation plainly with one obvious action (no bordered card —
// "cards are not the default"); a failed state shows the real reason as fine
// print when one exists (`failedDetail`) and offers retry where meaningful.
// The new props are optional, so existing call sites keep their behaviour.

const captured = vi.hoisted(() => ({ views: [] as any[], buttons: [] as any[] }));

vi.mock('react-native', () => ({
  View: (props: { children?: unknown; style?: unknown }) => {
    captured.views.push(props);
    return <div>{props.children as any}</div>;
  },
}));
vi.mock('@/components/ui/app-text', () => ({
  AppText: (props: { children?: unknown; variant?: string }) => (
    <span data-variant={props.variant ?? 'body'}>{props.children as any}</span>
  ),
}));
vi.mock('@/components/ui/primary-button', () => ({
  PrimaryButton: (props: { label: string; onPress?: () => void; variant?: string; href?: string }) => {
    captured.buttons.push(props);
    return (
      <button data-variant={props.variant ?? 'primary'} onClick={props.onPress}>
        {props.label}
      </button>
    );
  },
}));

const { EmptyState } = await import('@/components/ui/empty-state');
const { ErrorState } = await import('@/components/ui/error-state');

afterEach(() => {
  cleanup();
  captured.views = [];
  captured.buttons = [];
});

describe('EmptyState', () => {
  it('is a plain editorial block — no bordered card, no off-scale radius', () => {
    render(<EmptyState title="No saved trips" message="Generate a trip plan to see it here." />);
    for (const v of captured.views) {
      expect(v.style?.borderWidth).toBeUndefined();
      expect(v.style?.borderRadius).toBeUndefined();
      expect(v.style?.backgroundColor).toBeUndefined();
    }
  });

  it('keeps the href action working', () => {
    const { getByText } = render(
      <EmptyState title="No looks" message="Create one." actionLabel="Create a look" actionHref="/create-look" />,
    );
    expect(getByText('Create a look')).toBeTruthy();
    expect(captured.buttons[0].href).toBe('/create-look');
  });

  it('omits the action when only a label is passed', () => {
    render(<EmptyState title="No looks" message="Create one." actionLabel="Create a look" />);
    expect(captured.buttons).toHaveLength(0);
  });
});

describe('ErrorState', () => {
  it('renders as before for an existing call site (no retry, no detail)', () => {
    const { getByText, queryByText } = render(<ErrorState title="History unavailable" message="Something went wrong." />);
    expect(getByText('History unavailable')).toBeTruthy();
    expect(queryByText('Try again')).toBeNull();
    expect(captured.buttons).toHaveLength(0);
  });

  it('offers retry as the one primary action, calling onRetry', () => {
    const onRetry = vi.fn();
    const { getByText } = render(<ErrorState title="Result not found" message="Could not load." onRetry={onRetry} />);
    fireEvent.click(getByText('Try again'));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(getByText('Try again').getAttribute('data-variant')).toBe('primary');
  });

  it('demotes an href action to secondary, beneath retry', () => {
    const { getAllByRole } = render(
      <ErrorState
        title="Result not found"
        message="Could not load."
        onRetry={() => undefined}
        actionLabel="Go to history"
        actionHref="/(app)/history"
      />,
    );
    const buttons = getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Try again', 'Go to history']);
    expect(buttons[1].getAttribute('data-variant')).toBe('secondary');
  });

  it('shows the real failure reason as metadata fine print, and nothing for a blank one', () => {
    const { getByText, rerender, container } = render(
      <ErrorState title="Review unavailable" message="We couldn't review this photo." failedDetail="  Upload timed out.  " />,
    );
    expect(getByText('Upload timed out.').getAttribute('data-variant')).toBe('metadata');
    rerender(<ErrorState title="Review unavailable" message="We couldn't review this photo." failedDetail="   " />);
    expect(container.querySelectorAll('[data-variant="metadata"]')).toHaveLength(0);
  });
});

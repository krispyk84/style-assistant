import { OptionalItemRow } from '@/components/forms/look-form-primitives';

// Wardrobe-aware generation pass (Dec 2026) — the pre-generation sibling of
// the post-hoc "Starting piece outside wardrobe" results tag. Shown inline,
// directly under a form's starting-piece / anchor-item section, the moment
// isAnchorOutsideWardrobe (lib/wardrobes/anchor-wardrobe-conflict.ts) is
// true for the current anchor + wardrobe selection. Reused verbatim by
// Style a piece and Ask a Stylist rather than two bespoke per-form notices.
//
// Built on OptionalItemRow (the existing checkbox-row primitive) rather
// than a new widget — "acknowledged" IS the confirmation checkbox; the
// caller gates its submit button on it and must reset it to false whenever
// the underlying conflict changes (a different anchor, a different
// wardrobe), so a stale acknowledgment can never silently cover a new one.

type Props = {
  wardrobeName: string;
  acknowledged: boolean;
  onToggle: () => void;
};

export function AnchorOutsideWardrobeNote({ wardrobeName, acknowledged, onToggle }: Props) {
  return (
    <OptionalItemRow
      label={`Not in ${wardrobeName}`}
      description={`This starting piece isn't in your ${wardrobeName} wardrobe. The rest of the outfit will still come from ${wardrobeName} — confirm to continue.`}
      checked={acknowledged}
      onToggle={onToggle}
    />
  );
}

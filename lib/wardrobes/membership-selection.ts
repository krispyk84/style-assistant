// Wardrobe membership selection — D05 (Project Swiss Package 02, #42/#35).
//
// The per-item Wardrobes sheet edits a TEMPORARY selection: rows toggle
// pending checkmarks, a single Done commits exactly the difference, and
// Cancel / dismiss discards it with no writes. Pure and dependency-free so
// the diff that Done commits is directly unit-testable.
//
// Membership never duplicates a garment: committing adds/removes rows in
// `collection_memberships` only (DNT-R3 "wardrobe membership without
// garment duplication"). "All my closet" is virtual and never appears here.

/** The selection after toggling one wardrobe. Never mutates its input. */
export function togglePendingMembership(pending: ReadonlySet<string>, wardrobeId: string): Set<string> {
  const next = new Set(pending);
  if (next.has(wardrobeId)) next.delete(wardrobeId);
  else next.add(wardrobeId);
  return next;
}

export type MembershipChanges = { toAdd: string[]; toRemove: string[] };

/** Exactly what Done must write to turn `committed` into `pending`. */
export function computeMembershipChanges(committed: ReadonlySet<string>, pending: ReadonlySet<string>): MembershipChanges {
  const toAdd = [...pending].filter((id) => !committed.has(id));
  const toRemove = [...committed].filter((id) => !pending.has(id));
  return { toAdd, toRemove };
}

export function hasMembershipChanges(committed: ReadonlySet<string>, pending: ReadonlySet<string>): boolean {
  const { toAdd, toRemove } = computeMembershipChanges(committed, pending);
  return toAdd.length > 0 || toRemove.length > 0;
}

/** The row's pending-change caption, or null when it matches the saved state. */
export function membershipChangeLabel(committed: ReadonlySet<string>, pending: ReadonlySet<string>, wardrobeId: string): string | null {
  const was = committed.has(wardrobeId);
  const will = pending.has(wardrobeId);
  if (was === will) return null;
  return will ? 'Adding' : 'Removing';
}

import { describe, expect, it } from 'vitest';

import {
  computeMembershipChanges,
  hasMembershipChanges,
  membershipChangeLabel,
  togglePendingMembership,
} from '@/lib/wardrobes/membership-selection';

// D05 (Project Swiss Package 02): the pure diff the Wardrobes sheet's Done
// commits. Fixture ids only.

describe('togglePendingMembership', () => {
  it('adds an absent id and removes a present one, without mutating the input', () => {
    const start = new Set(['w-a']);
    const added = togglePendingMembership(start, 'w-b');
    expect([...added].sort()).toEqual(['w-a', 'w-b']);
    expect([...togglePendingMembership(added, 'w-a')]).toEqual(['w-b']);
    expect([...start]).toEqual(['w-a']);
  });
});

describe('computeMembershipChanges', () => {
  it('no change → nothing to write', () => {
    const saved = new Set(['w-a']);
    expect(computeMembershipChanges(saved, new Set(['w-a']))).toEqual({ toAdd: [], toRemove: [] });
    expect(hasMembershipChanges(saved, new Set(['w-a']))).toBe(false);
  });

  it('returns exactly the additions and removals', () => {
    const saved = new Set(['w-a', 'w-b']);
    const pending = new Set(['w-b', 'w-c']);
    expect(computeMembershipChanges(saved, pending)).toEqual({ toAdd: ['w-c'], toRemove: ['w-a'] });
    expect(hasMembershipChanges(saved, pending)).toBe(true);
  });
});

describe('membershipChangeLabel', () => {
  it('labels only rows that differ from the saved state', () => {
    const saved = new Set(['w-a']);
    const pending = new Set(['w-b']);
    expect(membershipChangeLabel(saved, pending, 'w-a')).toBe('Removing');
    expect(membershipChangeLabel(saved, pending, 'w-b')).toBe('Adding');
    expect(membershipChangeLabel(saved, pending, 'w-c')).toBeNull();
  });
});

// ── Rotation R0 pre-implementation fixture — NOT currently passing coverage ──
// Targets `domain/closet/garment-availability.ts` (Package 4 of
// ROTATION_DATA_MODEL.md §7 — the pure verdict function ROTATION_
// AVAILABILITY_CONTRACT.md's pool-filter and captioning insertion points
// both call). Pure, no DB — fixtures are plain ClosetItem-shaped objects.
// Skips itself until the module exists.
import { describe, expect, it } from 'vitest';
import { tryImportPendingModule } from '../../../lib/__tests__/rotation-r0-pending-module';
import type { ClosetItem } from '@/types/closet';

type AvailabilityModule = typeof import('../garment-availability');

// ClosetItem doesn't carry these fields yet — they're ROTATION_DATA_MODEL.md
// §2's proposed Package-1 columns. This local type is the fixture's own
// forward-looking shape, not a claim the real ClosetItem type has changed.
type ClosetItemWithAvailability = ClosetItem & {
  availabilityStatus?: string | null;
  expectedAvailableAt?: string | null;
};

const availability = await tryImportPendingModule<AvailabilityModule>(() => import('../garment-availability'));
if (!availability) {
  console.warn('[Rotation R0] domain/closet/garment-availability.ts does not exist yet — skipping garment-availability.rotation-r0.test.ts.');
}

function item(overrides: Partial<ClosetItemWithAvailability> = {}): ClosetItemWithAvailability {
  return { id: 'item-1', title: 'Navy Blazer', category: 'Blazer', ...overrides } as ClosetItemWithAvailability;
}

describe.skipIf(!availability)('garment availability verdicts (Rotation R0, Workstream D scenario 13)', () => {
  it('a garment with no availabilityStatus on file is available (never entered care — see ROTATION_DATA_MODEL.md §2)', () => {
    expect(availability!.resolveAvailability(item({ availabilityStatus: null }), '2026-12-20')).toEqual({ status: 'available' });
  });

  it('a garment currently at the cleaner with a future expectedAvailableAt is unavailable as of today', () => {
    const result = availability!.resolveAvailability(
      item({ availabilityStatus: 'at-cleaner', expectedAvailableAt: '2026-12-23' }),
      '2026-12-20',
    );
    expect(result.status).toBe('unavailable');
    expect(result.expectedAvailableAt).toBe('2026-12-23');
  });

  it('a garment at the cleaner whose expectedAvailableAt has already passed is still reported unavailable, not silently assumed back (that is the reconciliation routine\'s job, not this pure function\'s)', () => {
    const result = availability!.resolveAvailability(
      item({ availabilityStatus: 'at-cleaner', expectedAvailableAt: '2026-12-10' }),
      '2026-12-20',
    );
    expect(result.status).toBe('unavailable');
  });

  it('scopeClosetItemsToAvailability filters the pool to only available items, mirroring scopeClosetItemsToWardrobe\'s shape', () => {
    const pool = [item({ id: 'a', availabilityStatus: null }), item({ id: 'b', availabilityStatus: 'at-cleaner', expectedAvailableAt: '2026-12-25' })];
    const scoped = availability!.scopeClosetItemsToAvailability(pool, '2026-12-20');
    expect(scoped.map((i: ClosetItemWithAvailability) => i.id)).toEqual(['a']);
  });
});

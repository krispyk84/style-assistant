// Garment availability resolver (Project Rotation Package 4). Two
// deliberately separate contracts live in this one module:
//
// 1. `resolveAvailability` / `scopeClosetItemsToAvailability` — the
//    MINIMAL, pure, synchronous two-state contract
//    ROTATION_AVAILABILITY_CONTRACT.md's enforcement point #1 (the
//    generation pool filter) actually needs: every generation choke
//    point already loads full ClosetItem rows, so this reads only the
//    two columns already on that row (availabilityStatus,
//    expectedAvailableAt) — zero extra DB round-trip, mirroring
//    lib/wardrobes/wardrobe-scope.ts's scopeClosetItemsToWardrobe shape.
//    Deliberately does NOT try to resolve a stale "expected back"
//    status into 'available' on its own — that is the reconciliation
//    routine's job (domain/care/reconcile-care-batches.ts), which
//    actually WRITES the new availabilityStatus once it assumes/
//    confirms a return. This function only ever reads what's already
//    been written.
//
// 2. `resolveDetailedAvailability` — the FULL ten-state contract the
//    Package 3/4 authorization asks for (available / available-future /
//    optional-care-due / mandatory-care-outstanding / awaiting-
//    professional-care / sent-out / expected-return / delayed-return /
//    manually-unavailable / unknown-historical-care), for captioning/UI
//    and the planned-outfit conflict detector — a strict refinement of
//    the same underlying data, never a second competing decision about
//    whether an item is available. Nothing in this pass calls it outside
//    its own tests (Package 5/6's job); it's defined and tested now so
//    those packages have a stable, already-reviewed contract to build on
//    — see ROTATION_PACKAGE_3_4_REPORT.md §5.

export type SimpleAvailabilityInput = {
  availabilityStatus?: string | null;
  expectedAvailableAt?: string | null;
  /** Explicit, reversible manual override (Package 4 authorization) — checked first, so it has real teeth in the one place availability actually matters (keeping a manually-flagged item out of generation pools), not just in captioning. */
  manualAvailabilityOverride?: string | null;
};

// A flat type (not a discriminated union) deliberately: the pending
// fixture this was built against reads `result.expectedAvailableAt`
// straight off a resolveAvailability() result without first narrowing on
// `result.status`, which only type-checks against a single flat shape.
export type SimpleAvailabilityVerdict = { status: 'available' | 'unavailable'; expectedAvailableAt?: string };

/**
 * Pure, literal read of the two care projection columns (plus the manual
 * override, checked first) — asOfDate is accepted for interface
 * completeness (every call site in this codebase passes an "as of" date
 * to an availability-shaped function) but deliberately does NOT change
 * the care-driven verdict: a stale 'at-cleaner' status with an
 * expectedAvailableAt already in the past still reads 'unavailable' here,
 * never silently assumed back by this function (see module comment).
 */
export function resolveAvailability(item: SimpleAvailabilityInput, _asOfDate: string): SimpleAvailabilityVerdict {
  if (item.manualAvailabilityOverride === 'unavailable') {
    return { status: 'unavailable' };
  }
  if (!item.availabilityStatus || item.availabilityStatus === 'available') {
    return { status: 'available' };
  }
  if (item.expectedAvailableAt) {
    return { status: 'unavailable', expectedAvailableAt: item.expectedAvailableAt };
  }
  return { status: 'unavailable' };
}

/**
 * Restrict a loaded closet pool to currently-available items — the
 * Package 6 generation-pipeline pool-filter entry point (enforcement
 * point #1). Compose with scopeClosetItemsToWardrobe in the same order
 * CLAUDE.md already documents for C04 (wardrobe scoping first, then
 * formality/availability), per ROTATION_AVAILABILITY_CONTRACT.md.
 */
export function scopeClosetItemsToAvailability<TItem extends SimpleAvailabilityInput>(items: TItem[], asOfDate: string): TItem[] {
  return items.filter((item) => resolveAvailability(item, asOfDate).status === 'available');
}

/**
 * Thrown (before any paid AI call, mirroring wardrobe-scope.ts's
 * CollectionCannotSupportError) when availability-filtering a pool
 * leaves it unable to support a request. Package 6's own job to
 * actually throw this at a real generation choke point — defined here
 * now as the stable interface that package will import.
 */
export class InsufficientAvailableInventoryError extends Error {
  readonly code = 'INSUFFICIENT_AVAILABLE_INVENTORY';
  constructor(detail: string) {
    super(`Not enough available pieces for that outfit right now. ${detail}`);
    this.name = 'InsufficientAvailableInventoryError';
  }
}

// ── The full ten-state contract ─────────────────────────────────────────────

export type DetailedAvailabilityState =
  | 'available'
  | 'available-future'
  | 'optional-care-due'
  | 'mandatory-care-outstanding'
  | 'awaiting-professional-care'
  | 'sent-out'
  | 'expected-return'
  | 'delayed-return'
  | 'manually-unavailable'
  | 'unknown-historical-care';

export type DetailedAvailabilityInput = {
  availabilityStatus?: string | null;
  expectedAvailableAt?: string | null;
  manualAvailabilityOverride?: string | null;
  wearsSinceClean?: number | null;
  lastWornAt?: unknown;
  lastCleanedAt?: unknown;
  /** null = no auto-threshold for this garment (accessory/unmapped category) — see domain/closet/garment-care-defaults.ts. */
  effectiveWearsBeforeClean?: number | null;
  /** Whether this garment's category's PRIMARY care step is mandatory (domain/closet/garment-care-defaults.ts's isPrimaryCareStepMandatory) — the caller resolves this from the garment's category, not this function. */
  primaryCareStepMandatory?: boolean;
};

export type DetailedAvailabilityVerdict = {
  state: DetailedAvailabilityState;
  isAvailableNow: boolean;
  expectedAvailableAt?: string;
};

/**
 * `forWearDateKey`, when given AND genuinely different from `asOfDateKey`,
 * asks "is this available FOR THAT (future) date" (e.g. a trip or Week
 * day being planned ahead) rather than "available right now" — the one
 * place this richer function legitimately diverges from
 * `resolveAvailability`'s deliberately date-insensitive verdict: a
 * garment that's currently sent out but expected back on/before a future
 * wear date resolves to `available-future` here, never blocking that
 * future plan on its own (the actual "don't silently alter an existing
 * plan" guarantee lives in lib/availability/week-plan-conflicts.ts, which
 * only ever SURFACES a conflict, never auto-resolves one). Omitting
 * `forWearDateKey` (or passing the same value as `asOfDateKey`) always
 * asks "available right now" — a stale 'at-cleaner' status whose own
 * expected date has already passed resolves to `delayed-return` for
 * THAT query, never silently promoted to available just because the
 * date passed (that promotion is reconcileCareBatchesOnLaunch's job,
 * not this pure function's).
 */
export function resolveDetailedAvailability(item: DetailedAvailabilityInput, asOfDateKey: string, forWearDateKey?: string): DetailedAvailabilityVerdict {
  if (item.manualAvailabilityOverride === 'unavailable') {
    return { state: 'manually-unavailable', isAvailableNow: false };
  }

  const status = item.availabilityStatus ?? null;

  if (status === 'awaiting-pickup') {
    return { state: 'awaiting-professional-care', isAvailableNow: true };
  }

  if (status === 'at-cleaner' || status === 'overdue-return') {
    const expected = item.expectedAvailableAt ?? undefined;
    const isFutureQuery = Boolean(forWearDateKey) && forWearDateKey !== asOfDateKey;
    if (isFutureQuery && expected && forWearDateKey! >= expected) {
      return { state: 'available-future', isAvailableNow: false, expectedAvailableAt: expected };
    }
    if (status === 'overdue-return') {
      return { state: 'delayed-return', isAvailableNow: false, ...(expected ? { expectedAvailableAt: expected } : {}) };
    }
    if (expected && asOfDateKey >= expected) {
      // Still recorded as 'at-cleaner' past its own expected date — not yet reconciled (reconcileCareBatchesOnLaunch's job, not this pure function's).
      return { state: 'delayed-return', isAvailableNow: false, expectedAvailableAt: expected };
    }
    return { state: expected ? 'expected-return' : 'sent-out', isAvailableNow: false, ...(expected ? { expectedAvailableAt: expected } : {}) };
  }

  if (status === 'in-care') {
    return { state: 'mandatory-care-outstanding', isAvailableNow: false };
  }

  // status is null/undefined/'available' -- derive from wear history.
  const hasAnyHistory = Boolean(item.wearsSinceClean) || item.lastWornAt != null || item.lastCleanedAt != null;
  if (!hasAnyHistory) {
    return { state: 'unknown-historical-care', isAvailableNow: true };
  }

  const threshold = item.effectiveWearsBeforeClean ?? null;
  const wears = item.wearsSinceClean ?? 0;
  if (threshold != null && wears >= threshold) {
    return item.primaryCareStepMandatory
      ? { state: 'mandatory-care-outstanding', isAvailableNow: false }
      : { state: 'optional-care-due', isAvailableNow: true };
  }

  return { state: 'available', isAvailableNow: true };
}

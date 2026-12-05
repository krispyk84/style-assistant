import { db } from '@/lib/db/client';
import { randomUuid } from '@/lib/uuid';
import { createTripPlan, replaceTripPlanAnchors } from '@/lib/db/repositories/trip-plans.repository';
import type { TripAnchorInput } from '@/services/trip-outfits';

export type TripPlanDraft = {
  destination: string;
  country: string;
  departureDate: string;
  returnDate: string;
  numDays: number;
  travelParty: string;
  purposes: string[];
  climateLabel: string;
  styleVibe: string;
  willSwim: boolean;
  fancyNights: boolean;
  workoutClothes: boolean;
  laundryAccess: 'Yes' | 'No' | 'Unsure';
  shoesCount: string;
  jacketsCount?: string;
  carryOnOnly: boolean;
  rewearOk?: boolean;
  activities?: string;
  dressCode?: string;
  specialNeeds?: string;
  anchorMode?: 'guided' | 'auto' | 'manual' | 'fullCloset';
};

export type TripAnchorRecord = TripAnchorInput & {
  slotId?: string;
  uploadedImageId?: string;
  imageUrl?: string;
  position?: number;
};

/**
 * Fire-and-forget draft backup, now written to the on-device tripPlans
 * table instead of the backend (local-first migration) -- nothing in the
 * app reads this back; the real in-progress-trip flow runs entirely
 * through lib/trip-draft-storage.ts. Kept purely so a future screen could
 * resume an abandoned draft, same as the backend version always was.
 */
export async function saveTripPlanDraft(draft: TripPlanDraft): Promise<string | null> {
  try {
    const now = new Date();
    return await createTripPlan(
      {
        id: randomUuid(),
        destination: draft.destination,
        country: draft.country,
        departureDate: draft.departureDate,
        returnDate: draft.returnDate,
        numDays: draft.numDays,
        travelParty: draft.travelParty,
        purposes: draft.purposes,
        climateLabel: draft.climateLabel,
        styleVibe: draft.styleVibe,
        willSwim: draft.willSwim,
        fancyNights: draft.fancyNights,
        workoutClothes: draft.workoutClothes,
        laundryAccess: draft.laundryAccess,
        shoesCount: draft.shoesCount,
        jacketsCount: draft.jacketsCount,
        carryOnOnly: draft.carryOnOnly,
        rewearOk: draft.rewearOk,
        activities: draft.activities,
        dressCode: draft.dressCode,
        specialNeeds: draft.specialNeeds,
        anchorMode: draft.anchorMode,
        status: 'draft',
        createdAt: now,
        updatedAt: now,
      },
      db,
    );
  } catch {
    return null;
  }
}

/** Save final anchor selections for a plan (called before generation). */
export async function saveTripPlanAnchors(
  planId: string,
  anchorMode: 'guided' | 'auto' | 'manual' | 'fullCloset',
  anchors: TripAnchorRecord[],
): Promise<boolean> {
  try {
    const now = new Date();
    await replaceTripPlanAnchors(
      planId,
      anchors.map((anchor, index) => ({
        id: randomUuid(),
        tripPlanId: planId,
        slotId: anchor.slotId,
        label: anchor.label,
        category: anchor.category,
        source: anchor.source,
        closetItemId: anchor.closetItemId,
        imagePath: anchor.imageUrl,
        rationale: anchor.rationale,
        position: anchor.position ?? index,
        createdAt: now,
        updatedAt: now,
      })),
      anchorMode,
      db,
    );
    return true;
  } catch {
    return false;
  }
}

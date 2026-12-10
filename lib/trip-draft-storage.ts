import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'style-assistant/trip-draft';

type PendingAnchorInput = {
  slotId?: string;
  label: string;
  category: string;
  source: 'closet' | 'camera' | 'library' | 'ai_suggested';
  closetItemId?: string;
  uploadedImageId?: string;
  imageUrl?: string;
  rationale?: string;
};

export type TripDraft = {
  draftId: string;
  // Destination
  destinationLabel: string;
  country: string;
  lat?: number;
  lng?: number;
  destinationId?: string;
  // Dates
  departureDate: string;   // YYYY-MM-DD
  returnDate: string;      // YYYY-MM-DD
  numDays: number;         // inclusive day count
  // Trip details
  travelParty: string;
  purposes: string[];
  // Climate
  climateLabel: string;
  avgHighC?: number;
  avgLowC?: number;
  tempBand?: string;
  precipChar?: string;
  packingTag?: string;
  dressSeason?: string;
  // Context
  activities?: string;
  dressCode?: string;
  styleVibe: string;
  // Smart packing
  willSwim: boolean;
  fancyNights: boolean;
  workoutClothes: boolean;
  laundryAccess: 'Yes' | 'No' | 'Unsure';
  shoesCount: string;
  jacketsCount?: string;
  carryOnOnly: boolean;
  rewearOk?: boolean;
  specialNeeds?: string;
  /** Per-day formality picker (0-based day index → tier), defaults to 'casual' for any day not explicitly set. */
  dayFormality?: Record<number, 'casual' | 'smart-casual' | 'business'>;
  /** Day-by-day summaries extracted from an uploaded itinerary PDF on the Plans step, already filtered to the overlap with this trip's own destination/dates, and reviewed/edited by the user. */
  itineraryDays?: { date: string; summary: string }[];
  // Anchors saved just before progressive generation starts
  pendingAnchors?: PendingAnchorInput[];
  pendingAnchorMode?: 'guided' | 'auto' | 'manual' | 'fullCloset';
  /**
   * Wardrobe (collection) this trip is constrained to (C04, extended to
   * every anchor mode in the wardrobe-aware generation pass) — set on
   * TripModeScreen's "Use pieces from" selector, which now applies
   * regardless of mode: it scopes the AI-selected closet pool for "From
   * My Closet", and the Guided/Anchors candidate pool everywhere else
   * (useTripAnchorData.ts). Null/absent means All my closet. Carried onto
   * the stored trip plan so regenerate/variants keep the same scope.
   */
  collectionId?: string | null;
  // Meta
  createdAt: string;
};

export const tripDraftStorage = {
  async save(draft: TripDraft): Promise<void> {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  },

  async load(): Promise<TripDraft | null> {
    const raw = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
    if (!raw) return null;
    try { return JSON.parse(raw) as TripDraft; } catch { return null; }
  },

  async clear(): Promise<void> {
    await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  },
};

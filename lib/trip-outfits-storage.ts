import AsyncStorage from '@react-native-async-storage/async-storage';

import type { TripOutfitDay } from '@/services/trip-outfits';

const STORAGE_KEY = 'style-assistant/trip-outfits';

export type StoredTripPlan = {
  tripId: string;
  destination: string;
  country: string;
  departureDate?: string;  // YYYY-MM-DD
  returnDate?: string;     // YYYY-MM-DD
  travelParty?: string;
  climateLabel: string;
  avgHighC?: number;
  avgLowC?: number;
  styleVibe: string;
  purposes: string[];
  activities?: string;
  dressCode?: string;
  /**
   * Wardrobe (collection) this trip's fullCloset generation is constrained
   * to (C04) — copied from the trip draft at generation time. Regenerate
   * and variants read it from here (the draft is cleared once generation
   * completes). Null/absent means All my closet.
   */
  collectionId?: string | null;
  days: TripOutfitDay[];
  generatedAt: string;
};

export const tripOutfitsStorage = {
  async save(plan: StoredTripPlan): Promise<void> {
    const raw = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
    const map: Record<string, StoredTripPlan> = raw ? JSON.parse(raw) : {};
    map[plan.tripId] = plan;
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  },

  async load(tripId: string): Promise<StoredTripPlan | null> {
    const raw = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
    if (!raw) return null;
    const map: Record<string, StoredTripPlan> = JSON.parse(raw);
    return map[tripId] ?? null;
  },

  async updateDay(tripId: string, updatedDay: TripOutfitDay): Promise<void> {
    const raw = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
    if (!raw) return;
    const map: Record<string, StoredTripPlan> = JSON.parse(raw);
    const plan = map[tripId];
    if (!plan) return;
    // Match by id first; fall back to dayIndex so an edit is never silently
    // dropped when the id changed (a regenerated day used to get a new id).
    // If neither matches, append — the edit is real, losing it is worse
    // than an extra entry.
    const hasIdMatch = plan.days.some((d) => d.id === updatedDay.id);
    const matches = (d: TripOutfitDay) =>
      hasIdMatch ? d.id === updatedDay.id : d.dayIndex === updatedDay.dayIndex;
    plan.days = plan.days.some(matches)
      ? plan.days.map((d) => (matches(d) ? updatedDay : d))
      : [...plan.days, updatedDay];
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  },

  async appendDay(tripId: string, day: TripOutfitDay): Promise<void> {
    const raw = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
    if (!raw) return;
    const map: Record<string, StoredTripPlan> = JSON.parse(raw);
    const plan = map[tripId];
    if (!plan) return;
    // Replace if already exists (idempotent), otherwise append
    const exists = plan.days.some((d) => d.id === day.id);
    plan.days = exists ? plan.days.map((d) => (d.id === day.id ? day : d)) : [...plan.days, day];
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  },
};

export type ProfileDto = {
  id: string;
  name: string;
  gender: string;
  heightCm: number;
  weightKg: number;
  fitPreference: string;
  stylePreference: string;
  budget: string;
  hairColor: string;
  skinTone: string;
  summerBottomPreference: string;
  temperatureUnit: string;
  bodyType: string | null;
  weightDistribution: string | null;
  fitTendency: string | null;
  /** Public HTTPS URL of the user's saved identity-reference photo, when they've set one — see domain/ai-prompts/identity-reference.ts. */
  headshotImageUrl: string | null;
  notes: string | null;
  onboardingCompleted: boolean;
  createdAt: string;
  updatedAt: string;
};

export type GetProfileResponse = ProfileDto | null;

export type UpsertProfileRequest = {
  name: string;
  gender: string;
  heightCm: number;
  weightKg: number;
  fitPreference: string;
  stylePreference: string;
  budget: string;
  hairColor: string;
  skinTone: string;
  summerBottomPreference: string;
  temperatureUnit: string;
  bodyType?: string;
  weightDistribution?: string;
  fitTendency?: string;
  headshotImageUrl?: string | null;
  notes?: string;
  onboardingCompleted: boolean;
};

export type UpsertProfileResponse = ProfileDto;

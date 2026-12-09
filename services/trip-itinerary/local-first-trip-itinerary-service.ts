// Local-first replacement for api-trip-itinerary-service.ts, as part of
// the local-first migration's R4-B extraction (POST /trip-itinerary/extract).
// Same TripItineraryService interface — app/(app)/useItineraryUpload.ts
// is unchanged. The PDF goes to the Responses API as an input_file via
// lib/trips-ai/itinerary-extraction-service.ts (no on-device PDF parser,
// no backend call); the BYOK Keychain OpenAI key is the only credential
// involved. Errors map to the same ApiResponse shape the API service
// returned: AiRequestError keeps its own code (e.g. OPENAI_API_KEY_MISSING
// when no key is stored yet), while file/size failures surface the
// extraction service's user-facing message under ITINERARY_EXTRACTION_FAILED.

import { AiRequestError } from '@/lib/ai/ai-request-error';
import { extractItineraryDaysLocally } from '@/lib/trips-ai/itinerary-extraction-service';
import type { TripItineraryService } from './trip-itinerary-service';

export const localFirstTripItineraryService: TripItineraryService = {
  async extractItinerary(input) {
    try {
      const data = await extractItineraryDaysLocally({
        file: input.file,
        destination: input.destination,
        departureDate: input.departureDate,
        returnDate: input.returnDate,
      });
      return { success: true, data, error: null };
    } catch (error) {
      if (error instanceof AiRequestError) {
        return { success: false, data: null, error: { code: error.code, message: error.message } };
      }
      return {
        success: false,
        data: null,
        error: {
          code: 'ITINERARY_EXTRACTION_FAILED',
          message: error instanceof Error ? error.message : 'Could not read that itinerary. Please try again.',
        },
      };
    }
  },
};

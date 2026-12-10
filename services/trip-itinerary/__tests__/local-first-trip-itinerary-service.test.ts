import { describe, expect, it, vi, beforeEach } from 'vitest';

import { AiRequestError } from '@/lib/ai/ai-request-error';
import { localFirstTripItineraryService } from '../local-first-trip-itinerary-service';

// R4-B: the service wrapper keeps the TripItineraryService interface
// (useItineraryUpload.ts is unchanged) and maps extraction failures to
// the ApiResponse shape the API service returned.
const extractMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/trips-ai/itinerary-extraction-service', () => ({
  extractItineraryDaysLocally: extractMock,
}));

const INPUT = {
  file: { uri: 'file://itinerary.pdf', fileName: 'itinerary.pdf', mimeType: 'application/pdf' },
  destination: 'Paris, France',
  departureDate: '2026-09-23',
  returnDate: '2026-09-27',
};

beforeEach(() => {
  extractMock.mockReset();
});

describe('localFirstTripItineraryService.extractItinerary', () => {
  it('forwards the picked file and trip window, and returns the filtered days', async () => {
    extractMock.mockResolvedValue({ days: [{ date: '2026-09-24', summary: 'Conference all day' }], excludedCount: 1 });

    const response = await localFirstTripItineraryService.extractItinerary(INPUT);

    expect(extractMock).toHaveBeenCalledTimes(1);
    expect(extractMock).toHaveBeenCalledWith(INPUT);
    expect(response).toEqual({
      success: true,
      data: { days: [{ date: '2026-09-24', summary: 'Conference all day' }], excludedCount: 1 },
      error: null,
    });
  });

  it('keeps an AiRequestError code and message (e.g. missing BYOK key)', async () => {
    extractMock.mockRejectedValue(new AiRequestError('OPENAI_API_KEY_MISSING', 'Add your OpenAI API key in Settings to use AI features.'));

    const response = await localFirstTripItineraryService.extractItinerary(INPUT);

    expect(response).toEqual({
      success: false,
      data: null,
      error: { code: 'OPENAI_API_KEY_MISSING', message: 'Add your OpenAI API key in Settings to use AI features.' },
    });
  });

  it('maps file/size failures to ITINERARY_EXTRACTION_FAILED with the user-facing message', async () => {
    extractMock.mockRejectedValue(new Error('That PDF is too large — itineraries must be under 8 MB.'));

    const response = await localFirstTripItineraryService.extractItinerary(INPUT);

    expect(response).toEqual({
      success: false,
      data: null,
      error: { code: 'ITINERARY_EXTRACTION_FAILED', message: 'That PDF is too large — itineraries must be under 8 MB.' },
    });
  });

  it('falls back to a generic message for a non-Error failure', async () => {
    extractMock.mockRejectedValue('boom');

    const response = await localFirstTripItineraryService.extractItinerary(INPUT);

    expect(response).toEqual({
      success: false,
      data: null,
      error: { code: 'ITINERARY_EXTRACTION_FAILED', message: 'Could not read that itinerary. Please try again.' },
    });
  });
});

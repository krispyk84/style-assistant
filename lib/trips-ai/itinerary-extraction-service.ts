// On-device port of backend/src/modules/trip-itinerary/trip-itinerary.service.ts's
// extractItineraryDays, as part of the local-first migration's R4-B
// extraction (POST /trip-itinerary/extract).
//
// One deliberate difference from the backend, and the reason this file
// exists instead of a text-extraction port: there is no on-device PDF
// text extraction, and none is added (no PDF parser — pdfjs-dist under
// Hermes is fragile, and parsing is not needed). The PDF itself is sent
// to the Responses API as an input_file (base64 file_data) and the model
// reads the pages directly. Behaviour change vs the backend V1 contract:
// scanned/image-only PDFs now START working (the model reads page
// images), so the backend's PDF_NO_TEXT rejection no longer applies —
// that is an improvement, but a V1 contract change; surfaced here as a
// note, not hidden. Unreadable or oversized files still fail with a
// clear, user-facing error instead of reaching the API.
//
// The PDF is never persisted — read once for extraction and discarded,
// same "process then discard" privacy pattern as the backend route and
// the stylist voice-brief recording. Uses only the BYOK Keychain OpenAI
// key (via openAiClient) — no developer-owned secret, no API gateway.
// One createStructuredResponse call per PDF, model gpt-4o-mini (the
// backend's OPENAI_RESPONSES_MODEL default), reusing
// buildItineraryExtractionPrompt + itineraryExtractionResponseSchema
// verbatim. The trip-window filtering is the shared pure function in
// domain/trips/itinerary-filter.ts.

import { File } from 'expo-file-system';

import { openAiClient } from '@/lib/ai/openai-client';
import { buildItineraryExtractionPrompt, itineraryExtractionResponseSchema } from '@/domain/ai-prompts/trip-itinerary.prompts';
import { filterItineraryDaysToTripWindow, type ItineraryExtractionResult } from '@/domain/trips/itinerary-filter';

// Mirrors the backend's upload guard exactly: multer's fileSize limit is
// storageConfig.maxFileSizeBytes = STORAGE_MAX_FILE_SIZE_MB * 1024 * 1024,
// and STORAGE_MAX_FILE_SIZE_MB defaults to 8 (backend/src/config/env.ts).
// A larger PDF costs the user more tokens per page (each page is also
// sent as an image) and risks the request failing outright — reject it
// on-device with a clear message before any bytes leave the device.
export const MAX_ITINERARY_PDF_SIZE_BYTES = 8 * 1024 * 1024;

export type ExtractItineraryDaysLocallyInput = {
  file: { uri: string; fileName: string; mimeType: string };
  destination: string;
  departureDate: string; // YYYY-MM-DD
  returnDate: string; // YYYY-MM-DD
};

export async function extractItineraryDaysLocally(input: ExtractItineraryDaysLocallyInput): Promise<ItineraryExtractionResult> {
  const file = new File(input.file.uri);
  if (!file.exists) {
    throw new Error('Could not read this PDF. Please try picking it again.');
  }
  // File.size is 0 when the file does not exist or cannot be read — the
  // exists check above rules out the former, so 0 here means an empty
  // file, which is not a readable itinerary.
  if (file.size === 0) {
    throw new Error('Could not read this PDF. Please try a different file.');
  }
  if (file.size > MAX_ITINERARY_PDF_SIZE_BYTES) {
    throw new Error('That PDF is too large — itineraries must be under 8 MB.');
  }

  let base64: string;
  try {
    // Async read (not base64Sync): an 8 MB file must not block the JS
    // thread while it is encoded.
    base64 = await file.base64();
  } catch {
    throw new Error('Could not read this PDF. Please try a different file.');
  }

  const { instructions, userContent, jsonSchema } = buildItineraryExtractionPrompt({
    filename: input.file.fileName,
    fileData: base64,
  });
  const result = await openAiClient.createStructuredResponse({
    schema: itineraryExtractionResponseSchema,
    jsonSchema,
    instructions,
    userContent,
    model: 'gpt-4o-mini',
    feature: 'trip-itinerary-extraction',
  });

  return filterItineraryDaysToTripWindow(result.days, {
    destination: input.destination,
    departureDate: input.departureDate,
    returnDate: input.returnDate,
  });
}

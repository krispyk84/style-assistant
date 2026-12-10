import { promises as fs } from 'node:fs';

import pdfParse from 'pdf-parse';

import { openAiClient } from '../../ai/openai-client.js';
import { buildItineraryExtractionPrompt, itineraryExtractionResponseSchema, type ItineraryExtractionResponse } from '../../ai/prompts/trip-itinerary.prompts.js';
import { filterItineraryDaysToTripWindow, type ExtractedItineraryDay, type ItineraryExtractionResult } from '@vesture/domain/trips/itinerary-filter.js';
import { HttpError } from '../../lib/http-error.js';

// filterItineraryDaysToTripWindow now lives in domain/trips/itinerary-filter.ts
// (pure logic, shared with the on-device extraction service) — this file
// re-exports it so the existing backend import path and test keep working
// unchanged until the backend is retired (R7).
export { filterItineraryDaysToTripWindow };
export type { ExtractedItineraryDay, ItineraryExtractionResult };

// ── Itinerary PDF upload ("Plans" step, Trip Planner) ────────────────────────
//
// The uploaded PDF is read once for text extraction and never persisted —
// same "process then discard" privacy pattern as the stylist voice-brief
// recording (stylist-brief.service.ts). The caller (route) is responsible
// for deleting multer's temp file in a finally block regardless of outcome.
//
// V1 scope: text-layer PDFs only — no OCR for scanned/image-based documents.

type ExtractInput = {
  filePath: string;
  destination: string;
  departureDate: string;
  returnDate: string;
  supabaseUserId: string;
};

export const tripItineraryService = {
  async extractItineraryDays({ filePath, destination, departureDate, returnDate, supabaseUserId }: ExtractInput): Promise<ItineraryExtractionResult> {
    const fileBuffer = await fs.readFile(filePath);

    let text: string;
    try {
      const parsed = await pdfParse(fileBuffer);
      text = parsed.text.trim();
    } catch {
      throw new HttpError(400, 'PDF_UNREADABLE', 'Could not read this PDF. Please try a different file.');
    }

    if (!text) {
      throw new HttpError(400, 'PDF_NO_TEXT', 'Could not find any text in this PDF — scanned or image-only itineraries aren\'t supported yet. You can still fill in your plans manually.');
    }

    const { instructions, userContent, jsonSchema } = buildItineraryExtractionPrompt(text);
    const result: ItineraryExtractionResponse = await openAiClient.createStructuredResponse({
      schema: itineraryExtractionResponseSchema,
      jsonSchema,
      instructions,
      userContent,
      supabaseUserId,
      feature: 'trip-itinerary-extraction',
    });

    return filterItineraryDaysToTripWindow(result.days, { destination, departureDate, returnDate });
  },
};

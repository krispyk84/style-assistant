import { describe, expect, it } from 'vitest';

import { buildItineraryExtractionPrompt, itineraryExtractionResponseSchema } from '../trip-itinerary.prompts';

// R4-B: the prompt builder takes either extracted text (the backend
// path, via pdf-parse) or the PDF file itself (the on-device path —
// Responses API input_file, no PDF parser). Instructions and schema
// are identical for both; only the user content differs.
describe('buildItineraryExtractionPrompt', () => {
  it('includes the itinerary text in the user content (text form)', () => {
    const { userContent } = buildItineraryExtractionPrompt('Conference confirmation: Sept 24, Paris.');
    expect(userContent).toEqual([{ type: 'input_text', text: 'Itinerary document text:\n\nConference confirmation: Sept 24, Paris.' }]);
  });

  it('attaches the PDF itself as an input_file (file form)', () => {
    const { userContent } = buildItineraryExtractionPrompt({ filename: 'itinerary.pdf', fileData: 'JVBERi0xLjQK' });
    expect(userContent).toEqual([
      { type: 'input_text', text: 'Itinerary document (PDF file attached). Extract the day-by-day breakdown from it.' },
      { type: 'input_file', filename: 'itinerary.pdf', file_data: 'JVBERi0xLjQK' },
    ]);
  });

  it('reuses the same instructions and schema for both forms', () => {
    const fromText = buildItineraryExtractionPrompt('some text');
    const fromFile = buildItineraryExtractionPrompt({ filename: 'a.pdf', fileData: 'AAA' });
    expect(fromFile.instructions).toBe(fromText.instructions);
    expect(fromFile.jsonSchema).toEqual(fromText.jsonSchema);
    expect(fromFile.jsonSchema.name).toBe('itinerary_extraction');
  });

  it('requires date/location/summary on every extracted day, with no extra properties', () => {
    const { jsonSchema } = buildItineraryExtractionPrompt('some text');
    const dayItem = (jsonSchema.schema.properties as any).days.items;
    expect(dayItem.required).toEqual(['date', 'location', 'summary']);
    expect(dayItem.additionalProperties).toBe(false);
  });
});

describe('itineraryExtractionResponseSchema', () => {
  it('accepts a well-formed extraction response', () => {
    const result = itineraryExtractionResponseSchema.safeParse({
      days: [{ date: '2026-09-24', location: 'Paris', summary: 'Conference all day' }],
    });
    expect(result.success).toBe(true);
  });

  it('accepts an empty days array (nothing extractable)', () => {
    const result = itineraryExtractionResponseSchema.safeParse({ days: [] });
    expect(result.success).toBe(true);
  });

  it('rejects a day missing a required field', () => {
    const result = itineraryExtractionResponseSchema.safeParse({
      days: [{ date: '2026-09-24', summary: 'Missing location' }],
    });
    expect(result.success).toBe(false);
  });
});

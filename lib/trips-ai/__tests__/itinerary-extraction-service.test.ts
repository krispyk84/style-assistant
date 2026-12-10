import { describe, expect, it, vi, beforeEach } from 'vitest';

import { AiRequestError } from '@/lib/ai/ai-request-error';
import { buildItineraryExtractionPrompt, itineraryExtractionResponseSchema } from '@/domain/ai-prompts/trip-itinerary.prompts';
import { MAX_ITINERARY_PDF_SIZE_BYTES, extractItineraryDaysLocally } from '../itinerary-extraction-service';

// ── What this file is ───────────────────────────────────────────────────────
//
// R4-B: proves the on-device extraction path — the picked PDF is read
// with expo-file-system's new File API and sent to the Responses API as
// an input_file (no on-device PDF parser), reusing the shared prompt
// builder + schema verbatim, with the backend's file-size guard mirrored
// on-device and the trip-window filter applied to the result. The live
// OpenAI call itself cannot run here (no BYOK key on this VM) — the
// client is mocked and the real call is a device-verification item.
//
// expo-file-system cannot load under vitest (it transitively pulls in
// react-native, whose Flow syntax the transform cannot parse), so the
// module is mocked at the boundary; the mock File reads from a hoisted
// mutable state so each test can set exists/size/base64 independently.
const fileState = vi.hoisted(() => ({ exists: true, size: 1024, base64: 'JVBERi0xLjQK', lastUri: '' }));
const base64Mock = vi.hoisted(() => vi.fn(async () => fileState.base64));

vi.mock('expo-file-system', () => ({
  File: class MockFile {
    uri: string;
    constructor(uri: string) {
      this.uri = uri;
      fileState.lastUri = uri;
    }
    get exists(): boolean {
      return fileState.exists;
    }
    get size(): number {
      return fileState.size;
    }
    base64 = base64Mock;
  },
}));

const createStructuredResponseMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/ai/openai-client', () => ({
  openAiClient: { createStructuredResponse: createStructuredResponseMock },
}));

const INPUT = {
  file: { uri: 'file://itinerary.pdf', fileName: 'itinerary.pdf', mimeType: 'application/pdf' },
  destination: 'Paris, France',
  departureDate: '2026-09-23',
  returnDate: '2026-09-27',
};

beforeEach(() => {
  fileState.exists = true;
  fileState.size = 1024;
  fileState.base64 = 'JVBERi0xLjQK';
  fileState.lastUri = '';
  base64Mock.mockClear();
  base64Mock.mockImplementation(async () => fileState.base64);
  createStructuredResponseMock.mockReset();
  createStructuredResponseMock.mockResolvedValue({
    days: [
      { date: '2026-09-24', location: 'Paris', summary: 'Conference all day' },
      { date: '2026-01-01', location: 'Tokyo', summary: 'Unrelated trip' },
    ],
  });
});

describe('extractItineraryDaysLocally', () => {
  it('sends the PDF itself as an input_file, reusing the shared prompt and schema, model gpt-4o-mini', async () => {
    const result = await extractItineraryDaysLocally(INPUT);

    expect(fileState.lastUri).toBe('file://itinerary.pdf');
    expect(createStructuredResponseMock).toHaveBeenCalledTimes(1);
    const call = createStructuredResponseMock.mock.calls[0]![0];
    expect(call.schema).toBe(itineraryExtractionResponseSchema);
    expect(call.jsonSchema.name).toBe('itinerary_extraction');
    expect(call.instructions).toBe(buildItineraryExtractionPrompt('any text').instructions);
    expect(call.userContent).toEqual([
      { type: 'input_text', text: 'Itinerary document (PDF file attached). Extract the day-by-day breakdown from it.' },
      { type: 'input_file', filename: 'itinerary.pdf', file_data: 'JVBERi0xLjQK' },
    ]);
    expect(call.model).toBe('gpt-4o-mini');
    expect(call.feature).toBe('trip-itinerary-extraction');

    // Trip-window filtering applied to the AI result.
    expect(result.days).toEqual([{ date: '2026-09-24', summary: 'Conference all day' }]);
    expect(result.excludedCount).toBe(1);
  });

  it('allows a file exactly at the size limit', async () => {
    fileState.size = MAX_ITINERARY_PDF_SIZE_BYTES;
    await extractItineraryDaysLocally(INPUT);
    expect(createStructuredResponseMock).toHaveBeenCalledTimes(1);
  });

  it('rejects an oversized file before any AI call (mirrors the backend 8 MB guard)', async () => {
    fileState.size = MAX_ITINERARY_PDF_SIZE_BYTES + 1;
    await expect(extractItineraryDaysLocally(INPUT)).rejects.toThrow(/too large.*8 MB/);
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });

  it('rejects a missing file with a clear error and no AI call', async () => {
    fileState.exists = false;
    await expect(extractItineraryDaysLocally(INPUT)).rejects.toThrow(/Could not read this PDF/);
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });

  it('rejects an empty file with a clear error and no AI call', async () => {
    fileState.size = 0;
    await expect(extractItineraryDaysLocally(INPUT)).rejects.toThrow(/Could not read this PDF/);
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });

  it('rejects an unreadable file with a clear error and no AI call', async () => {
    base64Mock.mockRejectedValueOnce(new Error('read failed'));
    await expect(extractItineraryDaysLocally(INPUT)).rejects.toThrow(/Could not read this PDF/);
    expect(createStructuredResponseMock).not.toHaveBeenCalled();
  });

  it('lets AI errors through for the service layer to map (e.g. missing BYOK key)', async () => {
    createStructuredResponseMock.mockRejectedValueOnce(
      new AiRequestError('OPENAI_API_KEY_MISSING', 'Add your OpenAI API key in Settings to use AI features.'),
    );
    await expect(extractItineraryDaysLocally(INPUT)).rejects.toBeInstanceOf(AiRequestError);
  });
});

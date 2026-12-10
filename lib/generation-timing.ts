// Generation timing recorder (Corrective Pass Phase 2, P1 decoupling).
//
// A small in-memory ring buffer keyed by requestId, capturing WHEN each
// stage of a generation happened so a real-device before/after run can
// prove the decoupling actually shortened time-to-first-recommendation
// instead of claiming it from code alone (Phase 1 latency report §4).
//
// Privacy rule: entries carry stage names, ids, durations, model ids, and
// outcome codes ONLY — never wardrobe/profile/prompt content, never image
// data. The `detail` field is typed to scalars for that reason; callers
// must not pass prompt text, item descriptions, or base64 through it.
//
// In __DEV__ every record is console-logged. The completed record is
// persisted to AsyncStorage (dynamic import — this module must stay
// importable under vitest, where AsyncStorage is unavailable) so it
// survives the session and can be exported from a real device.

export type GenerationTimingStage =
  | 'request-submitted'
  | 'styling-initiated'
  | 'recommendation-available'
  | 'validation-complete'
  | 'wardrobe-resolution-complete'
  | 'recommendation-ready'
  | 'illustration-initiated'
  | 'illustration-image-returned'
  | 'illustration-saved'
  | 'illustration-complete'
  | 'persistence-complete'
  | 'generation-complete';

export type GenerationTimingEntry = {
  requestId: string;
  tier?: string;
  slotIndex?: number;
  stage: GenerationTimingStage;
  /** Wall-clock ms (Date.now()) — durations are derived between entries. */
  at: number;
  /** Duration of the stage that just completed, in ms, when measured. */
  durationMs?: number;
  /** Model id that served the stage (e.g. the text or image model). */
  model?: string;
  /** Outcome code for terminal stages (e.g. 'ready', 'failed', 'cancelled'). */
  outcome?: string;
  /** Ids / counts / flags only — never prompt, wardrobe, profile, or image content. */
  detail?: Record<string, string | number | boolean>;
};

/** Ring-buffer bounds: old entries drop off rather than growing without limit. */
export const GENERATION_TIMING_MAX_ENTRIES_PER_REQUEST = 200;
export const GENERATION_TIMING_MAX_TRACKED_REQUESTS = 20;

export const GENERATION_TIMING_STORAGE_KEY_PREFIX = 'style-assistant/generation-timing/';

const buffers = new Map<string, GenerationTimingEntry[]>();

function isDev(): boolean {
  return (globalThis as { __DEV__?: boolean }).__DEV__ === true;
}

/**
 * Records one stage for a request. Returns the entry. Never throws and
 * never records content — see the module header.
 */
export function record(
  stage: GenerationTimingStage,
  opts: {
    requestId: string;
    tier?: string;
    slotIndex?: number;
    durationMs?: number;
    model?: string;
    outcome?: string;
    detail?: Record<string, string | number | boolean>;
  },
): GenerationTimingEntry {
  const entry: GenerationTimingEntry = {
    requestId: opts.requestId,
    ...(opts.tier !== undefined ? { tier: opts.tier } : {}),
    ...(opts.slotIndex !== undefined ? { slotIndex: opts.slotIndex } : {}),
    stage,
    at: Date.now(),
    ...(opts.durationMs !== undefined ? { durationMs: opts.durationMs } : {}),
    ...(opts.model !== undefined ? { model: opts.model } : {}),
    ...(opts.outcome !== undefined ? { outcome: opts.outcome } : {}),
    ...(opts.detail !== undefined ? { detail: { ...opts.detail } } : {}),
  };

  let buffer = buffers.get(opts.requestId);
  if (!buffer) {
    if (buffers.size >= GENERATION_TIMING_MAX_TRACKED_REQUESTS) {
      // Evict the oldest-tracked request entirely — bounded memory wins
      // over keeping a stale record around.
      const oldest = buffers.keys().next().value;
      if (oldest !== undefined) buffers.delete(oldest);
    }
    buffer = [];
    buffers.set(opts.requestId, buffer);
  }
  buffer.push(entry);
  if (buffer.length > GENERATION_TIMING_MAX_ENTRIES_PER_REQUEST) {
    buffer.splice(0, buffer.length - GENERATION_TIMING_MAX_ENTRIES_PER_REQUEST);
  }

  if (isDev()) {
    console.log('[generation-timing]', entry.stage, {
      requestId: entry.requestId,
      ...(entry.tier ? { tier: entry.tier } : {}),
      ...(entry.durationMs !== undefined ? { durationMs: entry.durationMs } : {}),
      ...(entry.outcome ? { outcome: entry.outcome } : {}),
    });
  }

  return entry;
}

/** A copy of the recorded stages for a request, in record order. Empty when nothing was recorded. */
export function getTimings(requestId: string): GenerationTimingEntry[] {
  return [...(buffers.get(requestId) ?? [])];
}

/** Drops the in-memory record for one request, or every request when called with no argument. */
export function clear(requestId?: string): void {
  if (requestId === undefined) {
    buffers.clear();
    return;
  }
  buffers.delete(requestId);
}

/**
 * Persists the completed record for a request to AsyncStorage so it
 * survives the session and can be exported from a real device. Never
 * throws — storage is best-effort (unavailable under vitest / on a
 * device without storage, the in-memory record is still there).
 */
export async function persistTimings(requestId: string): Promise<void> {
  try {
    const entries = getTimings(requestId);
    if (entries.length === 0) return;
    const { default: AsyncStorage } = await import('@react-native-async-storage/async-storage');
    await AsyncStorage.setItem(`${GENERATION_TIMING_STORAGE_KEY_PREFIX}${requestId}`, JSON.stringify(entries));
  } catch {
    // Best-effort debug persistence only — a storage failure must never
    // fail a generation.
  }
}

/** Reads back a persisted record (see persistTimings), or null when none was stored. */
export async function loadPersistedTimings(requestId: string): Promise<GenerationTimingEntry[] | null> {
  try {
    const { default: AsyncStorage } = await import('@react-native-async-storage/async-storage');
    const raw = await AsyncStorage.getItem(`${GENERATION_TIMING_STORAGE_KEY_PREFIX}${requestId}`);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GenerationTimingEntry[]) : null;
  } catch {
    return null;
  }
}

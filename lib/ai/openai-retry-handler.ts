// On-device port of backend/src/ai/openai-retry-handler.ts -- see
// openai-response-parser.ts's header comment for why this is a deliberate,
// documented duplication rather than a shared module.

import { AiRequestError } from './ai-request-error';

export const MAX_RETRIES = 2;

export type WithRetryOptions = {
  /** Number of retries after the initial attempt. 0 = single attempt, no retry. */
  maxRetries: number;
  timeoutMs: number;
  feature?: string;
  timeoutCode: string;
  timeoutMessage: string;
  unavailableCode: string;
  unavailableMessage: string;
};

/**
 * Wraps an async operation with per-attempt AbortController timeout and
 * exponential-backoff retry. Same retry policy as the backend's version:
 *   - AiRequestError, retryable=true -> retry if attempts remain
 *   - AiRequestError, retryable=false (default) -> re-throw immediately
 *   - AbortError (timeout fired) -> retry if attempts remain, else throw
 *   - Any other error -> throw immediately, no retry
 */
export async function withRetry<T>(
  options: WithRetryOptions,
  fn: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  let lastRetryableError: AiRequestError | undefined;

  for (let attempt = 0; attempt <= options.maxRetries; attempt++) {
    if (attempt > 0) {
      const delayMs = 1000 * 2 ** (attempt - 1); // 1s, 2s, …
      console.warn('[openai] request failed, retrying', { feature: options.feature, attempt, delayMs, retryReason: lastRetryableError?.code });
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs);

    try {
      return await fn(controller.signal);
    } catch (error) {
      if (error instanceof AiRequestError) {
        if (error.retryable && attempt < options.maxRetries) {
          lastRetryableError = error;
          continue;
        }
        throw error;
      }

      if (error instanceof Error && error.name === 'AbortError') {
        continue;
      }

      console.error('[openai] unexpected client failure', { error });
      throw new AiRequestError(options.unavailableCode, options.unavailableMessage);
    } finally {
      clearTimeout(timeout);
    }
  }

  console.error('[openai] request timed out after all retries', { feature: options.feature, attempts: options.maxRetries + 1 });
  throw new AiRequestError(options.timeoutCode, options.timeoutMessage);
}

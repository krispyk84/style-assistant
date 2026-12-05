// Frontend AI request error -- a simplified port of
// backend/src/lib/http-error.ts's HttpError for on-device use. Deliberately
// drops `statusCode` (there's no Express response to shape here, only a
// screen to show an error on) but keeps `code` and `retryable`, which is
// the part the retry/parsing logic actually depends on.
//
// This is a conscious, documented duplication of backend logic, not an
// oversight -- this codebase already has precedent for it (see
// domain/closet/closet-taxonomy.ts's header comment on its relationship to
// lib/closet-match-taxonomy.ts). Porting this struct instead of modifying
// backend/src/lib/http-error.ts avoids any risk to the still-running
// backend (which 38 files depend on) for logic that becomes dead code
// entirely once the backend is retired.
export class AiRequestError extends Error {
  code: string;
  retryable: boolean;

  constructor(code: string, message: string, retryable = false) {
    super(message);
    this.code = code;
    this.retryable = retryable;
  }
}

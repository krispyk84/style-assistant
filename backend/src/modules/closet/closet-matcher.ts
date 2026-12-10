// Phase 1 of the local-first migration (docs/architecture/local-first-migration-assessment.md):
// this module's real implementation now lives in domain/closet/closet-matcher.ts,
// shared between this backend and (in a later phase) the on-device app. The
// domain version no longer depends on this backend's zod validation schema
// (ClosetMatchPayload) — its functions are generic over a minimal structural
// shape instead, so callers here still get back their full, richer item type
// via generic inference. This file is kept as a re-export shim so every
// existing backend import path (and every existing test) keeps working
// unchanged.
export * from '@vesture/domain/closet/closet-matcher.js';

// Phase 1 of the local-first migration (docs/architecture/local-first-migration-assessment.md):
// this module's real implementation now lives in domain/wardrobe-score/versatility-functionality.ts,
// shared between this backend and (in a later phase) the on-device app. This
// file is kept as a re-export shim so every existing backend import path
// (and every existing test) keeps working unchanged.
export * from '@vesture/domain/wardrobe-score/versatility-functionality.js';

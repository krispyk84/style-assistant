// Phase 1 of the local-first migration (docs/architecture/local-first-migration-assessment.md):
// this module's real implementation now lives in
// domain/fragrances/fragrance-recommendation.ts, shared between this
// backend and (in a later phase) the on-device app. The zero-LLM-dependency
// invariant this module guarantees (spec section 41) is now enforced
// against that domain file directly — see
// __tests__/no-runtime-llm-invariant.test.ts, updated alongside this move.
// This file is kept as a re-export shim so every existing backend import
// path keeps working unchanged.
export * from '@vesture/domain/fragrances/fragrance-recommendation.js';

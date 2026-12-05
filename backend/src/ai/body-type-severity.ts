// Local-first migration: this module's real implementation now lives in
// domain/closet/body-type-severity.ts, shared between this backend and the
// on-device app's outfit-sketch generation. This file is kept as a
// re-export shim so every existing backend import path (and every
// existing test) keeps working unchanged.
export * from '@vesture/domain/closet/body-type-severity.js';

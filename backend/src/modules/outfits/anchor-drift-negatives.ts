// Local-first migration: this module's real implementation now lives in
// domain/outfits/anchor-drift-negatives.ts, shared between this backend and
// the on-device app's own outfit-generation port. This file is kept as a
// re-export shim so every existing backend import path (and every existing
// test) keeps working unchanged.
export * from '@vesture/domain/outfits/anchor-drift-negatives.js';

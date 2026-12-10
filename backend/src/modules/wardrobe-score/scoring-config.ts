// Phase 1 of the local-first migration (docs/architecture/local-first-migration-assessment.md):
// the pure schema/types/getScoreBand half of this module now lives in
// domain/wardrobe-score/scoring-config.schemas.ts, shared between this
// backend and (in a later phase) the on-device app. What stays here is
// genuinely backend-only: reading config/wardrobe-scoring.json off the
// Node filesystem via createRequire. A future on-device loader reads the
// same JSON from a bundled asset instead and parses it with the same
// configSchema.
import { createRequire } from 'node:module';
import { configSchema, type ScoringConfig } from '@vesture/domain/wardrobe-score/scoring-config.schemas.js';

export * from '@vesture/domain/wardrobe-score/scoring-config.schemas.js';

let _cached: ScoringConfig | null = null;

export function loadScoringConfig(): ScoringConfig {
  if (_cached) return _cached;

  const require = createRequire(import.meta.url);
  const raw = require('../../config/wardrobe-scoring.json');
  _cached = configSchema.parse(raw);
  return _cached;
}

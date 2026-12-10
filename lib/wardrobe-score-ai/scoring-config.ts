// On-device config loader, mirroring
// backend/src/modules/wardrobe-score/scoring-config.ts's role: the pure
// schema/types/getScoreBand half lives in
// domain/wardrobe-score/scoring-config.schemas.ts (shared); what stays
// platform-specific is purely how the raw JSON gets read. The backend
// reads config/wardrobe-scoring.json off the Node filesystem via
// createRequire (deliberately not a static ESM JSON import, to avoid
// Node ESM JSON-import flakiness); Metro has no such concern, so this
// just imports the bundled copy directly.
//
// wardrobe-scoring-config.json here is a duplicate of
// backend/src/config/wardrobe-scoring.json, not a shared/re-exported
// file -- the two bundlers (Metro vs. Node/tsx) can't cleanly share one
// physical JSON file given the backend's createRequire approach. Keep
// both in sync if this ever changes (it's a static essentials/weights
// dataset that changes rarely).

import { configSchema, type ScoringConfig } from '@/domain/wardrobe-score/scoring-config.schemas';
import rawConfig from './wardrobe-scoring-config.json';

let cached: ScoringConfig | null = null;

export function loadScoringConfig(): ScoringConfig {
  if (!cached) cached = configSchema.parse(rawConfig);
  return cached;
}

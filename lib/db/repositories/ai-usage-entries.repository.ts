// See closet-items.repository.ts's header comment for the pattern this
// (and every other domain repository) follows.
//
// Mirrors backend/src/modules/usage/usage.service.ts's getMonthlyTotal --
// no supabaseUserId scoping needed (single device = single account), and
// no SYSTEM_USAGE_SUPABASE_ID bucket either: that existed only for
// shared/global generation jobs (seasonal trend/color sketches generated
// once for all backend users) which don't exist on-device now that every
// seasonal sketch is generated per-device (Secondary Style Features
// phase) -- every usage entry here already belongs to "the one user".

import { eq, sql } from 'drizzle-orm';
import type { AnyVestureDb } from './closet-items.repository';
import { aiUsageEntries } from '../schema';

function currentMonthKey(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

export async function getMonthlyAiCostTotal(database: AnyVestureDb): Promise<number> {
  const rows = await database
    .select({ total: sql<number>`coalesce(sum(${aiUsageEntries.costUsd}), 0)` })
    .from(aiUsageEntries)
    .where(eq(aiUsageEntries.monthKey, currentMonthKey()));
  return rows[0]?.total ?? 0;
}

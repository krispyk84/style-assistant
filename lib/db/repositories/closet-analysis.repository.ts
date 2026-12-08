// On-device repository for closetAnalysisSnapshots (lib/db/schema.ts),
// WP1b (Dec 2026) — the table existed since migration 0000 but was never
// written: no repository, no reader, no writer anywhere (dead schema prepared
// for a port that never happened). This is the first writer/reader.
//
// Same pattern as closet-items.repository.ts /
// closet-outfit-feedback.repository.ts: every function takes `database` as
// a required parameter, never importing lib/db/client.ts's singleton
// directly. No supabaseUserId scoping — single-user on-device database.
// Snapshots are append-only history (a new row per analysis); findLatest
// returns the most recent row by createdAt.

import { desc } from 'drizzle-orm';
import { closetAnalysisSnapshots } from '../schema';
import type { AnyVestureDb } from './closet-items.repository';
import type { ClosetAnalyseStylistAdvice } from '@/types/api';
import { randomUuid } from '@/lib/uuid';

export type ClosetAnalysisSnapshotRow = typeof closetAnalysisSnapshots.$inferSelect;

export type NewClosetAnalysisSnapshot = {
  closetHash: string;
  itemCount: number;
  totalScore: number;
  formalityRange: number;
  colorVersatility: number;
  seasonalCoverage: number;
  layeringOptions: number;
  occasionCoverage: number;
  summary: string;
  deficientCategory: string;
  excessCategory: string;
  itemSignatures: string[];
  methodologyVersion: string;
  scoreFingerprint: string;
  interpretationFingerprint: string | null;
  promptVersion: string | null;
  stylistAdvice: ClosetAnalyseStylistAdvice | null;
};

export async function findLatestClosetAnalysisSnapshot(
  database: AnyVestureDb,
): Promise<ClosetAnalysisSnapshotRow | null> {
  const rows = await database
    .select()
    .from(closetAnalysisSnapshots)
    .orderBy(desc(closetAnalysisSnapshots.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

export async function createClosetAnalysisSnapshot(
  snapshot: NewClosetAnalysisSnapshot,
  database: AnyVestureDb,
): Promise<ClosetAnalysisSnapshotRow> {
  const rows = await database
    .insert(closetAnalysisSnapshots)
    .values({
      id: randomUuid(),
      ...snapshot,
      createdAt: new Date(),
    })
    .returning();
  const created = rows[0];
  if (!created) throw new Error('createClosetAnalysisSnapshot: insert returned no row');
  return created;
}

// Wardrobe audit runner (Item 2 P1) — drives one audit run over the whole
// closet, one vision call per item. The runner owns the sequencing and the
// mode discipline; the vision call lives in closet-audit-service.ts and
// the write discipline in lib/db/repositories/closet-audit.repository.ts.
//
// Mode discipline:
// - 'auto-apply': each sanitized suggestion is written to the item row
//   immediately after analysis (via applyAuditResult, which only ever
//   touches the five audit columns).
// - 'review-queue': suggestions land as 'pending' result rows — the
//   review queue — and nothing is written to closet_items.
// - 'unset' (the default until Karim picks): behaves like review-queue
//   for the analysis phase — results queue as pending, nothing applies.
//   The distinction between 'unset' and 'review-queue' is a settings
//   distinction (has Karim explicitly chosen?), not a runner one.
//
// Resumability: an item whose latest result is 'applied' or 'approved'
// is skipped (counted, not re-analyzed) unless `force` is set — a
// re-run after an interruption does not re-spend vision calls on items
// that are already done. Items with no photo are recorded 'skipped'
// ('no-image'); items whose photo can't be read are 'skipped'
// ('image-unavailable'); items where nothing could be determined are
// 'skipped' ('nothing-determinable').
//
// The image-URI resolver is injected (production passes
// lib/images/local-image-store.ts's imageUriFor) because that module
// imports expo-file-system, which vitest cannot load — the runner stays
// testable against the real test DB with a stub resolver.

import {
  sanitizeAuditSuggestion,
  hasAuditableFields,
  type ClosetAuditMode,
} from '@/domain/closet/closet-audit';
import { AUDIT_PROMPT_VERSION, analyzeClosetItemForAudit } from './closet-audit-service';
import { getClosetItems } from '@/lib/db/repositories/closet-items.repository';
import type { AnyVestureDb } from '@/lib/db/repositories/closet-items.repository';
import {
  applyAuditResult,
  createAuditRun,
  finishAuditRun,
  getLatestAuditResultForItem,
  insertAuditResult,
} from '@/lib/db/repositories/closet-audit.repository';
import { randomUuid } from '@/lib/uuid';

export type ClosetAuditProgress = {
  analyzed: number;
  total: number;
  applied: number;
  pending: number;
  skipped: number;
  currentItemId: string | null;
};

export type ClosetAuditRunSummary = {
  runId: string;
  mode: ClosetAuditMode;
  total: number;
  analyzed: number;
  applied: number;
  pending: number;
  skipped: number;
};

export async function runClosetAudit(options: {
  database: AnyVestureDb;
  mode: ClosetAuditMode;
  /** Resolves a stored relative image path to a readable file:// URI (production: imageUriFor). */
  resolveImageUri: (storedPath: string) => string;
  analyze?: typeof analyzeClosetItemForAudit;
  onProgress?: (progress: ClosetAuditProgress) => void;
  /** Re-analyze items that already have an applied/approved result. Default false (resume). */
  force?: boolean;
  /** Model label recorded on the run row (for cost/audit traceability). */
  model?: string;
}): Promise<ClosetAuditRunSummary> {
  const { database, mode, resolveImageUri } = options;
  const analyze = options.analyze ?? analyzeClosetItemForAudit;
  const items = await getClosetItems(database);
  const now = new Date();

  const run = await createAuditRun(
    {
      id: randomUuid(),
      mode,
      status: 'running',
      totalItems: items.length,
      analyzedItems: 0,
      appliedItems: 0,
      pendingItems: 0,
      skippedItems: 0,
      model: options.model ?? 'gpt-4o-mini',
      promptVersion: AUDIT_PROMPT_VERSION,
      startedAt: now,
      createdAt: now,
      updatedAt: now,
    },
    database,
  );

  let analyzed = 0;
  let applied = 0;
  let pending = 0;
  let skipped = 0;

  const report = (currentItemId: string | null) => {
    options.onProgress?.({ analyzed, total: items.length, applied, pending, skipped, currentItemId });
  };

  for (const item of items) {
    // Resume: never re-spend a vision call on an item that's already done.
    if (!options.force) {
      const latest = await getLatestAuditResultForItem(item.id, database);
      if (latest && (latest.status === 'applied' || latest.status === 'approved')) {
        skipped += 1;
        report(item.id);
        continue;
      }
    }

    const imagePath = item.uploadedImagePath ?? item.sketchImagePath;
    if (!imagePath) {
      await insertAuditResult(
        {
          id: randomUuid(),
          runId: run.id,
          closetItemId: item.id,
          status: 'skipped',
          skipReason: 'no-image',
          createdAt: now,
          updatedAt: now,
        },
        database,
      );
      skipped += 1;
      report(item.id);
      continue;
    }

    const analysis = await analyze({
      imageUri: resolveImageUri(imagePath),
      title: item.title,
      category: item.category,
      subcategory: item.subcategory,
    });

    if (!analysis) {
      await insertAuditResult(
        {
          id: randomUuid(),
          runId: run.id,
          closetItemId: item.id,
          status: 'skipped',
          skipReason: 'image-unavailable',
          createdAt: now,
          updatedAt: now,
        },
        database,
      );
      skipped += 1;
      report(item.id);
      continue;
    }

    const suggestion = sanitizeAuditSuggestion(
      {
        length: analysis.length,
        structuredSubtype: analysis.structuredSubtype,
        layeringRole: analysis.layeringRole,
        closure: analysis.closure,
        collar: analysis.collar,
      },
      item.category,
      item.subcategory ?? '',
    );

    if (!hasAuditableFields(suggestion)) {
      await insertAuditResult(
        {
          id: randomUuid(),
          runId: run.id,
          closetItemId: item.id,
          status: 'skipped',
          skipReason: 'nothing-determinable',
          confidence: analysis.confidence,
          createdAt: now,
          updatedAt: now,
        },
        database,
      );
      skipped += 1;
      report(item.id);
      continue;
    }

    analyzed += 1;
    const result = await insertAuditResult(
      {
        id: randomUuid(),
        runId: run.id,
        closetItemId: item.id,
        status: 'pending',
        length: suggestion.length,
        structuredSubtype: suggestion.structuredSubtype,
        layeringRole: suggestion.layeringRole,
        closure: suggestion.closure,
        collar: suggestion.collar,
        confidence: analysis.confidence,
        createdAt: now,
        updatedAt: now,
      },
      database,
    );

    if (mode === 'auto-apply') {
      await applyAuditResult(result.id, database);
      applied += 1;
    } else {
      pending += 1;
    }
    report(item.id);
  }

  await finishAuditRun(
    run.id,
    { status: 'completed', analyzedItems: analyzed, appliedItems: applied, pendingItems: pending, skippedItems: skipped },
    database,
  );

  return { runId: run.id, mode, total: items.length, analyzed, applied, pending, skipped };
}

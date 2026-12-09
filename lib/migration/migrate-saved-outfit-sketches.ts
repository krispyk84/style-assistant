// One-time migration of legacy cloud-hosted saved-outfit sketches into the
// local image store (R4-D, second half — the first half is the URL-rewrite
// fix in lib/outfit-sketch-url.ts, which heals on-device-generated outfits
// with no backend needed at all).
//
// Scans every local savedOutfits row (all sources) and every weekPlanItems
// row, and for each row whose sketch still points at the backend
// tier-sketch route (or any other remote https:// URL) downloads the bytes
// and rewrites the row to the local file: sketchImageUrl becomes the
// resolved file:// URI and sketchImagePath the stored relative key —
// modelled on migrate-closet-outfit-favourites.ts:48-53 (download →
// saveImage('tier-sketch', …) → resolveImageUri).
//
// DEPENDENCY — READ BEFORE RUNNING: this can only execute while the
// backend is resumed and the user is signed in. Both Render backends
// return 503 (verified Dec 8, 2026), and the cloud sketch bytes live in
// the Render Postgres DB (sketchImageData) and/or Render disk, reachable
// ONLY via the authenticated backend route GET /outfits/:id/sketch/:tier.
// Resuming the backend is Karim's Render-dashboard step — do NOT resume
// any Render service from here, and do NOT attempt any other way to reach
// the backend. Until then every backend-URL row is recorded as
// failed-to-download and left untouched, so a later run retries it.
//
// Failure semantics (deliberate, per row):
// - Backend answers 404 (no sketch exists for that request/tier) → the
//   row is rewritten with sketchStatus 'failed' + a sketchErrorMessage
//   noting the cloud sketch is gone. This is honest: the sketch is
//   unrecoverable without regeneration. NEVER regenerate automatically.
// - Any network error, 503, 401, or a missing session token → the row is
//   LEFT UNTOUCHED (backend URL + 'ready' status kept) and recorded as
//   failed-to-download (or skipped, for no token). The migration is
//   re-runnable and a later run — after the backend is resumed — retries it.
// - NEVER delete a row.
//
// Idempotent + re-runnable: rows already local (sketchImagePath set, or a
// file:// sketchImageUrl) are reported 'already-present' and skipped; a
// second run only retries rows still remote. Rows with no sketch at all
// (pending, or no URL) are out of scope and produce no outcome.
//
// Download/save are injected, not imported directly — same seam as the
// closet-only migrations (testability + the right seam regardless of
// testing). The caller (useMigrateFavouritesAndWeekPlan.ts) passes the
// real implementations from lib/migration/migration-image-deps.ts plus the
// session token getter and apiBaseUrl.

import { getSavedOutfits, upsertSavedOutfit } from '../db/repositories/saved-outfits.repository';
import { getWeekPlanItems, upsertWeekPlanItemForDay } from '../db/repositories/week-plan-items.repository';
import type { AnyVestureDb } from '../db/repositories/closet-items.repository';
import type { DownloadAuthenticatedImage, DownloadImage, SaveImage } from './migrate-closet-items';

export type SavedOutfitSketchMigrationOutcome =
  | { id: string; status: 'migrated' }
  | { id: string; status: 'already-present' }
  | { id: string; status: 'skipped'; reason: string }
  | { id: string; status: 'failed'; reason: string };

export type SavedOutfitSketchMigrationResult = {
  outcomes: SavedOutfitSketchMigrationOutcome[];
  migrated: number;
  alreadyPresent: number;
  skipped: number;
  failed: number;
};

export type MigrateSavedOutfitSketchesDeps = {
  downloadImage: DownloadImage;
  downloadAuthenticatedImage: DownloadAuthenticatedImage;
  saveImage: SaveImage;
  resolveImageUri: (path: string) => string;
  getAuthToken: () => string | null;
  apiBaseUrl: string;
};

// Minimal structural view of the recommendation JSON blob — the migration
// only reads/writes the sketch pointer fields and spreads the rest through
// untouched, so it works for both LookRecommendation (create-a-look) and
// ClosetGeneratedOutfit (closet-only) rows.
type SketchPointer = {
  sketchStatus?: string | null;
  sketchImageUrl?: string | null;
  sketchImagePath?: string | null;
  sketchErrorMessage?: string | null;
  tier?: string;
};

type StoredRecommendation = SketchPointer & Record<string, unknown>;

function hasLocalSketch(rec: SketchPointer): boolean {
  return !!rec.sketchImagePath || !!rec.sketchImageUrl?.startsWith('file://');
}

/** A row is a migration candidate when it has a sketch to fetch: ready, or a stored URL — and no local sketch yet. */
function isCandidate(rec: SketchPointer): boolean {
  if (hasLocalSketch(rec)) return false;
  return rec.sketchStatus === 'ready' || !!rec.sketchImageUrl;
}

const CLOUD_SKETCH_GONE_MESSAGE =
  'The cloud sketch for this outfit is no longer available — the backend has no sketch stored for it. It cannot be recovered without regenerating it.';

async function migrateOneSketch(
  id: string,
  rec: StoredRecommendation,
  saveId: string,
  rewrite: (next: StoredRecommendation) => Promise<void>,
  deps: MigrateSavedOutfitSketchesDeps,
): Promise<SavedOutfitSketchMigrationOutcome | null> {
  try {
    if (hasLocalSketch(rec)) {
      return { id, status: 'already-present' };
    }

    // No sketch at all (still pending, or no URL stored) — out of scope,
    // not an outcome: there is nothing to fetch and nothing to report.
    if (!isCandidate(rec)) {
      return null;
    }

    const url = rec.sketchImageUrl;
    if (!url) {
      return {
        id,
        status: 'failed',
        reason: 'Sketch is marked ready but no sketch URL is stored — nothing to download; row left untouched.',
      };
    }

    let bytes: Uint8Array;
    let mimeType: string;

    if (deps.apiBaseUrl && url.startsWith(deps.apiBaseUrl)) {
      // Backend tier-sketch route: authenticated, owner's session only.
      const token = deps.getAuthToken();
      if (!token) {
        return {
          id,
          status: 'skipped',
          reason: 'Not signed in — the cloud sketch can only be downloaded with the user’s session. Sign in and re-run the migration; row left untouched.',
        };
      }

      const downloaded = await deps.downloadAuthenticatedImage(url, token);
      if (downloaded.status === 'not-found') {
        // The sketch is gone for good — mark the row honestly failed so the
        // UI stops pointing at a URL that will never resolve.
        await rewrite({ ...rec, sketchStatus: 'failed', sketchErrorMessage: CLOUD_SKETCH_GONE_MESSAGE });
        return {
          id,
          status: 'failed',
          reason: 'Cloud sketch is gone (backend answered 404) — row marked as failed sketch.',
        };
      }
      if (downloaded.status === 'failed') {
        return {
          id,
          status: 'failed',
          reason: `Could not download the cloud sketch (${downloaded.reason}) — row left untouched so a later run can retry.`,
        };
      }
      bytes = downloaded.bytes;
      mimeType = downloaded.mimeType;
    } else if (url.startsWith('https://')) {
      // Any other remote URL (e.g. a legacy storage URL): plain download.
      const downloaded = await deps.downloadImage(url);
      if (!downloaded) {
        return {
          id,
          status: 'failed',
          reason: 'Could not download the sketch from its stored URL — row left untouched so a later run can retry.',
        };
      }
      bytes = downloaded.bytes;
      mimeType = downloaded.mimeType;
    } else {
      return {
        id,
        status: 'failed',
        reason: `Stored sketch URL is not a downloadable https:// URL — row left untouched.`,
      };
    }

    const saved = await deps.saveImage('tier-sketch', saveId, bytes, mimeType);
    await rewrite({
      ...rec,
      sketchImageUrl: deps.resolveImageUri(saved.imagePath),
      sketchImagePath: saved.imagePath,
    });

    return { id, status: 'migrated' };
  } catch (error) {
    return {
      id,
      status: 'failed',
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Scans the local savedOutfits (all sources) + weekPlanItems tables and
 * localizes every still-remote sketch. Idempotent — safe to re-run after
 * a partial/interrupted run, and safe to re-run standalone (it reads local
 * rows only, independent of the data migrations' already-present skips).
 */
export async function migrateSavedOutfitSketches(
  database: AnyVestureDb,
  deps: MigrateSavedOutfitSketchesDeps,
): Promise<SavedOutfitSketchMigrationResult> {
  const outcomes: SavedOutfitSketchMigrationOutcome[] = [];

  for (const row of await getSavedOutfits(database)) {
    const rec = row.recommendation as StoredRecommendation;
    const outcome = await migrateOneSketch(row.id, rec, row.id, async (next) => {
      await upsertSavedOutfit(
        {
          id: row.id,
          requestId: row.requestId,
          source: row.source,
          input: row.input,
          recommendation: next,
          savedAt: row.savedAt,
          deletedAt: null,
        },
        database,
      );
    }, deps);
    if (outcome) outcomes.push(outcome);
  }

  for (const row of await getWeekPlanItems(database)) {
    const rec = row.recommendation as StoredRecommendation;
    // Stable per-outfit id: the request id plus tier when the row has one
    // (create-a-look) — a bare requestId would collide across tiers of the
    // same request, which share it. Closet-only rows have no tier and one
    // sketch per outfit, so the request id alone is stable there.
    const saveId = rec.tier ? `${row.requestId}-${rec.tier}` : row.requestId;
    const outcome = await migrateOneSketch(row.dayKey, rec, saveId, async (next) => {
      // upsertWeekPlanItemForDay is delete-by-dayKey+insert, so the
      // existing row's fields — including its id — are passed through to
      // preserve the row rather than minting a new one.
      await upsertWeekPlanItemForDay(
        {
          id: row.id,
          dayKey: row.dayKey,
          dayLabel: row.dayLabel,
          source: row.source,
          requestId: row.requestId,
          input: row.input,
          recommendation: next,
          assignedAt: row.assignedAt,
          deletedAt: null,
        },
        database,
      );
    }, deps);
    if (outcome) outcomes.push(outcome);
  }

  return {
    outcomes,
    migrated: outcomes.filter((o) => o.status === 'migrated').length,
    alreadyPresent: outcomes.filter((o) => o.status === 'already-present').length,
    skipped: outcomes.filter((o) => o.status === 'skipped').length,
    failed: outcomes.filter((o) => o.status === 'failed').length,
  };
}

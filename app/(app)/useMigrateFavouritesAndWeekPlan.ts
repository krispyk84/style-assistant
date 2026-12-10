// One-time "Import Favourites & Week Plan from Cloud" action, same role as
// useMigrateCloset.ts played for closet items. Covers all four legacy
// domains that now share the local savedOutfits/weekPlanItems tables:
// saved-outfits + week-plan (direct-Supabase, "Create a Look") and
// closet-outfit-favourites + closet-outfit-week-plan (backend-mediated,
// "Generate 5 Outfits"). Each migration function is independently
// idempotent -- safe to re-run if interrupted or to recover a partial
// failure.

import { useState } from 'react';
import { createApiClient, getApiAuthToken } from '@/lib/api/api-client';
import { appConfig } from '@/constants/config';
import { db } from '@/lib/db/client';
import { fetchSavedOutfitsFromSupabase, fetchWeekPlanFromSupabase } from '@/lib/supabase-data';
import { migrateSavedOutfits } from '@/lib/migration/migrate-saved-outfits';
import { migrateWeekPlan } from '@/lib/migration/migrate-week-plan';
import { migrateClosetOutfitFavourites } from '@/lib/migration/migrate-closet-outfit-favourites';
import { migrateClosetOutfitWeekPlan } from '@/lib/migration/migrate-closet-outfit-week-plan';
import { migrateSavedOutfitSketches } from '@/lib/migration/migrate-saved-outfit-sketches';
import { downloadAuthenticatedImage, downloadImage, saveImageDep, resolveImageUri } from '@/lib/migration/migration-image-deps';
import type { SavedClosetOutfit, ClosetWeekPlanItem } from '@/lib/closet-outfit-storage';

function summarize(
  label: string,
  result: { migrated: number; alreadyPresent: number; skipped?: number; failed: number; outcomes: unknown[] },
) {
  const failures = result.outcomes.filter((o): o is { reason: string } =>
    (o as { status?: string }).status === 'failed' || (o as { status?: string }).status === 'skipped',
  );
  const skippedPart = result.skipped ? `, skipped ${result.skipped}` : '';
  const lines = [`${label}: migrated ${result.migrated}, already present ${result.alreadyPresent}${skippedPart}, failed ${result.failed}.`];
  if (failures.length > 0) lines.push(...failures.map((f) => `  • ${f.reason}`));
  return lines.join('\n');
}

export function useMigrateFavouritesAndWeekPlan() {
  const [isMigrating, setIsMigrating] = useState(false);
  const [migrationMessage, setMigrationMessage] = useState<string | null>(null);

  async function migrateFavouritesAndWeekPlanFromCloud() {
    setIsMigrating(true);
    setMigrationMessage('Fetching favourites and week plan from the cloud…');
    const summaries: string[] = [];
    try {
      try {
        const savedOutfits = await fetchSavedOutfitsFromSupabase();
        summaries.push(summarize('Favourites (Create a Look)', await migrateSavedOutfits(savedOutfits, db)));

        const weekPlan = await fetchWeekPlanFromSupabase();
        summaries.push(summarize('Week Plan (Create a Look)', await migrateWeekPlan(weekPlan, db)));

        const favouritesResponse = await createApiClient().request<{ items: SavedClosetOutfit[] }>('/closet-outfit-sync/favourites');
        if (favouritesResponse.success && favouritesResponse.data) {
          summaries.push(
            summarize(
              'Favourites (Generate 5 Outfits)',
              await migrateClosetOutfitFavourites(favouritesResponse.data.items, db, { downloadImage, saveImage: saveImageDep, resolveImageUri }),
            ),
          );
        } else {
          summaries.push(`Favourites (Generate 5 Outfits): Error — ${favouritesResponse.error?.message ?? 'Could not reach the server.'}`);
        }

        const weekPlanResponse = await createApiClient().request<{ items: ClosetWeekPlanItem[] }>('/closet-outfit-sync/week-plan');
        if (weekPlanResponse.success && weekPlanResponse.data) {
          summaries.push(
            summarize(
              'Week Plan (Generate 5 Outfits)',
              await migrateClosetOutfitWeekPlan(weekPlanResponse.data.items, db, { downloadImage, saveImage: saveImageDep, resolveImageUri }),
            ),
          );
        } else {
          summaries.push(`Week Plan (Generate 5 Outfits): Error — ${weekPlanResponse.error?.message ?? 'Could not reach the server.'}`);
        }
      } catch (error) {
        summaries.push(`Error: ${error instanceof Error ? error.message : 'Unknown error.'}`);
      }

      // Sketch pass, AFTER the four data migrations — and in its own
      // try/catch, so it still runs (and is re-runnable standalone) even if
      // a data migration above failed: it scans local rows only and does not
      // depend on the data migrations' already-present skips. It localizes
      // any saved/week-plan sketch still pointing at the backend tier-sketch
      // route. NOTE: it can only download while the backend is resumed and
      // the user is signed in (see migrate-saved-outfit-sketches.ts) — until
      // then its rows are recorded failed-to-download and left untouched.
      try {
        setMigrationMessage('Migrating saved-outfit sketches…');
        summaries.push(
          summarize(
            'Saved-outfit sketches',
            await migrateSavedOutfitSketches(db, {
              downloadImage,
              downloadAuthenticatedImage,
              saveImage: saveImageDep,
              resolveImageUri,
              getAuthToken: getApiAuthToken,
              apiBaseUrl: appConfig.apiBaseUrl,
            }),
          ),
        );
      } catch (error) {
        summaries.push(`Saved-outfit sketches: Error — ${error instanceof Error ? error.message : 'Unknown error.'}`);
      }
      setMigrationMessage(summaries.join('\n'));
    } finally {
      setIsMigrating(false);
    }
  }

  return { isMigrating, migrationMessage, migrateFavouritesAndWeekPlanFromCloud };
}

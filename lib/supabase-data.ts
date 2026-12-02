import { supabase } from '@/lib/supabase';
import type { ClosetItem } from '@/types/closet';

// Self-hosting migration (2026-12): this file used to also hold
// saved_outfits/week_plan direct-Supabase PostgREST + RPC access (bare
// upsert/delete and the version-aware create/update/delete RPCs + their
// reconciliation reads). Both domains were migrated onto the Express/Prisma
// backend — see lib/saved-outfits-sync.ts / lib/week-plan-sync.ts (the
// backend-calling replacements) and backend/src/modules/outfit-history-sync
// (the Prisma-backed implementation). closet_items stays here: it's a
// secondary local cache + legacy cloud backup (see
// services/closet/api-closet-service.ts / lib/closet-storage.ts /
// lib/user-data-sync.ts) alongside the real source of truth, which already
// goes through backend/src/modules/closet via Prisma — not a PostgREST
// dependency self-hosting needs to resolve.

// ── Helpers ────────────────────────────────────────────────────────────────────

// Exported for lib/sync-metadata-storage.ts (Phase 1B.1) — that module
// needs the current session's user id to scope its storage key per-user,
// the same way every write in this file already scopes rows per-user.
export async function getCurrentUserId(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.user?.id ?? null;
}

// ── Closet Items ───────────────────────────────────────────────────────────────

function toRow(item: ClosetItem, userId: string) {
  return {
    id: item.id,
    user_id: userId,
    title: item.title,
    brand: item.brand,
    size: item.size,
    category: item.category,
    uploaded_image_url: item.uploadedImageUrl ?? null,
    sketch_image_url: item.sketchImageUrl ?? null,
    sketch_status: item.sketchStatus,
    saved_at: item.savedAt,
    subcategory: item.subcategory ?? null,
    primary_color: item.primaryColor ?? null,
    color_family: item.colorFamily ?? null,
    material: item.material ?? null,
    formality: item.formality ?? null,
    silhouette: item.silhouette ?? null,
    season: item.season ?? null,
    weight: item.weight ?? null,
    pattern: item.pattern ?? null,
    notes: item.notes ?? null,
    fit_status: item.fitStatus ?? null,
    anchor_to_outfit_count: item.anchorToOutfitCount ?? 0,
    matched_to_recommendation_count: item.matchedToRecommendationCount ?? 0,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fromRow(row: any): ClosetItem {
  return {
    id: row.id,
    title: row.title,
    brand: row.brand,
    size: row.size,
    category: row.category,
    uploadedImageUrl: row.uploaded_image_url,
    sketchImageUrl: row.sketch_image_url,
    sketchStatus: row.sketch_status ?? 'pending',
    savedAt: row.saved_at,
    subcategory: row.subcategory,
    primaryColor: row.primary_color,
    colorFamily: row.color_family,
    material: row.material,
    formality: row.formality,
    silhouette: row.silhouette,
    season: row.season,
    weight: row.weight,
    pattern: row.pattern,
    notes: row.notes,
    fitStatus: row.fit_status,
    anchorToOutfitCount: row.anchor_to_outfit_count ?? 0,
    matchedToRecommendationCount: row.matched_to_recommendation_count ?? 0,
  };
}

export async function fetchClosetItemsFromSupabase(): Promise<ClosetItem[]> {
  const { data, error } = await supabase
    .from('closet_items')
    .select('*')
    .order('saved_at', { ascending: false });
  if (error || !data) return [];
  return data.map(fromRow);
}

export async function upsertClosetItemToSupabase(item: ClosetItem): Promise<void> {
  const userId = await getCurrentUserId();
  if (!userId) return;
  const { error } = await supabase.from('closet_items').upsert(toRow(item, userId));
  if (error) throw error;
}

export async function upsertManyClosetItemsToSupabase(items: ClosetItem[], explicitUserId?: string): Promise<void> {
  const userId = explicitUserId ?? await getCurrentUserId();
  if (!userId || items.length === 0) return;
  const { error } = await supabase.from('closet_items').upsert(items.map((item) => toRow(item, userId)));
  if (error) throw error;
}

export async function deleteClosetItemFromSupabase(id: string): Promise<void> {
  const { error } = await supabase.from('closet_items').delete().eq('id', id);
  if (error) throw error;
}


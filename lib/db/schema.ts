// Local-first SQLite schema (Phase 2 of the local-first migration --
// docs/architecture/local-first-migration-assessment.md). This is the
// device's own database: Drizzle + expo-sqlite, consumed only by this
// Expo app -- it has no backend counterpart and does not belong in
// domain/, which is reserved for logic genuinely shared between this app
// and the Node backend.
//
// Design decisions, carried over directly from the architecture
// assessment (see the doc for the full reasoning):
//
// 1. No inline image blobs. Every image-bearing field here is a PATH
//    (into expo-file-system's Documents directory), never bytes. The
//    Postgres schema's seven Bytes? blob columns existed only as a
//    Render-ephemeral-disk workaround -- there is no equivalent reason to
//    duplicate bytes inside the SQLite file on-device, and doing so would
//    bloat the DB file and fight SQLite's page cache for no benefit. A
//    real on-device file always exists at the stored path; there is no
//    "serve over HTTP" fallback need the way there was server-side.
// 2. No UploadedImage indirection. The original Postgres schema linked
//    ClosetItem.uploadedImageUrl to an UploadedImage row ONLY by
//    coincidental URL string match -- no foreign key -- which is the
//    confirmed root cause of the "original photo disappears, sketch
//    survives" bug (assessment doc, Part 9). Here, image path/mime/size
//    columns live directly on the owning row. There is nothing to
//    orphan: deleting the row is the only thing that can ever delete its
//    image reference, and a dedicated cleanup step (Phase 3) deletes the
//    actual file in the same transaction.
// 3. ClosetOutfitFavourite + SavedOutfitSync (two Postgres tables that
//    existed only because one was a "cloud backup of local storage" and
//    the other replaced a direct-Supabase table) consolidate into one
//    savedOutfits table -- their only distinction server-side was which
//    generation surface produced them, which is still preserved via the
//    `source` column. Same consolidation for the two week-plan tables
//    into weekPlanItems.
// 4. No syncVersion/deletedAt optimistic-concurrency columns. Those
//    existed to reconcile a local AsyncStorage cache against a remote
//    Postgres source of truth (lib/reconciliation-decision-engine.ts).
//    On-device, this database IS the source of truth -- there is no
//    remote copy to reconcile against. `deletedAt` is kept, but only as
//    an ordinary soft-delete/undo convenience, not a CAS field. If
//    CloudKit sync is added later (assessment doc §7), it brings its own
//    conflict-resolution model rather than reusing these columns.
// 5. Fragrance, SeasonalTrendProfile, HaircutTrendProfile,
//    SeasonalColorPalette, TrendSketch, ColorSwatchSketch were
//    "shared-across-all-users" tables server-side. Under the selected
//    Architecture 2 (fully serverless, BYOK), each device now generates
//    and caches its own copy instead -- structurally identical tables,
//    just no longer a shared cohort cache. See the assessment doc §6/§10
//    for the per-device-generation design this schema supports.
// 6. Not ported at all: UploadedImage (folded into owning rows, see #2),
//    ClosetSketchJob (a generic server-side async-job/worker-queue
//    table with no per-device meaning -- on-device, in-flight sketch
//    generation is just in-memory UI state, not a persisted row),
//    StyleGuideDocument (a centralized, admin-managed OpenAI Vector
//    Store resource -- the device only ever needs its vector store ID,
//    which is a small app constant, not a local table).

import { sqliteTable, text, integer, real, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import type { ClosetAnalyseStylistAdvice } from '@/types/api';

// ── Shared column helpers ──────────────────────────────────────────────────

/** Unix-epoch milliseconds, matching Date.now()/new Date(ms) directly -- no string parsing. */
const timestamp = (name: string) => integer(name, { mode: 'timestamp_ms' });

// ── Profile ─────────────────────────────────────────────────────────────────

export const profiles = sqliteTable('profiles', {
  id: text('id').primaryKey(),
  name: text('name').notNull().default(''),
  gender: text('gender').notNull(),
  heightCm: real('height_cm').notNull(),
  weightKg: real('weight_kg').notNull(),
  fitPreference: text('fit_preference').notNull(),
  stylePreference: text('style_preference').notNull(),
  budget: text('budget').notNull(),
  hairColor: text('hair_color').notNull(),
  skinTone: text('skin_tone').notNull(),
  summerBottomPreference: text('summer_bottom_preference').notNull().default('prefer-trousers'),
  temperatureUnit: text('temperature_unit').notNull().default('celsius'),
  bodyType: text('body_type'),
  weightDistribution: text('weight_distribution'),
  fitTendency: text('fit_tendency'),
  notes: text('notes'),
  headshotImagePath: text('headshot_image_path'),
  onboardingCompleted: integer('onboarding_completed', { mode: 'boolean' }).notNull().default(false),
  createdAt: timestamp('created_at').notNull(),
  updatedAt: timestamp('updated_at').notNull(),
});

// ── Closet ──────────────────────────────────────────────────────────────────

export const closetItems = sqliteTable(
  'closet_items',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    brand: text('brand').notNull().default(''),
    size: text('size').notNull().default(''),
    category: text('category').notNull().default('Clothing'),
    subcategory: text('subcategory'),
    primaryColor: text('primary_color'),
    colorFamily: text('color_family'),
    material: text('material'),
    formality: text('formality'),
    silhouette: text('silhouette'),
    season: text('season'),
    weight: text('weight'),
    pattern: text('pattern'),
    notes: text('notes'),
    fitStatus: text('fit_status'),
    lensShape: text('lens_shape'),
    frameColor: text('frame_color'),
    // ── Wardrobe audit fields (Item 2 P1, migration 0004) ──────────────────
    // Structured attributes the wardrobe audit fills from each item's
    // photo (length, structured subtype, layering role, closure, collar).
    // Nullable: null means "not yet audited". The audit NEVER writes
    // title/category — those stay exactly as recorded. The matcher reads
    // these directly once populated (structuredSubtype replaces the
    // title-keyword parsing the Item 2 P0 guards do today).
    length: text('length'),
    structuredSubtype: text('structured_subtype'),
    layeringRole: text('layering_role'),
    closure: text('closure'),
    collar: text('collar'),
    // Image #2 in the module comment: direct path columns, no separate
    // UploadedImage-style indirection table.
    uploadedImagePath: text('uploaded_image_path'),
    uploadedImageMimeType: text('uploaded_image_mime_type'),
    sketchImagePath: text('sketch_image_path'),
    sketchImageMimeType: text('sketch_image_mime_type'),
    // 400px thumbnails generated alongside each original by
    // lib/images/local-image-store.ts (saveImage/finishSave) — the grid,
    // search rows and Home carousel render these, never the full-resolution
    // files, so first paint doesn't decode ~150-280MB transient. Null for
    // rows saved before thumbnails were persisted (the mapper derives the
    // companion key from the image path in that case) and for images that
    // never went through the local image store (e.g. a picker temp URI).
    // The full-resolution originals are never resized or replaced.
    uploadedImageThumbnailPath: text('uploaded_image_thumbnail_path'),
    sketchImageThumbnailPath: text('sketch_image_thumbnail_path'),
    sketchStatus: text('sketch_status').notNull().default('failed'),
    timesAnchored: integer('times_anchored').notNull().default(0),
    lastAnchoredAt: timestamp('last_anchored_at'),
    matchCount: integer('match_count').notNull().default(0),
    savedAt: timestamp('saved_at').notNull(),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
    deletedAt: timestamp('deleted_at'),
    // ── Project Rotation availability/care projection (migration 0006) ─────
    // Current-state projections ONLY — wear_events/care_tasks history
    // (below) is the authoritative record. These columns exist so the
    // generation choke points (which already load full ClosetItem rows)
    // can read availability with zero extra joins, mirroring migration
    // 0004's wardrobe-audit fields. See ROTATION_DATA_MODEL.md §2/§5.2.
    /** Count since the last completed care task that resets it (home-steam does not reset — see care_tasks.resets_wear_counter). Reconciled by the wear/care services, never hand-edited. */
    wearsSinceClean: integer('wears_since_clean').notNull().default(0),
    lastWornAt: timestamp('last_worn_at'),
    lastCleanedAt: timestamp('last_cleaned_at'),
    /** 'available' | 'in-care' | 'awaiting-pickup' | 'at-cleaner' | 'overdue-return'; null = never entered care, treat as available. */
    availabilityStatus: text('availability_status'),
    /** "YYYY-MM-DD", getLocalDayKey convention — forward-looking expected-return date for a garment currently in care. */
    expectedAvailableAt: text('expected_available_at'),
    /** Per-garment override of the category default care method from domain/closet/garment-care-defaults.ts (Package 3). */
    careMethodOverride: text('care_method_override'),
    /** Per-garment override of the category default wears-before-clean threshold. */
    wearsBeforeCleanOverride: integer('wears_before_clean_override'),
    /** Project Rotation Package 4: an explicit, reversible manual override — 'unavailable' | null. Takes precedence over any computed availability state. Reversed by setting back to null. */
    manualAvailabilityOverride: text('manual_availability_override'),
  },
  (t) => [index('closet_items_category_idx').on(t.category), index('closet_items_deleted_at_idx').on(t.deletedAt)],
);

export const closetAuditRuns = sqliteTable('closet_audit_runs', {
  id: text('id').primaryKey(),
  /** ClosetAuditMode the run was executed under: 'auto-apply' | 'review-queue' (never 'unset' — a run with no mode applies nothing). */
  mode: text('mode').notNull(),
  /** 'running' | 'completed' | 'failed' */
  status: text('status').notNull(),
  totalItems: integer('total_items').notNull(),
  analyzedItems: integer('analyzed_items').notNull(),
  appliedItems: integer('applied_items').notNull(),
  pendingItems: integer('pending_items').notNull(),
  skippedItems: integer('skipped_items').notNull(),
  model: text('model'),
  promptVersion: text('prompt_version'),
  startedAt: timestamp('started_at').notNull(),
  finishedAt: timestamp('finished_at'),
  createdAt: timestamp('created_at').notNull(),
  updatedAt: timestamp('updated_at').notNull(),
});

export const closetAuditResults = sqliteTable(
  'closet_audit_results',
  {
    id: text('id').primaryKey(),
    runId: text('run_id')
      .notNull()
      .references(() => closetAuditRuns.id, { onDelete: 'cascade' }),
    closetItemId: text('closet_item_id')
      .notNull()
      .references(() => closetItems.id, { onDelete: 'cascade' }),
    /** ClosetAuditStatus: 'pending' | 'approved' | 'rejected' | 'applied' | 'skipped' */
    status: text('status').notNull(),
    /** The AI-suggested audit values (already sanitized by domain/closet/closet-audit.ts before insert). */
    length: text('length'),
    structuredSubtype: text('structured_subtype'),
    layeringRole: text('layering_role'),
    closure: text('closure'),
    collar: text('collar'),
    /** 0–100 confidence for the suggestion as a whole, from the vision call. */
    confidence: integer('confidence'),
    /** Why the item was skipped (e.g. 'no-image', 'already-audited') — null when analyzed. */
    skipReason: text('skip_reason'),
    reviewedAt: timestamp('reviewed_at'),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (t) => [
    uniqueIndex('closet_audit_results_run_item_idx').on(t.runId, t.closetItemId),
    index('closet_audit_results_status_idx').on(t.status),
    index('closet_audit_results_item_idx').on(t.closetItemId),
  ],
);

export const closetAnalysisSnapshots = sqliteTable(
  'closet_analysis_snapshots',
  {
    id: text('id').primaryKey(),
    closetHash: text('closet_hash').notNull(),
    itemCount: integer('item_count').notNull(),
    totalScore: integer('total_score').notNull(),
    formalityRange: integer('formality_range').notNull(),
    colorVersatility: integer('color_versatility').notNull(),
    seasonalCoverage: integer('seasonal_coverage').notNull(),
    layeringOptions: integer('layering_options').notNull(),
    occasionCoverage: integer('occasion_coverage').notNull(),
    summary: text('summary').notNull(),
    deficientCategory: text('deficient_category').notNull(),
    excessCategory: text('excess_category').notNull(),
    /** JSON-encoded string[] -- SQLite has no native array type (Postgres schema used a native text[] column here). */
    itemSignatures: text('item_signatures', { mode: 'json' }).$type<string[]>().notNull(),
    createdAt: timestamp('created_at').notNull(),
    // ── WP1b (Dec 2026): Wardrobe intelligence — one deterministic score
    // engine + one cached AI interpretation. Existing columns keep their
    // roles under the new semantics (totalScore is now the deterministic
    // composite, never an LLM-invented number). No rows exist on any device
    // yet (the table was never written), so no historical LLM score is
    // reinterpreted — methodology_version marks which methodology produced
    // each row's score.
    /** Which methodology produced this row's score (e.g. 'deterministic-1.0.0'). */
    methodologyVersion: text('methodology_version').notNull().default('deterministic-1.0.0'),
    /** Score fingerprint: only the attributes the scoring methodology consumes + config + eligibility rules. */
    scoreFingerprint: text('score_fingerprint').notNull().default(''),
    /** Interpretation fingerprint the stored stylist_advice was computed against — null until the first AI interpretation runs. */
    interpretationFingerprint: text('interpretation_fingerprint'),
    /** Prompt version the stored stylist_advice was computed with. */
    promptVersion: text('prompt_version'),
    /** JSON-encoded { vittorio, alessandra } interpretation — null until the first AI interpretation runs. */
    stylistAdvice: text('stylist_advice', { mode: 'json' }).$type<ClosetAnalyseStylistAdvice | null>(),
  },
  (t) => [index('closet_analysis_snapshots_created_at_idx').on(t.createdAt)],
);

export const closetOutfitFeedback = sqliteTable(
  'closet_outfit_feedback',
  {
    id: text('id').primaryKey(),
    formality: text('formality').notNull(),
    title: text('title').notNull(),
    /** JSON-encoded closet item id array. */
    itemIds: text('item_ids', { mode: 'json' }).$type<string[]>().notNull(),
    feedback: text('feedback'),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (t) => [index('closet_outfit_feedback_created_at_idx').on(t.createdAt), index('closet_outfit_feedback_feedback_idx').on(t.feedback)],
);

// ── Wardrobes (Collections, C01) ────────────────────────────────────────────
// User-defined, purpose-built wardrobes inside the one authoritative
// closet — e.g. a Business wardrobe holding the professional pieces.
// A wardrobe is a named grouping of existing wardrobe items, NOT a
// separate inventory: a garment may belong to zero, one, or several
// wardrobes without duplication, and editing a garment updates it
// everywhere. "All my closet" is a virtual view of the complete
// wardrobe, not a stored row here. Deleting a wardrobe removes its
// membership rows only; member garments are untouched. The user-facing
// word is "Wardrobes" — "Collection" already means Clothing/Fragrances
// in the Closet header (ClosetScreenView.tsx), so the code name is
// WardrobeCollection throughout. Follows the audit-table precedent:
// FK references with onDelete 'cascade', a unique composite index on
// the membership pair, and a status/item index pair.

export const wardrobeCollections = sqliteTable(
  'collections',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description'),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
    deletedAt: timestamp('deleted_at'),
  },
  (t) => [index('collections_deleted_at_idx').on(t.deletedAt)],
);

export const wardrobeCollectionMemberships = sqliteTable(
  'collection_memberships',
  {
    id: text('id').primaryKey(),
    collectionId: text('collection_id')
      .notNull()
      .references(() => wardrobeCollections.id, { onDelete: 'cascade' }),
    closetItemId: text('closet_item_id')
      .notNull()
      .references(() => closetItems.id, { onDelete: 'cascade' }),
    addedAt: timestamp('added_at').notNull(),
  },
  (t) => [
    uniqueIndex('collection_memberships_collection_item_idx').on(t.collectionId, t.closetItemId),
    index('collection_memberships_item_idx').on(t.closetItemId),
  ],
);

// ── Outfit generation ─────────────────────────────────────────────────────────

export const outfitRequests = sqliteTable('outfit_requests', {
  id: text('id').primaryKey(),
  profileId: text('profile_id').references(() => profiles.id, { onDelete: 'set null' }),
  anchorItemDescription: text('anchor_item_description').notNull(),
  anchorImagePath: text('anchor_image_path'),
  anchorImageMimeType: text('anchor_image_mime_type'),
  photoPending: integer('photo_pending', { mode: 'boolean' }).notNull().default(false),
  /** JSON-encoded OutfitTierSlug[] -- SQLite has no native enum or array type (Postgres used OutfitTier[]). */
  selectedTiers: text('selected_tiers', { mode: 'json' }).$type<string[]>().notNull(),
  /** JSON-encoded WeatherContext, already a Json? column server-side. */
  weatherContext: text('weather_context', { mode: 'json' }),
  promptVersion: text('prompt_version').notNull().default('mock-v1'),
  status: text('status').notNull().default('completed'),
  createdAt: timestamp('created_at').notNull(),
  updatedAt: timestamp('updated_at').notNull(),
});

export const outfitResults = sqliteTable(
  'outfit_results',
  {
    id: text('id').primaryKey(),
    requestId: text('request_id')
      .notNull()
      .references(() => outfitRequests.id, { onDelete: 'cascade' }),
    status: text('status').notNull(),
    /** JSON-encoded raw AI response, kept for audit the same way the server did. */
    rawResponse: text('raw_response', { mode: 'json' }),
    generatedAt: timestamp('generated_at').notNull(),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (t) => [uniqueIndex('outfit_results_request_id_idx').on(t.requestId)],
);

export const tierResults = sqliteTable(
  'tier_results',
  {
    id: text('id').primaryKey(),
    outfitResultId: text('outfit_result_id')
      .notNull()
      .references(() => outfitResults.id, { onDelete: 'cascade' }),
    tier: text('tier').notNull(), // OutfitTierSlug: 'business' | 'smart-casual' | 'casual'
    title: text('title').notNull(),
    anchorItem: text('anchor_item').notNull(),
    keyPieces: text('key_pieces', { mode: 'json' }).notNull(),
    shoes: text('shoes', { mode: 'json' }).notNull(),
    accessories: text('accessories', { mode: 'json' }).notNull(),
    fitNotes: text('fit_notes', { mode: 'json' }).notNull(),
    whyItWorks: text('why_it_works').notNull(),
    stylingDirection: text('styling_direction').notNull(),
    detailNotes: text('detail_notes', { mode: 'json' }).notNull(),
    sketchStatus: text('sketch_status').notNull().default('pending'),
    sketchImagePath: text('sketch_image_path'),
    sketchImageMimeType: text('sketch_image_mime_type'),
    sketchErrorCode: text('sketch_error_code'),
    sketchErrorMessage: text('sketch_error_message'),
    variantIndex: integer('variant_index').notNull().default(0),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (t) => [uniqueIndex('tier_results_outfit_result_tier_idx').on(t.outfitResultId, t.tier)],
);

// ── Saved outfits / week plan ─────────────────────────────────────────────────
// Consolidates Postgres's ClosetOutfitFavourite + SavedOutfitSync (and
// ClosetOutfitWeekPlanItem + WeekPlanSync) into one table each -- see the
// module comment's point #3. `source` preserves which generation surface
// produced the saved outfit, the one real distinction those table pairs
// ever carried.

export const savedOutfits = sqliteTable(
  'saved_outfits',
  {
    id: text('id').primaryKey(),
    requestId: text('request_id').notNull(),
    source: text('source').notNull(), // 'create-a-look' | 'closet-only'
    /** JSON-encoded LookRequestInput -- the full request that produced this outfit. */
    input: text('input', { mode: 'json' }).notNull(),
    /** JSON-encoded LookRecommendation (one tier's full result). */
    recommendation: text('recommendation', { mode: 'json' }).notNull(),
    savedAt: timestamp('saved_at').notNull(),
    deletedAt: timestamp('deleted_at'),
  },
  (t) => [index('saved_outfits_request_id_idx').on(t.requestId), index('saved_outfits_deleted_at_idx').on(t.deletedAt)],
);

export const weekPlanItems = sqliteTable(
  'week_plan_items',
  {
    id: text('id').primaryKey(),
    dayKey: text('day_key').notNull(),
    dayLabel: text('day_label').notNull(),
    source: text('source').notNull(), // 'create-a-look' | 'closet-only'
    requestId: text('request_id').notNull(),
    input: text('input', { mode: 'json' }).notNull(),
    recommendation: text('recommendation', { mode: 'json' }).notNull(),
    assignedAt: timestamp('assigned_at').notNull(),
    deletedAt: timestamp('deleted_at'),
  },
  (t) => [uniqueIndex('week_plan_items_day_key_idx').on(t.dayKey)],
);

// ── Wear tracking (Project Rotation, migration 0007) ──────────────────────────
// Planned-vs-actual separation (ROTATION_DATA_MODEL.md §1): week_plan_items /
// saved_outfits represent what was recommended or planned and are never
// mutated by wear tracking. wear_events represents what was actually worn,
// on a specific date, optionally referencing the plan it confirms. A plan
// can exist with no wear event; a wear event can exist with no plan
// (ad-hoc logging). deletedAt soft-delete (not week_plan_items' hard
// delete-then-insert) because undo/correction is an explicit requirement
// here — see §4's state-machine rules.

export const wearEvents = sqliteTable(
  'wear_events',
  {
    id: text('id').primaryKey(),
    wornDate: text('worn_date').notNull(), // "YYYY-MM-DD", getLocalDayKey convention
    sourceType: text('source_type').notNull(), // 'planned' | 'ad-hoc'
    sourceWeekPlanItemId: text('source_week_plan_item_id').references(() => weekPlanItems.id, { onDelete: 'set null' }),
    /**
     * Project Rotation Package 6, Workstream D — the week_plan_items row's
     * OWN requestId (stable across a sketch refresh, which always keeps
     * the same requestId; genuinely different for a real "Change outfit"
     * replacement) at the moment this confirmation was logged. Distinct
     * from sourceWeekPlanItemId, which identifies a specific ROW and goes
     * stale/null on every refresh — this identifies the OUTFIT, so a
     * 'planned' confirmation can be told apart from a stale one left
     * behind by a since-replaced plan. Null for an ad-hoc event (no plan
     * to compare against) and for any 'planned' event logged before this
     * column existed — never backfilled; see week-wear-confirmation.ts's
     * confirmPlannedDay for how a null value is treated.
     */
    sourceRequestId: text('source_request_id'),
    /** Denormalized short display title (buildEditorialOutfitTitle-style) — the source plan/saved-outfit row may later be deleted; history should still read sensibly. */
    outfitLabel: text('outfit_label').notNull(),
    /** True if what was actually worn differs from the plan (substitution/addition). Stored at confirmation time, not recomputed, so a later edit to the source plan can't silently rewrite history. */
    wasModified: integer('was_modified', { mode: 'boolean' }).notNull().default(false),
    notes: text('notes'),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
    deletedAt: timestamp('deleted_at'),
  },
  (t) => [
    index('wear_events_worn_date_idx').on(t.wornDate),
    index('wear_events_source_plan_item_idx').on(t.sourceWeekPlanItemId),
  ],
);

export const wearEventItems = sqliteTable(
  'wear_event_items',
  {
    id: text('id').primaryKey(),
    wearEventId: text('wear_event_id')
      .notNull()
      .references(() => wearEvents.id, { onDelete: 'cascade' }),
    /** Nullable so history survives a later garment deletion — see ROTATION_DATA_MODEL.md §5.3. Closet items are soft-deleted in this app today (never hard-deleted), so this only fires for a genuine hard delete. */
    closetItemId: text('closet_item_id').references(() => closetItems.id, { onDelete: 'set null' }),
    /** Denormalized title/category at the time of logging, so the row still reads correctly after closetItemId goes null. */
    itemLabelSnapshot: text('item_label_snapshot').notNull(),
    /** Reuses the existing piece-role vocabulary: 'anchor' | 'key-piece' | 'shoes' | 'accessory' — no second taxonomy. */
    role: text('role'),
    /** True if this garment was already in the source plan's resolved piece list; false if substituted or added at confirmation time. */
    wasPlanned: integer('was_planned', { mode: 'boolean' }).notNull().default(false),
    createdAt: timestamp('created_at').notNull(),
  },
  (t) => [index('wear_event_items_event_idx').on(t.wearEventId), index('wear_event_items_closet_item_idx').on(t.closetItemId)],
);

/**
 * Project Rotation — Daily Cycle (wear-confirmation/next-morning-follow-up
 * package). A deliberate, explicit "I did not wear the planned outfit"
 * record — genuinely distinct from a wear_events row (no wear happened, so
 * no wear_event/care-task side effects are ever appropriate here; see
 * lib/wear-tracking/week-wear-confirmation.ts's declinePlannedDay). Mirrors
 * wear_events' own stale-detection identity model (sourceRequestId compared
 * against the day's CURRENT plan, never the row's own id, since
 * week_plan_items rows get recreated on every background sketch refresh)
 * rather than inventing a second one. Soft-deleted (deletedAt) on "I did
 * wear it after all" — never hard-deleted, so the decline stays
 * reconstructable as history.
 */
export const wearDeclines = sqliteTable(
  'wear_declines',
  {
    id: text('id').primaryKey(),
    dayKey: text('day_key').notNull(), // "YYYY-MM-DD", same convention as wear_events.worn_date
    sourceWeekPlanItemId: text('source_week_plan_item_id').references(() => weekPlanItems.id, { onDelete: 'set null' }),
    /** Same role as wear_events.source_request_id — the plan's OWN requestId at decline time, so a later plan replacement can be told apart from a mere sketch refresh. */
    sourceRequestId: text('source_request_id'),
    declinedAt: timestamp('declined_at').notNull(),
    createdAt: timestamp('created_at').notNull(),
    deletedAt: timestamp('deleted_at'),
  },
  (t) => [index('wear_declines_day_key_idx').on(t.dayKey)],
);

// ── Garment care (Project Rotation, migration 0008) ───────────────────────────
// Package 3 (Care Service) territory — not implemented in this pass beyond
// the schema itself, so later work has a stable, already-reviewed shape to
// build on (ROTATION_DATA_MODEL.md §2/§7). No professional_care_batch_items
// join table: a batch's membership is just "the care_tasks whose
// professional_care_batch_id equals this id" (mirrors how
// ClosetOutfitFavourite+SavedOutfitSync were consolidated — module comment
// #3 above).

export const professionalCareBatches = sqliteTable('professional_care_batches', {
  id: text('id').primaryKey(),
  pickupDate: text('pickup_date').notNull(), // "YYYY-MM-DD" — the Monday
  /** Computed once at creation (pickup_date + cadence) and stored, not re-derived — a later cadence-rule change can't rewrite a past batch's expectation. */
  expectedReturnDate: text('expected_return_date').notNull(),
  /** 'scheduled' | 'picked-up' | 'returned' | 'partially-returned' | 'delayed' — a rollup, recomputed from this batch's care_tasks by the service layer, never hand-set by the UI. */
  status: text('status').notNull(),
  actualReturnDate: text('actual_return_date'),
  /** e.g. "2 of 3 items returned — 1 delayed", filled by the reconciliation routine. */
  returnNote: text('return_note'),
  /** "HH:MM", 24h — Project Rotation Package 3. Defaults to the care service's configured return time (Friday evening by default) when a batch doesn't override it. */
  expectedReturnTime: text('expected_return_time'),
  /** Project Rotation Package 3: true only when a garment's return was explicitly confirmed (an explicit completeCareTask call) — false when the cold-launch reconciliation routine auto-assumed it. See ROTATION_PACKAGE_3_4_REPORT.md §2/§4 for the assumed-vs-confirmed distinction this preserves. */
  returnConfirmed: integer('return_confirmed', { mode: 'boolean' }).notNull().default(false),
  /** Project Rotation Package 5 (Decision 1): the real moment `confirmBatchHandoff` ran — distinct from `pickupDate` (the planned day) and `createdAt` (when the draft was started). Null while the batch is still 'draft'. */
  handedOffAt: timestamp('handed_off_at'),
  createdAt: timestamp('created_at').notNull(),
  updatedAt: timestamp('updated_at').notNull(),
});

export const careTasks = sqliteTable(
  'care_tasks',
  {
    id: text('id').primaryKey(),
    closetItemId: text('closet_item_id')
      .notNull()
      .references(() => closetItems.id, { onDelete: 'cascade' }), // a care task is meaningless without its garment — cascade is correct here, unlike wear_event_items
    taskType: text('task_type').notNull(), // 'home-laundry' | 'home-steam' | 'professional-press' | 'professional-dry-clean'
    status: text('status').notNull(), // 'queued' | 'in-progress' | 'done' | 'cancelled'
    /** Captured from the task-type default at creation time, not recomputed later — "steam care without resetting cleaning counters" (home-steam defaults false; every other type defaults true). */
    resetsWearCounter: integer('resets_wear_counter', { mode: 'boolean' }).notNull(),
    professionalCareBatchId: text('professional_care_batch_id').references(() => professionalCareBatches.id, { onDelete: 'set null' }),
    queuedAt: timestamp('queued_at').notNull(),
    startedAt: timestamp('started_at'),
    completedAt: timestamp('completed_at'), // idempotency anchor — see ROTATION_DATA_MODEL.md §4
    cancelledAt: timestamp('cancelled_at'),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (t) => [
    index('care_tasks_closet_item_idx').on(t.closetItemId),
    index('care_tasks_batch_idx').on(t.professionalCareBatchId),
    index('care_tasks_status_idx').on(t.status),
  ],
);

// Project Rotation Package 5 (Decision 1): an explicit, append-only audit
// trail for professional-care batch membership changes. Draft-stage
// additions/removals are logged here too (isCorrection: false) so a
// batch's full membership history is reconstructable, but the table
// exists specifically to make POST-handoff corrections auditable rather
// than silent row edits (ROTATION_PACKAGE_5_REPORT.md §4) — never read
// to derive batch status itself (that stays care_tasks-derived, per
// ROTATION_DATA_MODEL.md §2).
export const careBatchMembershipEvents = sqliteTable(
  'care_batch_membership_events',
  {
    id: text('id').primaryKey(),
    professionalCareBatchId: text('professional_care_batch_id')
      .notNull()
      .references(() => professionalCareBatches.id, { onDelete: 'cascade' }),
    closetItemId: text('closet_item_id').references(() => closetItems.id, { onDelete: 'set null' }),
    careTaskId: text('care_task_id').references(() => careTasks.id, { onDelete: 'set null' }),
    action: text('action').notNull(), // 'added' | 'removed'
    isCorrection: integer('is_correction', { mode: 'boolean' }).notNull().default(false),
    note: text('note'),
    occurredAt: timestamp('occurred_at').notNull(),
  },
  (t) => [index('care_batch_membership_events_batch_idx').on(t.professionalCareBatchId)],
);

// ── Fit checks ──────────────────────────────────────────────────────────────

export const compatibilityChecks = sqliteTable('compatibility_checks', {
  id: text('id').primaryKey(),
  profileId: text('profile_id').references(() => profiles.id, { onDelete: 'set null' }),
  imagePath: text('image_path'),
  imageMimeType: text('image_mime_type'),
  imageWidth: integer('image_width'),
  imageHeight: integer('image_height'),
  verdict: text('verdict').notNull(), // AnalysisVerdict
  stylistNotes: text('stylist_notes', { mode: 'json' }).notNull(),
  suggestedChanges: text('suggested_changes', { mode: 'json' }).notNull(),
  rawResponse: text('raw_response', { mode: 'json' }),
  createdAt: timestamp('created_at').notNull(),
  updatedAt: timestamp('updated_at').notNull(),
});

export const selfieReviews = sqliteTable('selfie_reviews', {
  id: text('id').primaryKey(),
  profileId: text('profile_id').references(() => profiles.id, { onDelete: 'set null' }),
  imagePath: text('image_path'),
  imageMimeType: text('image_mime_type'),
  imageWidth: integer('image_width'),
  imageHeight: integer('image_height'),
  verdict: text('verdict').notNull(),
  stylistNotes: text('stylist_notes', { mode: 'json' }).notNull(),
  suggestedChanges: text('suggested_changes', { mode: 'json' }).notNull(),
  rawResponse: text('raw_response', { mode: 'json' }),
  createdAt: timestamp('created_at').notNull(),
  updatedAt: timestamp('updated_at').notNull(),
});

// ── Travel ──────────────────────────────────────────────────────────────────

export const tripPlans = sqliteTable('trip_plans', {
  id: text('id').primaryKey(),
  destination: text('destination').notNull(),
  country: text('country').notNull(),
  departureDate: text('departure_date').notNull(), // YYYY-MM-DD, same as server
  returnDate: text('return_date').notNull(),
  numDays: integer('num_days').notNull(),
  travelParty: text('travel_party').notNull(),
  purposes: text('purposes', { mode: 'json' }).$type<string[]>().notNull(),
  climateLabel: text('climate_label').notNull(),
  styleVibe: text('style_vibe').notNull(),
  willSwim: integer('will_swim', { mode: 'boolean' }).notNull().default(false),
  fancyNights: integer('fancy_nights', { mode: 'boolean' }).notNull().default(false),
  workoutClothes: integer('workout_clothes', { mode: 'boolean' }).notNull().default(false),
  laundryAccess: text('laundry_access').notNull().default('Unsure'),
  shoesCount: text('shoes_count').notNull().default('2'),
  jacketsCount: text('jackets_count').notNull().default('1'),
  carryOnOnly: integer('carry_on_only', { mode: 'boolean' }).notNull().default(false),
  rewearOk: integer('rewear_ok', { mode: 'boolean' }).notNull().default(false),
  activities: text('activities'),
  dressCode: text('dress_code'),
  specialNeeds: text('special_needs'),
  anchorMode: text('anchor_mode'),
  status: text('status').notNull().default('draft'),
  tripId: text('trip_id'),
  createdAt: timestamp('created_at').notNull(),
  updatedAt: timestamp('updated_at').notNull(),
});

export const tripAnchors = sqliteTable(
  'trip_anchors',
  {
    id: text('id').primaryKey(),
    tripPlanId: text('trip_plan_id')
      .notNull()
      .references(() => tripPlans.id, { onDelete: 'cascade' }),
    slotId: text('slot_id'),
    label: text('label').notNull(),
    category: text('category').notNull(),
    source: text('source').notNull(),
    closetItemId: text('closet_item_id'),
    imagePath: text('image_path'),
    rationale: text('rationale'),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (t) => [index('trip_anchors_trip_plan_id_idx').on(t.tripPlanId)],
);

export const savedTrips = sqliteTable('saved_trips', {
  id: text('id').primaryKey(),
  tripId: text('trip_id').notNull().unique(),
  destination: text('destination').notNull(),
  country: text('country').notNull(),
  departureDate: text('departure_date').notNull(),
  returnDate: text('return_date').notNull(),
  travelParty: text('travel_party').notNull(),
  climateLabel: text('climate_label').notNull(),
  styleVibe: text('style_vibe').notNull(),
  purposes: text('purposes', { mode: 'json' }).$type<string[]>().notNull(),
  activities: text('activities'),
  dressCode: text('dress_code'),
  /** JSON-encoded TripOutfitDay[] -- image refs inside are paths, same convention as everywhere else in this schema. */
  days: text('days', { mode: 'json' }).notNull(),
  savedAt: timestamp('saved_at').notNull(),
  updatedAt: timestamp('updated_at').notNull(),
});

// ── Fragrances ────────────────────────────────────────────────────────────────
// Per-device catalog cache now (see module comment #5) -- structurally
// identical to the server's shared Fragrance table, just no longer shared
// across users.

export const fragrances = sqliteTable(
  'fragrances',
  {
    id: text('id').primaryKey(),
    brand: text('brand').notNull(),
    name: text('name').notNull(),
    concentration: text('concentration'),
    normalizedBrand: text('normalized_brand').notNull(),
    normalizedName: text('normalized_name').notNull(),
    canonicalKey: text('canonical_key').notNull().unique(),
    topNotes: text('top_notes', { mode: 'json' }),
    middleNotes: text('middle_notes', { mode: 'json' }),
    baseNotes: text('base_notes', { mode: 'json' }),
    mainAccords: text('main_accords', { mode: 'json' }),
    primaryVibe: text('primary_vibe'),
    secondaryVibes: text('secondary_vibes', { mode: 'json' }),
    seasonality: text('seasonality', { mode: 'json' }),
    dayNight: text('day_night', { mode: 'json' }),
    formality: text('formality', { mode: 'json' }),
    profileSource: text('profile_source').notNull().default('manual'),
    profileModel: text('profile_model'),
    profileVersion: text('profile_version'),
    profileConfidence: real('profile_confidence'),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (t) => [index('fragrances_normalized_brand_idx').on(t.normalizedBrand), index('fragrances_normalized_name_idx').on(t.normalizedName)],
);

export const userFragrances = sqliteTable(
  'user_fragrances',
  {
    id: text('id').primaryKey(),
    fragranceId: text('fragrance_id')
      .notNull()
      .references(() => fragrances.id),
    originalImagePath: text('original_image_path'),
    bottleSketchImagePath: text('bottle_sketch_image_path'),
    bottleSketchStatus: text('bottle_sketch_status').notNull().default('not_started'),
    isSignature: integer('is_signature', { mode: 'boolean' }).notNull().default(false),
    currentVolumeMl: integer('current_volume_ml'),
    userNotes: text('user_notes'),
    profileOverrides: text('profile_overrides', { mode: 'json' }),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (t) => [uniqueIndex('user_fragrances_fragrance_id_idx').on(t.fragranceId)],
);

// ── Haircut ─────────────────────────────────────────────────────────────────

export const haircutSessions = sqliteTable(
  'haircut_sessions',
  {
    id: text('id').primaryKey(),
    headshotImagePath: text('headshot_image_path').notNull(),
    hemisphere: text('hemisphere'),
    region: text('region'),
    fashionGender: text('fashion_gender'),
    savedAt: timestamp('saved_at'),
    chosenOptionId: text('chosen_option_id'),
    guideData: text('guide_data', { mode: 'json' }),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (t) => [index('haircut_sessions_saved_at_idx').on(t.savedAt)],
);

export const haircutOptions = sqliteTable(
  'haircut_options',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => haircutSessions.id, { onDelete: 'cascade' }),
    styleKey: text('style_key').notNull(),
    styleLabel: text('style_label').notNull(),
    styleSummary: text('style_summary').notNull(),
    status: text('status').notNull().default('pending'),
    imagePath: text('image_path'),
    imageMimeType: text('image_mime_type'),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (t) => [index('haircut_options_session_id_idx').on(t.sessionId)],
);

// ── Seasonal content ──────────────────────────────────────────────────────────
// Per-device generation cache now (module comment #5) -- refreshed
// on-device per the staleness check described in the architecture
// assessment §6, rather than read from a shared server cache.

export const seasonalTrendProfiles = sqliteTable(
  'seasonal_trend_profiles',
  {
    id: text('id').primaryKey(),
    season: text('season').notNull(),
    year: integer('year').notNull(),
    fashionGender: text('fashion_gender').notNull(),
    hemisphere: text('hemisphere').notNull(),
    region: text('region'),
    schemaVersion: integer('schema_version').notNull().default(1),
    status: text('status').notNull().default('valid'),
    business: text('business', { mode: 'json' }).notNull(),
    smartCasual: text('smart_casual', { mode: 'json' }).notNull(),
    casual: text('casual', { mode: 'json' }).notNull(),
    invalidReason: text('invalid_reason'),
    generatedAt: timestamp('generated_at').notNull(),
    createdAt: timestamp('created_at').notNull(),
  },
  (t) => [uniqueIndex('seasonal_trend_profiles_key_idx').on(t.season, t.year, t.fashionGender, t.hemisphere)],
);

export const haircutTrendProfiles = sqliteTable(
  'haircut_trend_profiles',
  {
    id: text('id').primaryKey(),
    season: text('season').notNull(),
    year: integer('year').notNull(),
    fashionGender: text('fashion_gender').notNull(),
    hemisphere: text('hemisphere').notNull(),
    region: text('region'),
    schemaVersion: integer('schema_version').notNull().default(1),
    status: text('status').notNull().default('valid'),
    styles: text('styles', { mode: 'json' }).notNull(),
    invalidReason: text('invalid_reason'),
    generatedAt: timestamp('generated_at').notNull(),
    createdAt: timestamp('created_at').notNull(),
  },
  (t) => [uniqueIndex('haircut_trend_profiles_key_idx').on(t.season, t.year, t.fashionGender, t.hemisphere)],
);

export const seasonalColorPalettes = sqliteTable(
  'seasonal_color_palettes',
  {
    id: text('id').primaryKey(),
    season: text('season').notNull(),
    year: integer('year').notNull(),
    fashionGender: text('fashion_gender').notNull(),
    hemisphere: text('hemisphere').notNull(),
    region: text('region'),
    schemaVersion: integer('schema_version').notNull().default(1),
    status: text('status').notNull().default('valid'),
    colors: text('colors', { mode: 'json' }).notNull(),
    invalidReason: text('invalid_reason'),
    generatedAt: timestamp('generated_at').notNull(),
    createdAt: timestamp('created_at').notNull(),
  },
  (t) => [uniqueIndex('seasonal_color_palettes_key_idx').on(t.season, t.year, t.fashionGender, t.hemisphere)],
);

export const trendSketches = sqliteTable(
  'trend_sketches',
  {
    id: text('id').primaryKey(),
    fashionGender: text('fashion_gender').notNull(),
    trendNameKey: text('trend_name_key').notNull(),
    trendName: text('trend_name').notNull(),
    formality: text('formality').notNull(),
    trendData: text('trend_data', { mode: 'json' }),
    status: text('status').notNull().default('pending'),
    imagePath: text('image_path'),
    imageMimeType: text('image_mime_type'),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    firstGeneratedAt: timestamp('first_generated_at').notNull(),
    lastSeenAt: timestamp('last_seen_at').notNull(),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (t) => [uniqueIndex('trend_sketches_key_idx').on(t.fashionGender, t.trendNameKey)],
);

export const colorSwatchSketches = sqliteTable(
  'color_swatch_sketches',
  {
    id: text('id').primaryKey(),
    fashionGender: text('fashion_gender').notNull(),
    colorNameKey: text('color_name_key').notNull(),
    colorName: text('color_name').notNull(),
    colorData: text('color_data', { mode: 'json' }),
    status: text('status').notNull().default('pending'),
    imagePath: text('image_path'),
    imageMimeType: text('image_mime_type'),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    firstGeneratedAt: timestamp('first_generated_at').notNull(),
    lastSeenAt: timestamp('last_seen_at').notNull(),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (t) => [uniqueIndex('color_swatch_sketches_key_idx').on(t.fashionGender, t.colorNameKey)],
);

export const trendFeedback = sqliteTable(
  'trend_feedback',
  {
    id: text('id').primaryKey(),
    fashionGender: text('fashion_gender').notNull(),
    trendNameKey: text('trend_name_key').notNull(),
    feedback: text('feedback').notNull(), // 'up' | 'down'
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (t) => [uniqueIndex('trend_feedback_key_idx').on(t.fashionGender, t.trendNameKey)],
);

export const colorFeedback = sqliteTable(
  'color_feedback',
  {
    id: text('id').primaryKey(),
    fashionGender: text('fashion_gender').notNull(),
    colorNameKey: text('color_name_key').notNull(),
    feedback: text('feedback').notNull(),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
  },
  (t) => [uniqueIndex('color_feedback_key_idx').on(t.fashionGender, t.colorNameKey)],
);

// ── AI usage (local spend tracking, BYOK) ─────────────────────────────────────
// Under BYOK (architecture assessment §6), there is no shared bill to
// protect server-side -- this is now purely a convenience for the user to
// see their own spend against their own key, not an operator cost control.

export const aiUsageEntries = sqliteTable(
  'ai_usage_entries',
  {
    id: text('id').primaryKey(),
    monthKey: text('month_key').notNull(),
    feature: text('feature').notNull(),
    model: text('model').notNull(),
    costUsd: real('cost_usd').notNull(),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    createdAt: timestamp('created_at').notNull(),
  },
  (t) => [index('ai_usage_entries_month_key_idx').on(t.monthKey)],
);

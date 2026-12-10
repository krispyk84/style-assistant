CREATE TABLE `ai_usage_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`month_key` text NOT NULL,
	`feature` text NOT NULL,
	`model` text NOT NULL,
	`cost_usd` real NOT NULL,
	`input_tokens` integer,
	`output_tokens` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ai_usage_entries_month_key_idx` ON `ai_usage_entries` (`month_key`);--> statement-breakpoint
CREATE TABLE `closet_analysis_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`closet_hash` text NOT NULL,
	`item_count` integer NOT NULL,
	`total_score` integer NOT NULL,
	`formality_range` integer NOT NULL,
	`color_versatility` integer NOT NULL,
	`seasonal_coverage` integer NOT NULL,
	`layering_options` integer NOT NULL,
	`occasion_coverage` integer NOT NULL,
	`summary` text NOT NULL,
	`deficient_category` text NOT NULL,
	`excess_category` text NOT NULL,
	`item_signatures` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `closet_analysis_snapshots_created_at_idx` ON `closet_analysis_snapshots` (`created_at`);--> statement-breakpoint
CREATE TABLE `closet_items` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`brand` text DEFAULT '' NOT NULL,
	`size` text DEFAULT '' NOT NULL,
	`category` text DEFAULT 'Clothing' NOT NULL,
	`subcategory` text,
	`primary_color` text,
	`color_family` text,
	`material` text,
	`formality` text,
	`silhouette` text,
	`season` text,
	`weight` text,
	`pattern` text,
	`notes` text,
	`fit_status` text,
	`lens_shape` text,
	`frame_color` text,
	`uploaded_image_path` text,
	`uploaded_image_mime_type` text,
	`sketch_image_path` text,
	`sketch_image_mime_type` text,
	`sketch_status` text DEFAULT 'failed' NOT NULL,
	`times_anchored` integer DEFAULT 0 NOT NULL,
	`last_anchored_at` integer,
	`match_count` integer DEFAULT 0 NOT NULL,
	`saved_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `closet_items_category_idx` ON `closet_items` (`category`);--> statement-breakpoint
CREATE INDEX `closet_items_deleted_at_idx` ON `closet_items` (`deleted_at`);--> statement-breakpoint
CREATE TABLE `closet_outfit_feedback` (
	`id` text PRIMARY KEY NOT NULL,
	`formality` text NOT NULL,
	`title` text NOT NULL,
	`item_ids` text NOT NULL,
	`feedback` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `closet_outfit_feedback_created_at_idx` ON `closet_outfit_feedback` (`created_at`);--> statement-breakpoint
CREATE INDEX `closet_outfit_feedback_feedback_idx` ON `closet_outfit_feedback` (`feedback`);--> statement-breakpoint
CREATE TABLE `color_feedback` (
	`id` text PRIMARY KEY NOT NULL,
	`fashion_gender` text NOT NULL,
	`color_name_key` text NOT NULL,
	`feedback` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `color_feedback_key_idx` ON `color_feedback` (`fashion_gender`,`color_name_key`);--> statement-breakpoint
CREATE TABLE `color_swatch_sketches` (
	`id` text PRIMARY KEY NOT NULL,
	`fashion_gender` text NOT NULL,
	`color_name_key` text NOT NULL,
	`color_name` text NOT NULL,
	`color_data` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`image_path` text,
	`image_mime_type` text,
	`error_code` text,
	`error_message` text,
	`first_generated_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `color_swatch_sketches_key_idx` ON `color_swatch_sketches` (`fashion_gender`,`color_name_key`);--> statement-breakpoint
CREATE TABLE `compatibility_checks` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text,
	`image_path` text,
	`image_mime_type` text,
	`image_width` integer,
	`image_height` integer,
	`verdict` text NOT NULL,
	`stylist_notes` text NOT NULL,
	`suggested_changes` text NOT NULL,
	`raw_response` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `fragrances` (
	`id` text PRIMARY KEY NOT NULL,
	`brand` text NOT NULL,
	`name` text NOT NULL,
	`concentration` text,
	`normalized_brand` text NOT NULL,
	`normalized_name` text NOT NULL,
	`canonical_key` text NOT NULL,
	`top_notes` text,
	`middle_notes` text,
	`base_notes` text,
	`main_accords` text,
	`primary_vibe` text,
	`secondary_vibes` text,
	`seasonality` text,
	`day_night` text,
	`formality` text,
	`profile_source` text DEFAULT 'manual' NOT NULL,
	`profile_model` text,
	`profile_version` text,
	`profile_confidence` real,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fragrances_canonical_key_unique` ON `fragrances` (`canonical_key`);--> statement-breakpoint
CREATE INDEX `fragrances_normalized_brand_idx` ON `fragrances` (`normalized_brand`);--> statement-breakpoint
CREATE INDEX `fragrances_normalized_name_idx` ON `fragrances` (`normalized_name`);--> statement-breakpoint
CREATE TABLE `haircut_options` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`style_key` text NOT NULL,
	`style_label` text NOT NULL,
	`style_summary` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`image_path` text,
	`image_mime_type` text,
	`error_code` text,
	`error_message` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `haircut_sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `haircut_options_session_id_idx` ON `haircut_options` (`session_id`);--> statement-breakpoint
CREATE TABLE `haircut_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`headshot_image_path` text NOT NULL,
	`hemisphere` text,
	`region` text,
	`fashion_gender` text,
	`saved_at` integer,
	`chosen_option_id` text,
	`guide_data` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `haircut_sessions_saved_at_idx` ON `haircut_sessions` (`saved_at`);--> statement-breakpoint
CREATE TABLE `haircut_trend_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`season` text NOT NULL,
	`year` integer NOT NULL,
	`fashion_gender` text NOT NULL,
	`hemisphere` text NOT NULL,
	`region` text,
	`schema_version` integer DEFAULT 1 NOT NULL,
	`status` text DEFAULT 'valid' NOT NULL,
	`styles` text NOT NULL,
	`invalid_reason` text,
	`generated_at` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `haircut_trend_profiles_key_idx` ON `haircut_trend_profiles` (`season`,`year`,`fashion_gender`,`hemisphere`);--> statement-breakpoint
CREATE TABLE `outfit_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text,
	`anchor_item_description` text NOT NULL,
	`anchor_image_path` text,
	`anchor_image_mime_type` text,
	`photo_pending` integer DEFAULT false NOT NULL,
	`selected_tiers` text NOT NULL,
	`weather_context` text,
	`prompt_version` text DEFAULT 'mock-v1' NOT NULL,
	`status` text DEFAULT 'completed' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `outfit_results` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`status` text NOT NULL,
	`raw_response` text,
	`generated_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`request_id`) REFERENCES `outfit_requests`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `outfit_results_request_id_idx` ON `outfit_results` (`request_id`);--> statement-breakpoint
CREATE TABLE `profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	`gender` text NOT NULL,
	`height_cm` real NOT NULL,
	`weight_kg` real NOT NULL,
	`fit_preference` text NOT NULL,
	`style_preference` text NOT NULL,
	`budget` text NOT NULL,
	`hair_color` text NOT NULL,
	`skin_tone` text NOT NULL,
	`summer_bottom_preference` text DEFAULT 'prefer-trousers' NOT NULL,
	`temperature_unit` text DEFAULT 'celsius' NOT NULL,
	`body_type` text,
	`weight_distribution` text,
	`fit_tendency` text,
	`notes` text,
	`onboarding_completed` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `saved_outfits` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`source` text NOT NULL,
	`input` text NOT NULL,
	`recommendation` text NOT NULL,
	`saved_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `saved_outfits_request_id_idx` ON `saved_outfits` (`request_id`);--> statement-breakpoint
CREATE INDEX `saved_outfits_deleted_at_idx` ON `saved_outfits` (`deleted_at`);--> statement-breakpoint
CREATE TABLE `saved_trips` (
	`id` text PRIMARY KEY NOT NULL,
	`trip_id` text NOT NULL,
	`destination` text NOT NULL,
	`country` text NOT NULL,
	`departure_date` text NOT NULL,
	`return_date` text NOT NULL,
	`travel_party` text NOT NULL,
	`climate_label` text NOT NULL,
	`style_vibe` text NOT NULL,
	`purposes` text NOT NULL,
	`activities` text,
	`dress_code` text,
	`days` text NOT NULL,
	`saved_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `saved_trips_trip_id_unique` ON `saved_trips` (`trip_id`);--> statement-breakpoint
CREATE TABLE `seasonal_color_palettes` (
	`id` text PRIMARY KEY NOT NULL,
	`season` text NOT NULL,
	`year` integer NOT NULL,
	`fashion_gender` text NOT NULL,
	`hemisphere` text NOT NULL,
	`region` text,
	`schema_version` integer DEFAULT 1 NOT NULL,
	`status` text DEFAULT 'valid' NOT NULL,
	`colors` text NOT NULL,
	`invalid_reason` text,
	`generated_at` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `seasonal_color_palettes_key_idx` ON `seasonal_color_palettes` (`season`,`year`,`fashion_gender`,`hemisphere`);--> statement-breakpoint
CREATE TABLE `seasonal_trend_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`season` text NOT NULL,
	`year` integer NOT NULL,
	`fashion_gender` text NOT NULL,
	`hemisphere` text NOT NULL,
	`region` text,
	`schema_version` integer DEFAULT 1 NOT NULL,
	`status` text DEFAULT 'valid' NOT NULL,
	`business` text NOT NULL,
	`smart_casual` text NOT NULL,
	`casual` text NOT NULL,
	`invalid_reason` text,
	`generated_at` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `seasonal_trend_profiles_key_idx` ON `seasonal_trend_profiles` (`season`,`year`,`fashion_gender`,`hemisphere`);--> statement-breakpoint
CREATE TABLE `selfie_reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`profile_id` text,
	`image_path` text,
	`image_mime_type` text,
	`image_width` integer,
	`image_height` integer,
	`verdict` text NOT NULL,
	`stylist_notes` text NOT NULL,
	`suggested_changes` text NOT NULL,
	`raw_response` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`profile_id`) REFERENCES `profiles`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `tier_results` (
	`id` text PRIMARY KEY NOT NULL,
	`outfit_result_id` text NOT NULL,
	`tier` text NOT NULL,
	`title` text NOT NULL,
	`anchor_item` text NOT NULL,
	`key_pieces` text NOT NULL,
	`shoes` text NOT NULL,
	`accessories` text NOT NULL,
	`fit_notes` text NOT NULL,
	`why_it_works` text NOT NULL,
	`styling_direction` text NOT NULL,
	`detail_notes` text NOT NULL,
	`sketch_status` text DEFAULT 'pending' NOT NULL,
	`sketch_image_path` text,
	`sketch_image_mime_type` text,
	`sketch_error_code` text,
	`sketch_error_message` text,
	`variant_index` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`outfit_result_id`) REFERENCES `outfit_results`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tier_results_outfit_result_tier_idx` ON `tier_results` (`outfit_result_id`,`tier`);--> statement-breakpoint
CREATE TABLE `trend_feedback` (
	`id` text PRIMARY KEY NOT NULL,
	`fashion_gender` text NOT NULL,
	`trend_name_key` text NOT NULL,
	`feedback` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `trend_feedback_key_idx` ON `trend_feedback` (`fashion_gender`,`trend_name_key`);--> statement-breakpoint
CREATE TABLE `trend_sketches` (
	`id` text PRIMARY KEY NOT NULL,
	`fashion_gender` text NOT NULL,
	`trend_name_key` text NOT NULL,
	`trend_name` text NOT NULL,
	`formality` text NOT NULL,
	`trend_data` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`image_path` text,
	`image_mime_type` text,
	`error_code` text,
	`error_message` text,
	`first_generated_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `trend_sketches_key_idx` ON `trend_sketches` (`fashion_gender`,`trend_name_key`);--> statement-breakpoint
CREATE TABLE `trip_anchors` (
	`id` text PRIMARY KEY NOT NULL,
	`trip_plan_id` text NOT NULL,
	`slot_id` text,
	`label` text NOT NULL,
	`category` text NOT NULL,
	`source` text NOT NULL,
	`closet_item_id` text,
	`image_path` text,
	`rationale` text,
	`position` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`trip_plan_id`) REFERENCES `trip_plans`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `trip_anchors_trip_plan_id_idx` ON `trip_anchors` (`trip_plan_id`);--> statement-breakpoint
CREATE TABLE `trip_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`destination` text NOT NULL,
	`country` text NOT NULL,
	`departure_date` text NOT NULL,
	`return_date` text NOT NULL,
	`num_days` integer NOT NULL,
	`travel_party` text NOT NULL,
	`purposes` text NOT NULL,
	`climate_label` text NOT NULL,
	`style_vibe` text NOT NULL,
	`will_swim` integer DEFAULT false NOT NULL,
	`fancy_nights` integer DEFAULT false NOT NULL,
	`workout_clothes` integer DEFAULT false NOT NULL,
	`laundry_access` text DEFAULT 'Unsure' NOT NULL,
	`shoes_count` text DEFAULT '2' NOT NULL,
	`jackets_count` text DEFAULT '1' NOT NULL,
	`carry_on_only` integer DEFAULT false NOT NULL,
	`rewear_ok` integer DEFAULT false NOT NULL,
	`activities` text,
	`dress_code` text,
	`special_needs` text,
	`anchor_mode` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`trip_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `user_fragrances` (
	`id` text PRIMARY KEY NOT NULL,
	`fragrance_id` text NOT NULL,
	`original_image_path` text,
	`bottle_sketch_image_path` text,
	`bottle_sketch_status` text DEFAULT 'not_started' NOT NULL,
	`is_signature` integer DEFAULT false NOT NULL,
	`current_volume_ml` integer,
	`user_notes` text,
	`profile_overrides` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`fragrance_id`) REFERENCES `fragrances`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_fragrances_fragrance_id_idx` ON `user_fragrances` (`fragrance_id`);--> statement-breakpoint
CREATE TABLE `week_plan_items` (
	`id` text PRIMARY KEY NOT NULL,
	`day_key` text NOT NULL,
	`day_label` text NOT NULL,
	`source` text NOT NULL,
	`request_id` text NOT NULL,
	`input` text NOT NULL,
	`recommendation` text NOT NULL,
	`assigned_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `week_plan_items_day_key_idx` ON `week_plan_items` (`day_key`);
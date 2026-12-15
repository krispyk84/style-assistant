ALTER TABLE `closet_items` ADD `wears_since_clean` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `closet_items` ADD `last_worn_at` integer;--> statement-breakpoint
ALTER TABLE `closet_items` ADD `last_cleaned_at` integer;--> statement-breakpoint
ALTER TABLE `closet_items` ADD `availability_status` text;--> statement-breakpoint
ALTER TABLE `closet_items` ADD `expected_available_at` text;--> statement-breakpoint
ALTER TABLE `closet_items` ADD `care_method_override` text;--> statement-breakpoint
ALTER TABLE `closet_items` ADD `wears_before_clean_override` integer;

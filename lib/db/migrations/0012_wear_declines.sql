CREATE TABLE `wear_declines` (
	`id` text PRIMARY KEY NOT NULL,
	`day_key` text NOT NULL,
	`source_week_plan_item_id` text,
	`source_request_id` text,
	`declined_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`source_week_plan_item_id`) REFERENCES `week_plan_items`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `wear_declines_day_key_idx` ON `wear_declines` (`day_key`);
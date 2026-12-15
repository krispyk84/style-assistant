CREATE TABLE `wear_event_items` (
	`id` text PRIMARY KEY NOT NULL,
	`wear_event_id` text NOT NULL,
	`closet_item_id` text,
	`item_label_snapshot` text NOT NULL,
	`role` text,
	`was_planned` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`wear_event_id`) REFERENCES `wear_events`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`closet_item_id`) REFERENCES `closet_items`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `wear_event_items_event_idx` ON `wear_event_items` (`wear_event_id`);--> statement-breakpoint
CREATE INDEX `wear_event_items_closet_item_idx` ON `wear_event_items` (`closet_item_id`);--> statement-breakpoint
CREATE TABLE `wear_events` (
	`id` text PRIMARY KEY NOT NULL,
	`worn_date` text NOT NULL,
	`source_type` text NOT NULL,
	`source_week_plan_item_id` text,
	`outfit_label` text NOT NULL,
	`was_modified` integer DEFAULT false NOT NULL,
	`notes` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`source_week_plan_item_id`) REFERENCES `week_plan_items`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `wear_events_worn_date_idx` ON `wear_events` (`worn_date`);--> statement-breakpoint
CREATE INDEX `wear_events_source_plan_item_idx` ON `wear_events` (`source_week_plan_item_id`);
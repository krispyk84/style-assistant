CREATE TABLE `care_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`closet_item_id` text NOT NULL,
	`task_type` text NOT NULL,
	`status` text NOT NULL,
	`resets_wear_counter` integer NOT NULL,
	`professional_care_batch_id` text,
	`queued_at` integer NOT NULL,
	`started_at` integer,
	`completed_at` integer,
	`cancelled_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`closet_item_id`) REFERENCES `closet_items`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`professional_care_batch_id`) REFERENCES `professional_care_batches`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `care_tasks_closet_item_idx` ON `care_tasks` (`closet_item_id`);--> statement-breakpoint
CREATE INDEX `care_tasks_batch_idx` ON `care_tasks` (`professional_care_batch_id`);--> statement-breakpoint
CREATE INDEX `care_tasks_status_idx` ON `care_tasks` (`status`);--> statement-breakpoint
CREATE TABLE `professional_care_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`pickup_date` text NOT NULL,
	`expected_return_date` text NOT NULL,
	`status` text NOT NULL,
	`actual_return_date` text,
	`return_note` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);

CREATE TABLE `care_batch_membership_events` (
	`id` text PRIMARY KEY NOT NULL,
	`professional_care_batch_id` text NOT NULL,
	`closet_item_id` text,
	`care_task_id` text,
	`action` text NOT NULL,
	`is_correction` integer DEFAULT false NOT NULL,
	`note` text,
	`occurred_at` integer NOT NULL,
	FOREIGN KEY (`professional_care_batch_id`) REFERENCES `professional_care_batches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`closet_item_id`) REFERENCES `closet_items`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`care_task_id`) REFERENCES `care_tasks`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `care_batch_membership_events_batch_idx` ON `care_batch_membership_events` (`professional_care_batch_id`);--> statement-breakpoint
ALTER TABLE `professional_care_batches` ADD `handed_off_at` integer;
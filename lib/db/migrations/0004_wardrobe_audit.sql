ALTER TABLE `closet_items` ADD `length` text;--> statement-breakpoint
ALTER TABLE `closet_items` ADD `structured_subtype` text;--> statement-breakpoint
ALTER TABLE `closet_items` ADD `layering_role` text;--> statement-breakpoint
ALTER TABLE `closet_items` ADD `closure` text;--> statement-breakpoint
ALTER TABLE `closet_items` ADD `collar` text;--> statement-breakpoint
CREATE TABLE `closet_audit_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`mode` text NOT NULL,
	`status` text NOT NULL,
	`total_items` integer NOT NULL,
	`analyzed_items` integer NOT NULL,
	`applied_items` integer NOT NULL,
	`pending_items` integer NOT NULL,
	`skipped_items` integer NOT NULL,
	`model` text,
	`prompt_version` text,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);--> statement-breakpoint
CREATE TABLE `closet_audit_results` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`closet_item_id` text NOT NULL,
	`status` text NOT NULL,
	`length` text,
	`structured_subtype` text,
	`layering_role` text,
	`closure` text,
	`collar` text,
	`confidence` integer,
	`skip_reason` text,
	`reviewed_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `closet_audit_runs`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE,
	FOREIGN KEY (`closet_item_id`) REFERENCES `closet_items`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE
);--> statement-breakpoint
CREATE UNIQUE INDEX `closet_audit_results_run_item_idx` ON `closet_audit_results` (`run_id`, `closet_item_id`);--> statement-breakpoint
CREATE INDEX `closet_audit_results_status_idx` ON `closet_audit_results` (`status`);--> statement-breakpoint
CREATE INDEX `closet_audit_results_item_idx` ON `closet_audit_results` (`closet_item_id`);

CREATE TABLE `collection_memberships` (
	`id` text PRIMARY KEY NOT NULL,
	`collection_id` text NOT NULL,
	`closet_item_id` text NOT NULL,
	`added_at` integer NOT NULL,
	FOREIGN KEY (`collection_id`) REFERENCES `collections`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`closet_item_id`) REFERENCES `closet_items`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `collection_memberships_collection_item_idx` ON `collection_memberships` (`collection_id`,`closet_item_id`);--> statement-breakpoint
CREATE INDEX `collection_memberships_item_idx` ON `collection_memberships` (`closet_item_id`);--> statement-breakpoint
CREATE TABLE `collections` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `collections_deleted_at_idx` ON `collections` (`deleted_at`);
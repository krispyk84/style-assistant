ALTER TABLE `closet_items` ADD `manual_availability_override` text;--> statement-breakpoint
ALTER TABLE `professional_care_batches` ADD `expected_return_time` text;--> statement-breakpoint
ALTER TABLE `professional_care_batches` ADD `return_confirmed` integer DEFAULT false NOT NULL;
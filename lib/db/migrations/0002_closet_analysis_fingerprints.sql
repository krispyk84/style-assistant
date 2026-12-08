ALTER TABLE `closet_analysis_snapshots` ADD `methodology_version` text DEFAULT 'deterministic-1.0.0' NOT NULL;--> statement-breakpoint
ALTER TABLE `closet_analysis_snapshots` ADD `score_fingerprint` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `closet_analysis_snapshots` ADD `interpretation_fingerprint` text;--> statement-breakpoint
ALTER TABLE `closet_analysis_snapshots` ADD `prompt_version` text;--> statement-breakpoint
ALTER TABLE `closet_analysis_snapshots` ADD `stylist_advice` text;
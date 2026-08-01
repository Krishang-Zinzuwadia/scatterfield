CREATE TABLE `account_states` (
	`owner_id` text PRIMARY KEY NOT NULL,
	`snapshot` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
DROP INDEX `uidx_file_versions_object_key`;
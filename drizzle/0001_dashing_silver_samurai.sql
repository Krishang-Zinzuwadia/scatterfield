CREATE TABLE `upload_parts` (
	`session_id` text NOT NULL,
	`part_number` integer NOT NULL,
	`etag` text NOT NULL,
	`size` integer NOT NULL,
	`uploaded_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uidx_upload_parts_session_part` ON `upload_parts` (`session_id`,`part_number`);--> statement-breakpoint
CREATE INDEX `idx_upload_parts_session` ON `upload_parts` (`session_id`);
CREATE INDEX IF NOT EXISTS `idx_file_versions_object_key` ON `file_versions` (`object_key`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_upload_sessions_owner_expiry` ON `upload_sessions` (`owner_id`,`status`,`expires_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `api_rate_limits` (
	`bucket_key` text PRIMARY KEY NOT NULL,
	`scope` text NOT NULL,
	`window_started_at` integer NOT NULL,
	`request_count` integer DEFAULT 1 NOT NULL,
	`expires_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_api_rate_limits_expires` ON `api_rate_limits` (`expires_at`);

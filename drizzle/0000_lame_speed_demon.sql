CREATE TABLE `device_file_policies` (
	`device_id` text NOT NULL,
	`file_reference_id` text NOT NULL,
	`desired_state` text NOT NULL,
	`actual_version_id` text,
	`actual_state` text DEFAULT 'cloud_only' NOT NULL,
	`bytes_downloaded` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uidx_device_file_policy` ON `device_file_policies` (`device_id`,`file_reference_id`);--> statement-breakpoint
CREATE INDEX `idx_device_file_policy_state` ON `device_file_policies` (`device_id`,`actual_state`);--> statement-breakpoint
CREATE TABLE `devices` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`platform` text NOT NULL,
	`trusted` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'offline' NOT NULL,
	`last_active_at` integer NOT NULL,
	`local_storage_limit` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_devices_owner_active` ON `devices` (`owner_id`,`last_active_at`);--> statement-breakpoint
CREATE TABLE `file_references` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`display_name` text NOT NULL,
	`current_version_id` text,
	`status` text DEFAULT 'staged' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `idx_file_references_owner_workspace` ON `file_references` (`owner_id`,`workspace_id`);--> statement-breakpoint
CREATE INDEX `idx_file_references_deleted` ON `file_references` (`owner_id`,`deleted_at`);--> statement-breakpoint
CREATE TABLE `file_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`file_reference_id` text NOT NULL,
	`content_hash` text NOT NULL,
	`object_key` text NOT NULL,
	`size` integer NOT NULL,
	`mime_type` text NOT NULL,
	`created_by_device_id` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_file_versions_reference_created` ON `file_versions` (`file_reference_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_file_versions_hash` ON `file_versions` (`content_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `uidx_file_versions_object_key` ON `file_versions` (`object_key`);--> statement-breakpoint
CREATE TABLE `sync_operations` (
	`sequence` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`operation_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`device_id` text,
	`operation_type` text NOT NULL,
	`payload` text NOT NULL,
	`schema_version` integer DEFAULT 1 NOT NULL,
	`base_version` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uidx_sync_operations_operation_id` ON `sync_operations` (`operation_id`);--> statement-breakpoint
CREATE INDEX `idx_sync_operations_workspace_sequence` ON `sync_operations` (`workspace_id`,`sequence`);--> statement-breakpoint
CREATE INDEX `idx_sync_operations_owner_sequence` ON `sync_operations` (`owner_id`,`sequence`);--> statement-breakpoint
CREATE TABLE `upload_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`file_reference_id` text NOT NULL,
	`version_id` text NOT NULL,
	`upload_id` text NOT NULL,
	`object_key` text NOT NULL,
	`display_name` text NOT NULL,
	`mime_type` text NOT NULL,
	`size` integer NOT NULL,
	`content_hash` text NOT NULL,
	`status` text DEFAULT 'initiated' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_upload_sessions_owner_status` ON `upload_sessions` (`owner_id`,`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `uidx_upload_sessions_object_key` ON `upload_sessions` (`object_key`);--> statement-breakpoint
CREATE TABLE `workspaces` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`name` text NOT NULL,
	`snapshot` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
CREATE INDEX `idx_workspaces_owner_updated` ON `workspaces` (`owner_id`,`updated_at`);--> statement-breakpoint
CREATE INDEX `idx_workspaces_owner_deleted` ON `workspaces` (`owner_id`,`deleted_at`);
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const accountStates = sqliteTable("account_states", {
  ownerId: text("owner_id").primaryKey(),
  snapshot: text("snapshot").notNull(),
  version: integer("version").notNull().default(1),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const workspaces = sqliteTable(
  "workspaces",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    name: text("name").notNull(),
    snapshot: text("snapshot").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    deletedAt: integer("deleted_at"),
  },
  (table) => [
    index("idx_workspaces_owner_updated").on(table.ownerId, table.updatedAt),
    index("idx_workspaces_owner_deleted").on(table.ownerId, table.deletedAt),
  ],
);

export const fileReferences = sqliteTable(
  "file_references",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    displayName: text("display_name").notNull(),
    currentVersionId: text("current_version_id"),
    status: text("status").notNull().default("staged"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    deletedAt: integer("deleted_at"),
  },
  (table) => [
    index("idx_file_references_owner_workspace").on(table.ownerId, table.workspaceId),
    index("idx_file_references_deleted").on(table.ownerId, table.deletedAt),
  ],
);

export const fileVersions = sqliteTable(
  "file_versions",
  {
    id: text("id").primaryKey(),
    fileReferenceId: text("file_reference_id").notNull(),
    contentHash: text("content_hash").notNull(),
    objectKey: text("object_key").notNull(),
    size: integer("size").notNull(),
    mimeType: text("mime_type").notNull(),
    createdByDeviceId: text("created_by_device_id"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("idx_file_versions_reference_created").on(table.fileReferenceId, table.createdAt),
    index("idx_file_versions_hash").on(table.contentHash),
    index("idx_file_versions_object_key").on(table.objectKey),
  ],
);

export const devices = sqliteTable(
  "devices",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    name: text("name").notNull(),
    platform: text("platform").notNull(),
    trusted: integer("trusted", { mode: "boolean" }).notNull().default(false),
    status: text("status").notNull().default("offline"),
    lastActiveAt: integer("last_active_at").notNull(),
    localStorageLimit: integer("local_storage_limit"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("idx_devices_owner_active").on(table.ownerId, table.lastActiveAt),
  ],
);

export const deviceFilePolicies = sqliteTable(
  "device_file_policies",
  {
    deviceId: text("device_id").notNull(),
    fileReferenceId: text("file_reference_id").notNull(),
    desiredState: text("desired_state").notNull(),
    actualVersionId: text("actual_version_id"),
    actualState: text("actual_state").notNull().default("cloud_only"),
    bytesDownloaded: integer("bytes_downloaded").notNull().default(0),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("uidx_device_file_policy").on(table.deviceId, table.fileReferenceId),
    index("idx_device_file_policy_state").on(table.deviceId, table.actualState),
  ],
);

export const syncOperations = sqliteTable(
  "sync_operations",
  {
    sequence: integer("sequence").primaryKey({ autoIncrement: true }),
    operationId: text("operation_id").notNull(),
    ownerId: text("owner_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    deviceId: text("device_id"),
    operationType: text("operation_type").notNull(),
    payload: text("payload").notNull(),
    schemaVersion: integer("schema_version").notNull().default(1),
    baseVersion: integer("base_version"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("uidx_sync_operations_operation_id").on(table.operationId),
    index("idx_sync_operations_workspace_sequence").on(table.workspaceId, table.sequence),
    index("idx_sync_operations_owner_sequence").on(table.ownerId, table.sequence),
  ],
);

export const uploadSessions = sqliteTable(
  "upload_sessions",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    fileReferenceId: text("file_reference_id").notNull(),
    versionId: text("version_id").notNull(),
    uploadId: text("upload_id").notNull(),
    objectKey: text("object_key").notNull(),
    displayName: text("display_name").notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size").notNull(),
    contentHash: text("content_hash").notNull(),
    status: text("status").notNull().default("initiated"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
  (table) => [
    index("idx_upload_sessions_owner_status").on(table.ownerId, table.status),
    index("idx_upload_sessions_owner_expiry").on(
      table.ownerId,
      table.status,
      table.expiresAt,
    ),
    uniqueIndex("uidx_upload_sessions_object_key").on(table.objectKey),
  ],
);

export const uploadParts = sqliteTable(
  "upload_parts",
  {
    sessionId: text("session_id").notNull(),
    partNumber: integer("part_number").notNull(),
    etag: text("etag").notNull(),
    size: integer("size").notNull(),
    uploadedAt: integer("uploaded_at").notNull(),
  },
  (table) => [
    uniqueIndex("uidx_upload_parts_session_part").on(table.sessionId, table.partNumber),
    index("idx_upload_parts_session").on(table.sessionId),
  ],
);

export const apiRateLimits = sqliteTable(
  "api_rate_limits",
  {
    bucketKey: text("bucket_key").primaryKey(),
    scope: text("scope").notNull(),
    windowStartedAt: integer("window_started_at").notNull(),
    requestCount: integer("request_count").notNull().default(1),
    expiresAt: integer("expires_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    index("idx_api_rate_limits_expires").on(table.expiresAt),
  ],
);

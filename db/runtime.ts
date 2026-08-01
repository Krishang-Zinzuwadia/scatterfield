import { env } from "cloudflare:workers";

export type CanvasBindings = {
  DB: D1Database;
  FILES: R2Bucket;
  STORAGE_QUOTA_BYTES?: string;
  UPLOAD_RATE_LIMIT_WINDOW_SECONDS?: string;
  UPLOAD_OWNER_RATE_LIMIT?: string;
  UPLOAD_IP_RATE_LIMIT?: string;
  UPLOAD_SESSION_TTL_SECONDS?: string;
  STALE_UPLOAD_CLEANUP_LIMIT?: string;
};

export function getCanvasBindings(): CanvasBindings {
  const bindings = env as unknown as Partial<CanvasBindings>;
  if (!bindings.DB) {
    throw new Error("Scatterfield database binding is unavailable.");
  }
  if (!bindings.FILES) {
    throw new Error("Scatterfield file storage binding is unavailable.");
  }
  return bindings as CanvasBindings;
}

let schemaReady: Promise<void> | null = null;

export function ensureCanvasSchema(database: D1Database): Promise<void> {
  schemaReady ??= initializeSchema(database).catch((error) => {
    schemaReady = null;
    throw error;
  });
  return schemaReady;
}

async function initializeSchema(database: D1Database): Promise<void> {
  const statements = [
    `CREATE TABLE IF NOT EXISTS account_states (
      owner_id TEXT PRIMARY KEY,
      snapshot TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      name TEXT NOT NULL,
      snapshot TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted_at INTEGER
    )`,
    `CREATE INDEX IF NOT EXISTS idx_workspaces_owner_updated
      ON workspaces(owner_id, updated_at)`,
    `CREATE INDEX IF NOT EXISTS idx_workspaces_owner_deleted
      ON workspaces(owner_id, deleted_at)`,
    `CREATE TABLE IF NOT EXISTS file_references (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      workspace_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      current_version_id TEXT,
      status TEXT NOT NULL DEFAULT 'staged',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted_at INTEGER
    )`,
    `CREATE INDEX IF NOT EXISTS idx_file_references_owner_workspace
      ON file_references(owner_id, workspace_id)`,
    `CREATE INDEX IF NOT EXISTS idx_file_references_deleted
      ON file_references(owner_id, deleted_at)`,
    `CREATE TABLE IF NOT EXISTS file_versions (
      id TEXT PRIMARY KEY,
      file_reference_id TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      object_key TEXT NOT NULL,
      size INTEGER NOT NULL,
      mime_type TEXT NOT NULL,
      created_by_device_id TEXT,
      created_at INTEGER NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_file_versions_reference_created
      ON file_versions(file_reference_id, created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_file_versions_hash
      ON file_versions(content_hash)`,
    `CREATE INDEX IF NOT EXISTS idx_file_versions_object_key
      ON file_versions(object_key)`,
    `CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      name TEXT NOT NULL,
      platform TEXT NOT NULL,
      trusted INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'offline',
      last_active_at INTEGER NOT NULL,
      local_storage_limit INTEGER,
      created_at INTEGER NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_devices_owner_active
      ON devices(owner_id, last_active_at)`,
    `CREATE TABLE IF NOT EXISTS device_file_policies (
      device_id TEXT NOT NULL,
      file_reference_id TEXT NOT NULL,
      desired_state TEXT NOT NULL,
      actual_version_id TEXT,
      actual_state TEXT NOT NULL DEFAULT 'cloud_only',
      bytes_downloaded INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      UNIQUE(device_id, file_reference_id)
    )`,
    `CREATE INDEX IF NOT EXISTS idx_device_file_policy_state
      ON device_file_policies(device_id, actual_state)`,
    `CREATE TABLE IF NOT EXISTS sync_operations (
      sequence INTEGER PRIMARY KEY AUTOINCREMENT,
      operation_id TEXT NOT NULL UNIQUE,
      owner_id TEXT NOT NULL,
      workspace_id TEXT NOT NULL,
      device_id TEXT,
      operation_type TEXT NOT NULL,
      payload TEXT NOT NULL,
      schema_version INTEGER NOT NULL DEFAULT 1,
      base_version INTEGER,
      created_at INTEGER NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_sync_operations_workspace_sequence
      ON sync_operations(workspace_id, sequence)`,
    `CREATE INDEX IF NOT EXISTS idx_sync_operations_owner_sequence
      ON sync_operations(owner_id, sequence)`,
    `CREATE TABLE IF NOT EXISTS upload_sessions (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      workspace_id TEXT NOT NULL,
      file_reference_id TEXT NOT NULL,
      version_id TEXT NOT NULL,
      upload_id TEXT NOT NULL,
      object_key TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size INTEGER NOT NULL,
      content_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'initiated',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_upload_sessions_owner_status
      ON upload_sessions(owner_id, status)`,
    `CREATE INDEX IF NOT EXISTS idx_upload_sessions_owner_expiry
      ON upload_sessions(owner_id, status, expires_at)`,
    `CREATE TABLE IF NOT EXISTS upload_parts (
      session_id TEXT NOT NULL,
      part_number INTEGER NOT NULL,
      etag TEXT NOT NULL,
      size INTEGER NOT NULL,
      uploaded_at INTEGER NOT NULL,
      UNIQUE(session_id, part_number)
    )`,
    `CREATE INDEX IF NOT EXISTS idx_upload_parts_session
      ON upload_parts(session_id)`,
    `CREATE TABLE IF NOT EXISTS api_rate_limits (
      bucket_key TEXT PRIMARY KEY,
      scope TEXT NOT NULL,
      window_started_at INTEGER NOT NULL,
      request_count INTEGER NOT NULL DEFAULT 1,
      expires_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_api_rate_limits_expires
      ON api_rate_limits(expires_at)`,
  ];

  await database.batch(statements.map((statement) => database.prepare(statement)));
  await allowSharedDeduplicatedBlobs(database);
  await database.prepare("PRAGMA optimize").run();
}

async function allowSharedDeduplicatedBlobs(database: D1Database): Promise<void> {
  const definition = await database
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'file_versions'")
    .first<{ sql: string }>();
  if (/object_key\s+TEXT\s+NOT\s+NULL\s+UNIQUE/i.test(definition?.sql ?? "")) {
    await database.batch([
      database.prepare(
        `CREATE TABLE file_versions_without_unique_key (
          id TEXT PRIMARY KEY,
          file_reference_id TEXT NOT NULL,
          content_hash TEXT NOT NULL,
          object_key TEXT NOT NULL,
          size INTEGER NOT NULL,
          mime_type TEXT NOT NULL,
          created_by_device_id TEXT,
          created_at INTEGER NOT NULL
        )`,
      ),
      database.prepare(
        `INSERT INTO file_versions_without_unique_key
         SELECT id, file_reference_id, content_hash, object_key, size, mime_type,
                created_by_device_id, created_at
         FROM file_versions`,
      ),
      database.prepare("DROP TABLE file_versions"),
      database.prepare(
        "ALTER TABLE file_versions_without_unique_key RENAME TO file_versions",
      ),
      database.prepare(
        `CREATE INDEX idx_file_versions_reference_created
         ON file_versions(file_reference_id, created_at)`,
      ),
      database.prepare(
        "CREATE INDEX idx_file_versions_hash ON file_versions(content_hash)",
      ),
      database.prepare(
        "CREATE INDEX idx_file_versions_object_key ON file_versions(object_key)",
      ),
    ]);
  } else {
    await database.prepare("DROP INDEX IF EXISTS uidx_file_versions_object_key").run();
  }
}

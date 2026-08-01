import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import {
  cleanupStaleMultipartUploads,
  DEFAULT_STORAGE_QUOTA_BYTES,
  enforceUploadMutationRateLimit,
  getOwnerStorageUsage,
  getUploadPolicy,
  isMissingMultipartUploadError,
  payloadTooLarge,
  readJsonWithLimit,
  reserveUploadBytes,
  storageQuotaExceeded,
  type MultipartCleanupBucket,
} from "../app/api/_lib/guardrails";

class SqliteD1Statement {
  constructor(
    private readonly database: DatabaseSync,
    private readonly sql: string,
    private readonly values: SQLInputValue[] = [],
  ) {}

  bind(...values: unknown[]): D1PreparedStatement {
    return new SqliteD1Statement(
      this.database,
      this.sql,
      values as SQLInputValue[],
    ) as D1PreparedStatement;
  }

  async first<T = Record<string, unknown>>(columnName?: string): Promise<T | null> {
    const row = this.database.prepare(this.sql).get(...this.values);
    if (!row) return null;
    return (columnName ? row[columnName] : row) as T;
  }

  async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const result = this.database.prepare(this.sql).run(...this.values);
    return d1Result<T>([], Number(result.changes));
  }

  async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const rows = this.database.prepare(this.sql).all(...this.values) as T[];
    return d1Result(rows, 0);
  }

  raw<T = unknown[]>(options: { columnNames: true }): Promise<[string[], ...T[]]>;
  raw<T = unknown[]>(options?: { columnNames?: false }): Promise<T[]>;
  async raw<T = unknown[]>(
    options?: { columnNames?: boolean },
  ): Promise<T[] | [string[], ...T[]]> {
    const statement = this.database.prepare(this.sql);
    const rows = statement.all(...this.values);
    const columnNames = statement.columns().map((column) => column.name);
    const values = rows.map((row) => columnNames.map((name) => row[name]) as T);
    return options?.columnNames ? [columnNames, ...values] : values;
  }
}

class SqliteD1Database implements Pick<D1Database, "prepare" | "batch"> {
  readonly sqlite = new DatabaseSync(":memory:");

  prepare(query: string): D1PreparedStatement {
    return new SqliteD1Statement(this.sqlite, query) as D1PreparedStatement;
  }

  async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
    this.sqlite.exec("BEGIN IMMEDIATE");
    try {
      const results: D1Result<T>[] = [];
      for (const statement of statements) {
        if (!(statement instanceof SqliteD1Statement)) {
          throw new Error("Unexpected test statement implementation.");
        }
        results.push(await statement.run<T>());
      }
      this.sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      this.sqlite.exec("ROLLBACK");
      throw error;
    }
  }

  close(): void {
    this.sqlite.close();
  }
}

function d1Result<T>(results: T[], changes: number): D1Result<T> {
  return {
    success: true,
    results,
    meta: {
      duration: 0,
      size_after: 0,
      rows_read: 0,
      rows_written: changes,
      last_row_id: 0,
      changed_db: changes > 0,
      changes,
    },
  };
}

const databases: SqliteD1Database[] = [];

function createDatabase(): SqliteD1Database {
  const database = new SqliteD1Database();
  databases.push(database);
  database.sqlite.exec(`
    CREATE TABLE file_references (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      workspace_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      current_version_id TEXT,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted_at INTEGER
    );
    CREATE TABLE file_versions (
      id TEXT PRIMARY KEY,
      file_reference_id TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      object_key TEXT NOT NULL,
      size INTEGER NOT NULL,
      mime_type TEXT NOT NULL,
      created_by_device_id TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE upload_sessions (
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
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE upload_parts (
      session_id TEXT NOT NULL,
      part_number INTEGER NOT NULL,
      etag TEXT NOT NULL,
      size INTEGER NOT NULL,
      uploaded_at INTEGER NOT NULL,
      UNIQUE(session_id, part_number)
    );
    CREATE TABLE api_rate_limits (
      bucket_key TEXT PRIMARY KEY,
      scope TEXT NOT NULL,
      window_started_at INTEGER NOT NULL,
      request_count INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
  return database;
}

afterEach(() => {
  while (databases.length) databases.pop()?.close();
});

describe("upload API guardrails", () => {
  it("uses safe defaults and ignores malformed runtime overrides", () => {
    expect(getUploadPolicy({}).storageQuotaBytes).toBe(DEFAULT_STORAGE_QUOTA_BYTES);
    expect(
      getUploadPolicy({
        STORAGE_QUOTA_BYTES: "10485760",
        UPLOAD_OWNER_RATE_LIMIT: "9",
        UPLOAD_RATE_LIMIT_WINDOW_SECONDS: "30",
      }),
    ).toMatchObject({
      storageQuotaBytes: 10 * 1024 * 1024,
      ownerRateLimit: 9,
      rateLimitWindowSeconds: 30,
    });
    expect(getUploadPolicy({ STORAGE_QUOTA_BYTES: "not-a-number" }).storageQuotaBytes)
      .toBe(DEFAULT_STORAGE_QUOTA_BYTES);
  });

  it("bounds JSON bodies and returns an explicit 413 response", async () => {
    const body = await readJsonWithLimit(
      new Request("https://canvas.example/api/uploads/initiate", {
        method: "POST",
        body: JSON.stringify({ value: "too large" }),
      }),
      4,
    );
    expect(body).toEqual({ ok: false, reason: "too_large" });

    const response = payloadTooLarge("Too large.", 4);
    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toMatchObject({
      error: "payload_too_large",
      maximumBytes: 4,
    });
  });

  it("counts each physical object key once while retaining active reservations", async () => {
    const database = createDatabase();
    database.sqlite.exec(`
      INSERT INTO file_references VALUES
        ('ref-a', 'owner-a', 'workspace', 'A', NULL, 'available', 1, 1, NULL),
        ('ref-b', 'owner-a', 'workspace', 'B', NULL, 'available', 1, 1, NULL),
        ('ref-c', 'owner-b', 'workspace', 'C', NULL, 'available', 1, 1, NULL);
      INSERT INTO file_versions VALUES
        ('version-a', 'ref-a', 'hash-a', 'blobs/shared', 100, 'text/plain', NULL, 1),
        ('version-b', 'ref-b', 'hash-a', 'blobs/shared', 100, 'text/plain', NULL, 2),
        ('version-c', 'ref-a', 'hash-c', 'blobs/unique', 75, 'text/plain', NULL, 3),
        ('version-other', 'ref-c', 'hash-d', 'blobs/other-owner', 999, 'text/plain', NULL, 4);
      INSERT INTO upload_sessions VALUES
        ('active-a', 'owner-a', 'workspace', 'pending-a', 'next-a', 'upload-a', 'blobs/pending-a', 'A', 'text/plain', 25, 'hash-e', 'uploading', 1, 1, 5000),
        ('expired-but-unconfirmed', 'owner-a', 'workspace', 'pending-b', 'next-b', 'upload-b', 'blobs/pending-b', 'B', 'text/plain', 30, 'hash-f', 'initiated', 1, 1, 5),
        ('cancelled', 'owner-a', 'workspace', 'pending-c', 'next-c', 'upload-c', 'blobs/pending-c', 'C', 'text/plain', 40, 'hash-g', 'cancelled', 1, 1, 5);
    `);

    await expect(getOwnerStorageUsage(database, "owner-a")).resolves.toEqual({
      committedBytes: 175,
      reservedBytes: 55,
      totalBytes: 230,
      nextReservationExpiresAt: 5,
    });
  });

  it("atomically refuses a reservation that would exceed physical quota", async () => {
    const database = createDatabase();
    database.sqlite.exec(`
      INSERT INTO file_references VALUES
        ('ref-a', 'owner-a', 'workspace', 'A', NULL, 'available', 1, 1, NULL),
        ('ref-b', 'owner-a', 'workspace', 'B', NULL, 'available', 1, 1, NULL);
      INSERT INTO file_versions VALUES
        ('version-a', 'ref-a', 'hash-a', 'blobs/shared', 100, 'text/plain', NULL, 1),
        ('version-b', 'ref-b', 'hash-a', 'blobs/shared', 100, 'text/plain', NULL, 2);
    `);

    const base = {
      ownerId: "owner-a",
      workspaceId: "workspace",
      fileReferenceId: "next-ref",
      versionId: "next-version",
      uploadId: "next-upload",
      objectKey: "blobs/next",
      displayName: "next.bin",
      mimeType: "application/octet-stream",
      size: 50,
      contentHash: "a".repeat(64),
      createdAt: 100,
      expiresAt: 1_000,
    };
    await expect(
      reserveUploadBytes(database, { ...base, id: "allowed" }, 150),
    ).resolves.toBe(true);
    await expect(
      reserveUploadBytes(
        database,
        {
          ...base,
          id: "denied",
          objectKey: "blobs/denied",
          uploadId: "denied-upload",
        },
        150,
      ),
    ).resolves.toBe(false);

    expect(
      database.sqlite.prepare("SELECT COUNT(*) AS count FROM upload_sessions").get(),
    ).toEqual({ count: 1 });
  });

  it("limits both the authenticated owner and Cloudflare client IP", async () => {
    const database = createDatabase();
    const policy = {
      ...getUploadPolicy({}),
      ownerRateLimit: 2,
      ipRateLimit: 10,
      rateLimitWindowSeconds: 60,
    };
    const request = new Request("https://canvas.example/api/uploads/initiate", {
      method: "POST",
      headers: { "cf-connecting-ip": "203.0.113.9" },
    });
    const now = 120_000;

    await expect(
      enforceUploadMutationRateLimit(database, request, "owner-secret", policy, now),
    ).resolves.toBeNull();
    await expect(
      enforceUploadMutationRateLimit(database, request, "owner-secret", policy, now),
    ).resolves.toBeNull();
    const blocked = await enforceUploadMutationRateLimit(
      database,
      request,
      "owner-secret",
      policy,
      now,
    );
    expect(blocked?.status).toBe(429);
    expect(blocked?.headers.get("retry-after")).toBe("60");
    await expect(blocked?.json()).resolves.toMatchObject({
      error: "rate_limit_exceeded",
      scope: "account",
    });

    const persistedKeys = database.sqlite
      .prepare("SELECT bucket_key FROM api_rate_limits")
      .all()
      .map((row) => String(row.bucket_key));
    expect(persistedKeys).toHaveLength(2);
    expect(persistedKeys.join(" ")).not.toContain("owner-secret");
    expect(persistedKeys.join(" ")).not.toContain("203.0.113.9");
  });

  it("only releases stale reservations after R2 confirms cleanup", async () => {
    const database = createDatabase();
    database.sqlite.exec(`
      INSERT INTO file_references VALUES
        ('ref-ok', 'owner-a', 'workspace', 'OK', NULL, 'uploading', 1, 1, NULL),
        ('ref-fail', 'owner-a', 'workspace', 'Fail', NULL, 'uploading', 1, 1, NULL);
      INSERT INTO upload_sessions VALUES
        ('session-ok', 'owner-a', 'workspace', 'ref-ok', 'version-ok', 'upload-ok', 'blobs/ok', 'OK', 'text/plain', 20, 'hash-ok', 'uploading', 1, 1, 50),
        ('session-fail', 'owner-a', 'workspace', 'ref-fail', 'version-fail', 'upload-fail', 'blobs/fail', 'Fail', 'text/plain', 30, 'hash-fail', 'uploading', 1, 1, 50);
      INSERT INTO upload_parts VALUES
        ('session-ok', 1, 'etag-ok', 20, 1),
        ('session-fail', 1, 'etag-fail', 30, 1);
    `);
    const bucket: MultipartCleanupBucket = {
      resumeMultipartUpload(_key, uploadId) {
        return {
          async abort() {
            if (uploadId === "upload-fail") throw new Error("temporary R2 outage");
          },
        };
      },
      async head() {
        return null;
      },
    };

    await expect(
      cleanupStaleMultipartUploads(database, bucket, "owner-a", 100, 10),
    ).resolves.toEqual({ cleaned: 1, failed: 1 });
    expect(
      database.sqlite
        .prepare("SELECT status FROM upload_sessions WHERE id = 'session-ok'")
        .get(),
    ).toEqual({ status: "expired" });
    expect(
      database.sqlite
        .prepare("SELECT status FROM upload_sessions WHERE id = 'session-fail'")
        .get(),
    ).toEqual({ status: "uploading" });
    expect(
      database.sqlite.prepare("SELECT COUNT(*) AS count FROM upload_parts").get(),
    ).toEqual({ count: 1 });
    await expect(getOwnerStorageUsage(database, "owner-a")).resolves.toMatchObject({
      reservedBytes: 30,
    });
  });

  it("emits 507 quota details and Retry-After only for expiring reservations", async () => {
    const response = storageQuotaExceeded(
      {
        committedBytes: 40,
        reservedBytes: 50,
        totalBytes: 90,
        nextReservationExpiresAt: 15_000,
      },
      20,
      100,
      10_000,
    );
    expect(response.status).toBe(507);
    expect(response.headers.get("retry-after")).toBe("5");
    await expect(response.json()).resolves.toMatchObject({
      error: "storage_quota_exceeded",
      usedBytes: 90,
      requestedBytes: 20,
    });

    expect(isMissingMultipartUploadError({ code: "NoSuchUpload" })).toBe(true);
    expect(isMissingMultipartUploadError(new Error("temporary R2 outage"))).toBe(false);
  });
});

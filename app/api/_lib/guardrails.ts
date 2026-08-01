import { json } from "./responses";

export const MAX_UPLOAD_FILE_BYTES = 512 * 1024 * 1024;
export const UPLOAD_CHUNK_SIZE_BYTES = 8 * 1024 * 1024;
export const MAX_UPLOAD_DESCRIPTOR_BYTES = 32 * 1024;
export const MAX_UPLOAD_COMPLETION_BYTES = 2 * 1024 * 1024;
export const DEFAULT_STORAGE_QUOTA_BYTES = 5 * 1024 * 1024 * 1024;

const DEFAULT_RATE_LIMIT_WINDOW_SECONDS = 60;
const DEFAULT_OWNER_RATE_LIMIT = 240;
const DEFAULT_IP_RATE_LIMIT = 360;
const DEFAULT_UPLOAD_SESSION_TTL_SECONDS = 24 * 60 * 60;
const DEFAULT_STALE_UPLOAD_CLEANUP_LIMIT = 4;
const ACTIVE_UPLOAD_STATUSES = "'reserving', 'initiated', 'uploading'";

export type UploadRuntimeConfig = {
  STORAGE_QUOTA_BYTES?: unknown;
  UPLOAD_RATE_LIMIT_WINDOW_SECONDS?: unknown;
  UPLOAD_OWNER_RATE_LIMIT?: unknown;
  UPLOAD_IP_RATE_LIMIT?: unknown;
  UPLOAD_SESSION_TTL_SECONDS?: unknown;
  STALE_UPLOAD_CLEANUP_LIMIT?: unknown;
};

export type GuardrailDatabase = Pick<D1Database, "prepare" | "batch">;

export type MultipartCleanupBucket = {
  resumeMultipartUpload(
    key: string,
    uploadId: string,
  ): { abort(): Promise<void> };
  head(key: string): Promise<unknown | null>;
};

export type UploadPolicy = {
  storageQuotaBytes: number;
  rateLimitWindowSeconds: number;
  ownerRateLimit: number;
  ipRateLimit: number;
  uploadSessionTtlSeconds: number;
  staleUploadCleanupLimit: number;
};

export type LimitedJsonResult =
  | { ok: true; value: unknown }
  | { ok: false; reason: "invalid" | "too_large" };

export type OwnerStorageUsage = {
  committedBytes: number;
  reservedBytes: number;
  totalBytes: number;
  nextReservationExpiresAt: number | null;
};

export type UploadReservation = {
  id: string;
  ownerId: string;
  workspaceId: string;
  fileReferenceId: string;
  versionId: string;
  uploadId: string;
  objectKey: string;
  displayName: string;
  mimeType: string;
  size: number;
  contentHash: string;
  createdAt: number;
  expiresAt: number;
};

type StaleUploadRow = {
  id: string;
  upload_id: string;
  object_key: string;
  file_reference_id: string;
};

type StorageUsageRow = {
  committed_bytes: number | null;
  reserved_bytes: number | null;
  next_reservation_expiry: number | null;
};

export function getUploadPolicy(config: UploadRuntimeConfig): UploadPolicy {
  return {
    storageQuotaBytes: integerSetting(
      config.STORAGE_QUOTA_BYTES,
      DEFAULT_STORAGE_QUOTA_BYTES,
      1024 * 1024,
      Number.MAX_SAFE_INTEGER,
    ),
    rateLimitWindowSeconds: integerSetting(
      config.UPLOAD_RATE_LIMIT_WINDOW_SECONDS,
      DEFAULT_RATE_LIMIT_WINDOW_SECONDS,
      10,
      60 * 60,
    ),
    ownerRateLimit: integerSetting(
      config.UPLOAD_OWNER_RATE_LIMIT,
      DEFAULT_OWNER_RATE_LIMIT,
      1,
      10_000,
    ),
    ipRateLimit: integerSetting(
      config.UPLOAD_IP_RATE_LIMIT,
      DEFAULT_IP_RATE_LIMIT,
      1,
      20_000,
    ),
    uploadSessionTtlSeconds: integerSetting(
      config.UPLOAD_SESSION_TTL_SECONDS,
      DEFAULT_UPLOAD_SESSION_TTL_SECONDS,
      15 * 60,
      7 * 24 * 60 * 60,
    ),
    staleUploadCleanupLimit: integerSetting(
      config.STALE_UPLOAD_CLEANUP_LIMIT,
      DEFAULT_STALE_UPLOAD_CLEANUP_LIMIT,
      1,
      50,
    ),
  };
}

function integerSetting(
  value: unknown,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  if (typeof value !== "string" && typeof value !== "number") return fallback;
  const parsed = typeof value === "number" ? value : Number(value.trim());
  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum
    ? parsed
    : fallback;
}

/** Reads a JSON body without ever buffering more than the supplied byte limit. */
export async function readJsonWithLimit(
  request: Request,
  maximumBytes: number,
): Promise<LimitedJsonResult> {
  const rawLength = request.headers.get("content-length");
  if (rawLength !== null) {
    const contentLength = Number(rawLength);
    if (!Number.isSafeInteger(contentLength) || contentLength < 0) {
      return { ok: false, reason: "invalid" };
    }
    if (contentLength > maximumBytes) return { ok: false, reason: "too_large" };
  }

  if (!request.body) return { ok: false, reason: "invalid" };
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytesRead = 0;
  let text = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytesRead += value.byteLength;
      if (bytesRead > maximumBytes) {
        await reader.cancel("request body exceeds limit").catch(() => undefined);
        return { ok: false, reason: "too_large" };
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, reason: "invalid" };
  } finally {
    reader.releaseLock();
  }
}

export function payloadTooLarge(
  message: string,
  maximumBytes: number,
): Response {
  return json(
    {
      error: "payload_too_large",
      message,
      maximumBytes,
    },
    { status: 413 },
  );
}

export function storageMutationRateLimited(retryAfterSeconds = 1): Response {
  const retryAfter = Math.max(1, Math.ceil(retryAfterSeconds));
  return json(
    {
      error: "storage_rate_limited",
      message: "Cloud storage is busy for this file. Retry the same operation shortly.",
      retryAfterSeconds: retryAfter,
    },
    {
      status: 429,
      headers: { "retry-after": String(retryAfter) },
    },
  );
}

export async function enforceUploadMutationRateLimit(
  database: GuardrailDatabase,
  request: Request,
  ownerId: string,
  policy: UploadPolicy,
  now = Date.now(),
): Promise<Response | null> {
  const windowMilliseconds = policy.rateLimitWindowSeconds * 1000;
  const windowStartedAt = Math.floor(now / windowMilliseconds) * windowMilliseconds;
  const expiresAt = windowStartedAt + windowMilliseconds * 2;
  const ownerKey = await rateLimitBucketKey("owner", ownerId, windowStartedAt);
  const clientIp = cloudflareClientIp(request);
  const statements = [
    rateLimitStatement(
      database,
      ownerKey,
      "owner",
      windowStartedAt,
      expiresAt,
      now,
      policy.ownerRateLimit,
    ),
  ];

  if (clientIp) {
    statements.push(
      rateLimitStatement(
        database,
        await rateLimitBucketKey("ip", clientIp, windowStartedAt),
        "ip",
        windowStartedAt,
        expiresAt,
        now,
        policy.ipRateLimit,
      ),
    );
  }
  statements.push(
    database
      .prepare(
        `DELETE FROM api_rate_limits
         WHERE bucket_key IN (
           SELECT bucket_key FROM api_rate_limits
           WHERE expires_at <= ? ORDER BY expires_at LIMIT 100
         )`,
      )
      .bind(now),
  );

  const results = await database.batch(statements);
  const ownerAllowed = results[0]?.meta.changes === 1;
  const ipAllowed = clientIp ? results[1]?.meta.changes === 1 : true;
  if (ownerAllowed && ipAllowed) return null;

  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((windowStartedAt + windowMilliseconds - now) / 1000),
  );
  const scope = !ownerAllowed ? "account" : "network";
  const limit = !ownerAllowed ? policy.ownerRateLimit : policy.ipRateLimit;
  const headers = new Headers({
    "retry-after": String(retryAfterSeconds),
    "x-ratelimit-limit": String(limit),
    "x-ratelimit-remaining": "0",
    "x-ratelimit-reset": String(
      Math.ceil((windowStartedAt + windowMilliseconds) / 1000),
    ),
  });
  return json(
    {
      error: "rate_limit_exceeded",
      message: "Too many upload changes. Wait briefly, then retry.",
      scope,
      retryAfterSeconds,
    },
    { status: 429, headers },
  );
}

function rateLimitStatement(
  database: GuardrailDatabase,
  bucketKey: string,
  scope: "owner" | "ip",
  windowStartedAt: number,
  expiresAt: number,
  now: number,
  maximumRequests: number,
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT INTO api_rate_limits
       (bucket_key, scope, window_started_at, request_count, expires_at, updated_at)
       VALUES (?, ?, ?, 1, ?, ?)
       ON CONFLICT(bucket_key) DO UPDATE SET
         request_count = api_rate_limits.request_count + 1,
         updated_at = excluded.updated_at,
         expires_at = excluded.expires_at
       WHERE api_rate_limits.request_count < ?`,
    )
    .bind(
      bucketKey,
      scope,
      windowStartedAt,
      expiresAt,
      now,
      maximumRequests,
    );
}

async function rateLimitBucketKey(
  scope: "owner" | "ip",
  value: string,
  windowStartedAt: number,
): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${scope}:${value}`),
  );
  const hash = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return `${scope}:${windowStartedAt}:${hash}`;
}

/** CF-Connecting-IP is set and normalized by Cloudflare at the production edge. */
export function cloudflareClientIp(request: Request): string | null {
  const value = request.headers.get("cf-connecting-ip")?.trim();
  if (!value || value.length > 64 || /[\u0000\r\n]/.test(value)) return null;
  return value;
}

export const OWNER_STORAGE_USAGE_SQL = `WITH owned_blob_sizes AS (
  SELECT fv.object_key, MAX(fv.size) AS blob_size
  FROM file_versions fv
  JOIN file_references fr ON fr.id = fv.file_reference_id
  WHERE fr.owner_id = ?
  GROUP BY fv.object_key
), reserved_blob_sizes AS (
  SELECT us.object_key, MAX(us.size) AS blob_size, MIN(us.expires_at) AS expires_at
  FROM upload_sessions us
  WHERE us.owner_id = ?
    AND us.status IN (${ACTIVE_UPLOAD_STATUSES})
    AND NOT EXISTS (
      SELECT 1 FROM file_versions existing WHERE existing.object_key = us.object_key
    )
  GROUP BY us.object_key
)
SELECT
  COALESCE((SELECT SUM(blob_size) FROM owned_blob_sizes), 0) AS committed_bytes,
  COALESCE((SELECT SUM(blob_size) FROM reserved_blob_sizes), 0) AS reserved_bytes,
  (SELECT MIN(expires_at) FROM reserved_blob_sizes) AS next_reservation_expiry`;

export async function getOwnerStorageUsage(
  database: GuardrailDatabase,
  ownerId: string,
): Promise<OwnerStorageUsage> {
  const row = await database
    .prepare(OWNER_STORAGE_USAGE_SQL)
    .bind(ownerId, ownerId)
    .first<StorageUsageRow>();
  const committedBytes = safeDatabaseBytes(row?.committed_bytes);
  const reservedBytes = safeDatabaseBytes(row?.reserved_bytes);
  return {
    committedBytes,
    reservedBytes,
    totalBytes: committedBytes + reservedBytes,
    nextReservationExpiresAt:
      typeof row?.next_reservation_expiry === "number"
        ? row.next_reservation_expiry
        : null,
  };
}

function safeDatabaseBytes(value: number | null | undefined): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : 0;
}

export const RESERVE_UPLOAD_SQL = `WITH owned_blob_sizes AS (
  SELECT fv.object_key, MAX(fv.size) AS blob_size
  FROM file_versions fv
  JOIN file_references fr ON fr.id = fv.file_reference_id
  WHERE fr.owner_id = ?
  GROUP BY fv.object_key
), reserved_blob_sizes AS (
  SELECT us.object_key, MAX(us.size) AS blob_size
  FROM upload_sessions us
  WHERE us.owner_id = ?
    AND us.status IN (${ACTIVE_UPLOAD_STATUSES})
    AND NOT EXISTS (
      SELECT 1 FROM file_versions existing WHERE existing.object_key = us.object_key
    )
  GROUP BY us.object_key
)
INSERT INTO upload_sessions
  (id, owner_id, workspace_id, file_reference_id, version_id, upload_id, object_key,
   display_name, mime_type, size, content_hash, status, created_at, updated_at, expires_at)
SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'initiated', ?, ?, ?
WHERE
  COALESCE((SELECT SUM(blob_size) FROM owned_blob_sizes), 0) +
  COALESCE((SELECT SUM(blob_size) FROM reserved_blob_sizes), 0) + ? <= ?`;

/**
 * Reserves physical bytes with one write statement. D1 serializes writes, so
 * concurrent initiations cannot both succeed from the same pre-reservation sum.
 */
export async function reserveUploadBytes(
  database: GuardrailDatabase,
  reservation: UploadReservation,
  storageQuotaBytes: number,
): Promise<boolean> {
  const result = await database
    .prepare(RESERVE_UPLOAD_SQL)
    .bind(
      reservation.ownerId,
      reservation.ownerId,
      reservation.id,
      reservation.ownerId,
      reservation.workspaceId,
      reservation.fileReferenceId,
      reservation.versionId,
      reservation.uploadId,
      reservation.objectKey,
      reservation.displayName,
      reservation.mimeType,
      reservation.size,
      reservation.contentHash,
      reservation.createdAt,
      reservation.createdAt,
      reservation.expiresAt,
      reservation.size,
      storageQuotaBytes,
    )
    .run();
  return result.meta.changes === 1;
}

export function storageQuotaExceeded(
  usage: OwnerStorageUsage,
  requestedBytes: number,
  quotaBytes: number,
  now = Date.now(),
): Response {
  const retryAfterSeconds = storageRetryAfterSeconds(
    usage,
    requestedBytes,
    quotaBytes,
    now,
  );
  const headers = new Headers({
    "x-canvas-storage-quota": String(quotaBytes),
    "x-canvas-storage-used": String(usage.totalBytes),
  });
  if (retryAfterSeconds !== null) {
    headers.set("retry-after", String(retryAfterSeconds));
  }
  return json(
    {
      error: "storage_quota_exceeded",
      message:
        "This upload would exceed your cloud storage limit. Remove files or cancel unfinished uploads, then retry.",
      quotaBytes,
      usedBytes: usage.totalBytes,
      committedBytes: usage.committedBytes,
      reservedBytes: usage.reservedBytes,
      requestedBytes,
      retryAfterSeconds,
    },
    { status: 507, headers },
  );
}

export function storageRetryAfterSeconds(
  usage: OwnerStorageUsage,
  requestedBytes: number,
  quotaBytes: number,
  now: number,
): number | null {
  if (
    usage.committedBytes + requestedBytes > quotaBytes ||
    usage.reservedBytes <= 0 ||
    usage.nextReservationExpiresAt === null ||
    usage.nextReservationExpiresAt <= now
  ) {
    return null;
  }
  return Math.max(1, Math.ceil((usage.nextReservationExpiresAt - now) / 1000));
}

export async function cleanupStaleMultipartUploads(
  database: GuardrailDatabase,
  bucket: MultipartCleanupBucket,
  ownerId: string,
  now: number,
  limit: number,
): Promise<{ cleaned: number; failed: number }> {
  const stale = await database
    .prepare(
      `SELECT id, upload_id, object_key, file_reference_id
       FROM upload_sessions
       WHERE owner_id = ?
         AND status IN (${ACTIVE_UPLOAD_STATUSES})
         AND expires_at <= ?
       ORDER BY expires_at
       LIMIT ?`,
    )
    .bind(ownerId, now, limit)
    .all<StaleUploadRow>();

  let cleaned = 0;
  let failed = 0;
  for (const session of stale.results ?? []) {
    let confirmedAbsent = false;
    try {
      if (!session.upload_id) throw new Error("Missing multipart upload identifier.");
      await bucket
        .resumeMultipartUpload(session.object_key, session.upload_id)
        .abort();
      confirmedAbsent = true;
    } catch (error) {
      if (isMissingMultipartUploadError(error)) {
        try {
          confirmedAbsent = (await bucket.head(session.object_key)) === null;
        } catch {
          confirmedAbsent = false;
        }
      }
    }

    if (!confirmedAbsent) {
      failed += 1;
      continue;
    }

    const results = await database.batch([
      database
        .prepare(
          `UPDATE upload_sessions
           SET status = 'expired', updated_at = ?
           WHERE id = ? AND owner_id = ?
             AND status IN (${ACTIVE_UPLOAD_STATUSES}) AND expires_at <= ?`,
        )
        .bind(now, session.id, ownerId, now),
      database
        .prepare(
          `DELETE FROM upload_parts
           WHERE session_id = ? AND EXISTS (
             SELECT 1 FROM upload_sessions
             WHERE id = ? AND owner_id = ? AND status = 'expired'
           )`,
        )
        .bind(session.id, session.id, ownerId),
      database
        .prepare(
          `UPDATE file_references SET status = 'failed', updated_at = ?
           WHERE id = ? AND owner_id = ? AND current_version_id IS NULL
             AND EXISTS (
               SELECT 1 FROM upload_sessions
               WHERE id = ? AND owner_id = ? AND status = 'expired'
             )`,
        )
        .bind(now, session.file_reference_id, ownerId, session.id, ownerId),
    ]);
    if (results[0]?.meta.changes === 1) cleaned += 1;
  }
  return { cleaned, failed };
}

/** Only a positive R2 NoSuchUpload signal is safe to treat as already cleaned. */
export function isMissingMultipartUploadError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as {
    code?: unknown;
    name?: unknown;
    message?: unknown;
  };
  const value = [candidate.code, candidate.name, candidate.message]
    .filter((part): part is string | number =>
      typeof part === "string" || typeof part === "number",
    )
    .join(" ");
  return /NoSuchUpload|\b10024\b|multipart upload (?:does not exist|not found)/i.test(
    value,
  );
}

export function isStorageRateLimitError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as {
    code?: unknown;
    name?: unknown;
    message?: unknown;
    status?: unknown;
    statusCode?: unknown;
  };
  if (candidate.status === 429 || candidate.statusCode === 429) return true;
  const value = [candidate.code, candidate.name, candidate.message]
    .filter((part): part is string | number =>
      typeof part === "string" || typeof part === "number",
    )
    .join(" ");
  return /TooManyRequests|\b10058\b|rate limit/i.test(value);
}

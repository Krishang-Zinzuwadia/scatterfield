import { ensureCanvasSchema, getCanvasBindings } from "../../../../db/runtime";
import {
  cleanupStaleMultipartUploads,
  enforceUploadMutationRateLimit,
  getOwnerStorageUsage,
  getUploadPolicy,
  MAX_UPLOAD_DESCRIPTOR_BYTES,
  MAX_UPLOAD_FILE_BYTES,
  payloadTooLarge,
  readJsonWithLimit,
  reserveUploadBytes,
  storageQuotaExceeded,
  UPLOAD_CHUNK_SIZE_BYTES,
} from "../../_lib/guardrails";
import { getRequestIdentity } from "../../_lib/identity";
import { json, unauthorized } from "../../_lib/responses";

const SHA_256 = /^[a-f0-9]{64}$/i;

type UploadRequest = {
  workspaceId: string;
  displayName: string;
  mimeType: string;
  size: number;
  contentHash: string;
  deviceId?: string;
  replaceFileReferenceId?: string;
};

type ExistingBlob = {
  object_key: string;
  mime_type: string;
  size: number;
};

export async function POST(request: Request): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();

  const bindings = getCanvasBindings();
  const { DB, FILES } = bindings;
  await ensureCanvasSchema(DB);
  const policy = getUploadPolicy(bindings);
  const rateLimited = await enforceUploadMutationRateLimit(
    DB,
    request,
    identity.userId,
    policy,
  );
  if (rateLimited) return rateLimited;

  const jsonBody = await readJsonWithLimit(request, MAX_UPLOAD_DESCRIPTOR_BYTES);
  if (!jsonBody.ok && jsonBody.reason === "too_large") {
    return payloadTooLarge(
      "The upload description is too large.",
      MAX_UPLOAD_DESCRIPTOR_BYTES,
    );
  }
  const parsed = jsonBody.ok ? parseBody(jsonBody.value) : { kind: "invalid" as const };
  if (parsed.kind === "too_large") {
    return payloadTooLarge(
      "This file exceeds the maximum upload size.",
      MAX_UPLOAD_FILE_BYTES,
    );
  }
  if (parsed.kind !== "ok") {
    return json(
      { error: "invalid_upload", message: "The upload description is incomplete or invalid." },
      { status: 400 },
    );
  }
  const body = parsed.body;

  const workspace = await DB.prepare(
    "SELECT id FROM workspaces WHERE id = ? AND owner_id = ? AND deleted_at IS NULL",
  )
    .bind(body.workspaceId, identity.userId)
    .first<{ id: string }>();
  if (!workspace) return json({ error: "workspace_not_found" }, { status: 404 });

  const now = Date.now();
  const fileReferenceId = body.replaceFileReferenceId ?? crypto.randomUUID();
  if (body.replaceFileReferenceId) {
    const existingReference = await DB.prepare(
      "SELECT id FROM file_references WHERE id = ? AND owner_id = ? AND workspace_id = ? AND deleted_at IS NULL",
    )
      .bind(body.replaceFileReferenceId, identity.userId, body.workspaceId)
      .first<{ id: string }>();
    if (!existingReference) return json({ error: "file_not_found" }, { status: 404 });
  }

  const versionId = crypto.randomUUID();
  const duplicate = await DB.prepare(
    `SELECT fv.object_key, fv.mime_type, fv.size
     FROM file_versions fv
     JOIN file_references fr ON fr.id = fv.file_reference_id
     WHERE fr.owner_id = ? AND fv.content_hash = ? AND fv.size = ?
     LIMIT 1`,
  )
    .bind(identity.userId, body.contentHash.toLowerCase(), body.size)
    .first<ExistingBlob>();

  if (duplicate) {
    await DB.batch([
      body.replaceFileReferenceId
        ? DB.prepare(
            `UPDATE file_references
             SET display_name = ?, current_version_id = ?, status = 'available', updated_at = ?
             WHERE id = ? AND owner_id = ?`,
          ).bind(body.displayName, versionId, now, fileReferenceId, identity.userId)
        : DB.prepare(
            `INSERT INTO file_references
             (id, owner_id, workspace_id, display_name, current_version_id, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 'available', ?, ?)`,
          ).bind(fileReferenceId, identity.userId, body.workspaceId, body.displayName, versionId, now, now),
      DB.prepare(
        `INSERT INTO file_versions
         (id, file_reference_id, content_hash, object_key, size, mime_type, created_by_device_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        versionId,
        fileReferenceId,
        body.contentHash.toLowerCase(),
        duplicate.object_key,
        duplicate.size,
        duplicate.mime_type,
        body.deviceId ?? null,
        now,
      ),
    ]);
    return json({
      deduplicated: true,
      file: filePayload(fileReferenceId, versionId, body, duplicate.object_key, now),
    });
  }

  const cleanup = await cleanupStaleMultipartUploads(
    DB,
    FILES,
    identity.userId,
    now,
    policy.staleUploadCleanupLimit,
  );
  if (cleanup.failed > 0) {
    console.warn(
      JSON.stringify({
        event: "stale_multipart_cleanup_deferred",
        failed: cleanup.failed,
      }),
    );
  }

  const usage = await getOwnerStorageUsage(DB, identity.userId);
  if (usage.totalBytes + body.size > policy.storageQuotaBytes) {
    return storageQuotaExceeded(
      usage,
      body.size,
      policy.storageQuotaBytes,
      now,
    );
  }

  const objectKey = `blobs/${fileReferenceId}/${versionId}`;
  const multipart = await FILES.createMultipartUpload(objectKey, {
    httpMetadata: {
      contentType: body.mimeType,
      contentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(body.displayName)}`,
    },
    customMetadata: {
      contentHash: body.contentHash.toLowerCase(),
      owner: identity.userId,
    },
  });
  const sessionId = crypto.randomUUID();
  const expiresAt = now + policy.uploadSessionTtlSeconds * 1000;
  const reserved = await reserveUploadBytes(
    DB,
    {
      id: sessionId,
      ownerId: identity.userId,
      workspaceId: body.workspaceId,
      fileReferenceId,
      versionId,
      uploadId: multipart.uploadId,
      objectKey,
      displayName: body.displayName,
      mimeType: body.mimeType,
      size: body.size,
      contentHash: body.contentHash.toLowerCase(),
      createdAt: now,
      expiresAt,
    },
    policy.storageQuotaBytes,
  );

  if (!reserved) {
    await abortUnreservedMultipart(multipart);
    return storageQuotaExceeded(
      await getOwnerStorageUsage(DB, identity.userId),
      body.size,
      policy.storageQuotaBytes,
      now,
    );
  }

  try {
    const referenceResult = body.replaceFileReferenceId
      ? await DB.prepare(
          `UPDATE file_references
           SET display_name = ?, status = 'uploading', updated_at = ?
           WHERE id = ? AND owner_id = ? AND workspace_id = ? AND deleted_at IS NULL`,
        )
          .bind(
            body.displayName,
            now,
            fileReferenceId,
            identity.userId,
            body.workspaceId,
          )
          .run()
      : await DB.prepare(
          `INSERT INTO file_references
           (id, owner_id, workspace_id, display_name, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'uploading', ?, ?)`,
        )
          .bind(
            fileReferenceId,
            identity.userId,
            body.workspaceId,
            body.displayName,
            now,
            now,
          )
          .run();
    if (referenceResult.meta.changes !== 1) {
      await cancelReservedMultipart(DB, multipart, sessionId);
      return json({ error: "file_not_found" }, { status: 404 });
    }
  } catch (error) {
    await cancelReservedMultipart(DB, multipart, sessionId);
    throw error;
  }

  return json(
    {
      deduplicated: false,
      session: {
        id: sessionId,
        fileReferenceId,
        versionId,
        chunkSize: UPLOAD_CHUNK_SIZE_BYTES,
        expiresAt,
      },
    },
    { status: 201 },
  );
}

function filePayload(
  fileReferenceId: string,
  versionId: string,
  body: UploadRequest,
  objectKey: string,
  createdAt: number,
) {
  return {
    id: fileReferenceId,
    versionId,
    displayName: body.displayName,
    mimeType: body.mimeType,
    size: body.size,
    contentHash: body.contentHash.toLowerCase(),
    objectKey,
    status: "available",
    createdAt,
  };
}

function parseBody(
  value: unknown,
):
  | { kind: "ok"; body: UploadRequest }
  | { kind: "invalid" }
  | { kind: "too_large" } {
  if (!value || typeof value !== "object") return { kind: "invalid" };
  const body = value as Partial<UploadRequest>;
  if (
    typeof body.size === "number" &&
    Number.isSafeInteger(body.size) &&
    body.size > MAX_UPLOAD_FILE_BYTES
  ) {
    return { kind: "too_large" };
  }
  if (
    typeof body.workspaceId !== "string" ||
    !body.workspaceId ||
    typeof body.displayName !== "string" ||
    !body.displayName.trim() ||
    typeof body.mimeType !== "string" ||
    typeof body.size !== "number" ||
    !Number.isSafeInteger(body.size) ||
    body.size < 1 ||
    body.size > MAX_UPLOAD_FILE_BYTES ||
    typeof body.contentHash !== "string" ||
    !SHA_256.test(body.contentHash) ||
    (body.replaceFileReferenceId !== undefined && typeof body.replaceFileReferenceId !== "string")
  ) {
    return { kind: "invalid" };
  }
  return {
    kind: "ok",
    body: {
      workspaceId: body.workspaceId,
      displayName: body.displayName.trim().slice(0, 255),
      mimeType: body.mimeType.trim().slice(0, 150) || "application/octet-stream",
      size: body.size,
      contentHash: body.contentHash,
      deviceId: typeof body.deviceId === "string" ? body.deviceId.slice(0, 100) : undefined,
      replaceFileReferenceId: body.replaceFileReferenceId,
    },
  };
}

async function abortUnreservedMultipart(multipart: R2MultipartUpload): Promise<void> {
  try {
    await multipart.abort();
  } catch {
    // R2 automatically expires unfinished multipart uploads. There is no D1
    // reservation to release here, and a later lifecycle sweep remains safe.
  }
}

async function cancelReservedMultipart(
  database: D1Database,
  multipart: R2MultipartUpload,
  sessionId: string,
): Promise<void> {
  try {
    await multipart.abort();
  } catch {
    // Keep the reservation active if R2 did not confirm the abort. The bounded
    // stale-session sweeper will retry without undercounting physical storage.
    return;
  }
  await database
    .prepare(
      `UPDATE upload_sessions SET status = 'cancelled', updated_at = ?
       WHERE id = ? AND status IN ('reserving', 'initiated', 'uploading')`,
    )
    .bind(Date.now(), sessionId)
    .run();
}

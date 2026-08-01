import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { ensureCanvasSchema, getCanvasBindings } from "../../../../../db/runtime";
import {
  enforceUploadMutationRateLimit,
  getUploadPolicy,
  MAX_UPLOAD_COMPLETION_BYTES,
  payloadTooLarge,
  readJsonWithLimit,
  UPLOAD_CHUNK_SIZE_BYTES,
} from "../../../_lib/guardrails";
import { getRequestIdentity } from "../../../_lib/identity";
import { json, unauthorized } from "../../../_lib/responses";

type RouteContext = { params: Promise<{ sessionId: string }> };
type SessionRow = {
  id: string;
  file_reference_id: string;
  version_id: string;
  upload_id: string;
  object_key: string;
  display_name: string;
  mime_type: string;
  size: number;
  content_hash: string;
  status: string;
  expires_at: number;
};

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const { sessionId } = await context.params;

  const bindings = getCanvasBindings();
  const { DB, FILES } = bindings;
  await ensureCanvasSchema(DB);
  const rateLimited = await enforceUploadMutationRateLimit(
    DB,
    request,
    identity.userId,
    getUploadPolicy(bindings),
  );
  if (rateLimited) return rateLimited;

  const body = await readJsonWithLimit(request, MAX_UPLOAD_COMPLETION_BYTES);
  if (!body.ok && body.reason === "too_large") {
    return payloadTooLarge(
      "The multipart completion description is too large.",
      MAX_UPLOAD_COMPLETION_BYTES,
    );
  }
  const submittedParts = body.ok ? readParts(body.value) : null;

  const session = await DB.prepare(
    `SELECT id, file_reference_id, version_id, upload_id, object_key, display_name,
            mime_type, size, content_hash, status, expires_at
     FROM upload_sessions WHERE id = ? AND owner_id = ?`,
  )
    .bind(sessionId, identity.userId)
    .first<SessionRow>();
  if (!session) return json({ error: "upload_not_found" }, { status: 404 });
  if (session.status === "complete") {
    const version = await DB.prepare(
      "SELECT created_at FROM file_versions WHERE id = ? AND file_reference_id = ?",
    )
      .bind(session.version_id, session.file_reference_id)
      .first<{ created_at: number }>();
    return json({
      file: {
        id: session.file_reference_id,
        versionId: session.version_id,
        displayName: session.display_name,
        mimeType: session.mime_type,
        size: session.size,
        contentHash: session.content_hash,
        status: "available",
        downloadUrl: `/api/files/${session.file_reference_id}`,
        createdAt: version?.created_at ?? Date.now(),
      },
      resumed: true,
    });
  }
  if (session.status === "cancelled") return json({ error: "upload_cancelled" }, { status: 409 });
  if (session.expires_at < Date.now()) return json({ error: "upload_expired" }, { status: 410 });

  const storedParts = await readStoredParts(DB, sessionId);
  if (!storedParts.length) return json({ error: "invalid_parts" }, { status: 400 });
  const expectedPartCount = Math.ceil(session.size / UPLOAD_CHUNK_SIZE_BYTES);
  const storedBytes = storedParts.reduce((total, part) => total + part.size, 0);
  if (storedParts.length !== expectedPartCount || storedBytes !== session.size) {
    return json(
      {
        error: "incomplete_upload",
        message: "Not all declared file bytes have been uploaded yet.",
        expectedBytes: session.size,
        receivedBytes: storedBytes,
      },
      { status: 409 },
    );
  }
  if (submittedParts && !sameParts(submittedParts, storedParts)) {
    return json(
      {
        error: "parts_do_not_match",
        message: "The submitted part list does not match the server's upload record.",
      },
      { status: 409 },
    );
  }
  const parts = storedParts.map(({ partNumber, etag }) => ({ partNumber, etag }));

  const multipart = FILES.resumeMultipartUpload(session.object_key, session.upload_id);
  const object = await multipart.complete(parts);
  if (object.size !== session.size) {
    await FILES.delete(session.object_key);
    await DB.prepare("UPDATE upload_sessions SET status = 'failed', updated_at = ? WHERE id = ?")
      .bind(Date.now(), session.id)
      .run();
    return json(
      { error: "size_mismatch", message: "The uploaded bytes did not match the original file size." },
      { status: 422 },
    );
  }

  const verifiedHash = await storedObjectSha256(FILES, session.object_key, object);
  if (verifiedHash !== session.content_hash.toLowerCase()) {
    await FILES.delete(session.object_key);
    const failedAt = Date.now();
    await DB.batch([
      DB.prepare("UPDATE upload_sessions SET status = 'failed', updated_at = ? WHERE id = ?")
        .bind(failedAt, session.id),
      DB.prepare(
        `UPDATE file_references SET status = 'failed', updated_at = ?
         WHERE id = ? AND owner_id = ? AND current_version_id IS NULL`,
      ).bind(failedAt, session.file_reference_id, identity.userId),
    ]);
    return json(
      {
        error: "hash_mismatch",
        message: "The uploaded bytes failed server integrity verification. The local file is still safe.",
      },
      { status: 422 },
    );
  }

  const now = Date.now();
  await DB.batch([
    DB.prepare(
      `INSERT INTO file_versions
       (id, file_reference_id, content_hash, object_key, size, mime_type, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      session.version_id,
      session.file_reference_id,
      session.content_hash,
      session.object_key,
      session.size,
      session.mime_type,
      now,
    ),
    DB.prepare(
      `UPDATE file_references
       SET current_version_id = ?, status = 'available', updated_at = ?
       WHERE id = ? AND owner_id = ?`,
    ).bind(session.version_id, now, session.file_reference_id, identity.userId),
    DB.prepare("UPDATE upload_sessions SET status = 'complete', updated_at = ? WHERE id = ?").bind(now, session.id),
  ]);

  return json({
    file: {
      id: session.file_reference_id,
      versionId: session.version_id,
      displayName: session.display_name,
      mimeType: session.mime_type,
      size: session.size,
      contentHash: session.content_hash,
      status: "available",
      downloadUrl: `/api/files/${session.file_reference_id}`,
      createdAt: now,
    },
  });
}

async function storedObjectSha256(
  bucket: R2Bucket,
  objectKey: string,
  completed: R2Object,
): Promise<string> {
  if (completed.checksums.sha256) {
    return bytesToHex(new Uint8Array(completed.checksums.sha256));
  }
  const object = await bucket.get(objectKey);
  if (!object) throw new Error("Completed upload could not be read for verification.");
  const hash = sha256.create();
  const reader = object.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      hash.update(value);
    }
  } finally {
    reader.releaseLock();
  }
  return bytesToHex(hash.digest());
}

function readParts(value: unknown): R2UploadedPart[] | null {
  if (!value || typeof value !== "object" || !Array.isArray((value as { parts?: unknown }).parts)) return null;
  const rawParts = (value as { parts: unknown[] }).parts;
  if (!rawParts.length || rawParts.length > 10000) return null;
  const parts: R2UploadedPart[] = [];
  let previous = 0;
  for (const raw of rawParts) {
    if (!raw || typeof raw !== "object") return null;
    const part = raw as { partNumber?: unknown; etag?: unknown };
    if (
      typeof part.partNumber !== "number" ||
      !Number.isInteger(part.partNumber) ||
      part.partNumber <= previous ||
      typeof part.etag !== "string" ||
      !part.etag
    ) {
      return null;
    }
    previous = part.partNumber;
    parts.push({ partNumber: part.partNumber, etag: part.etag });
  }
  return parts;
}

type StoredPart = R2UploadedPart & { size: number };

async function readStoredParts(database: D1Database, sessionId: string): Promise<StoredPart[]> {
  const result = await database
    .prepare("SELECT part_number, etag, size FROM upload_parts WHERE session_id = ? ORDER BY part_number")
    .bind(sessionId)
    .all<{ part_number: number; etag: string; size: number }>();
  return (result.results ?? []).map((part) => ({
    partNumber: part.part_number,
    etag: part.etag,
    size: part.size,
  }));
}

function sameParts(submitted: R2UploadedPart[], stored: StoredPart[]): boolean {
  return (
    submitted.length === stored.length &&
    submitted.every(
      (part, index) =>
        part.partNumber === stored[index]?.partNumber &&
        part.etag === stored[index]?.etag,
    )
  );
}

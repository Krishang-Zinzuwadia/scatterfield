import { ensureCanvasSchema, getCanvasBindings } from "../../../../../../db/runtime";
import {
  enforceUploadMutationRateLimit,
  getUploadPolicy,
  payloadTooLarge,
  UPLOAD_CHUNK_SIZE_BYTES,
} from "../../../../_lib/guardrails";
import { getRequestIdentity } from "../../../../_lib/identity";
import { json, unauthorized } from "../../../../_lib/responses";

type RouteContext = { params: Promise<{ sessionId: string; partNumber: string }> };
type SessionRow = {
  upload_id: string;
  object_key: string;
  status: string;
  expires_at: number;
  size: number;
};

export async function PUT(request: Request, context: RouteContext): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const { sessionId, partNumber: rawPartNumber } = await context.params;
  const partNumber = Number(rawPartNumber);
  if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10000) {
    return json({ error: "invalid_part_number" }, { status: 400 });
  }

  const rawContentLength = request.headers.get("content-length");
  if (rawContentLength === null) {
    return json(
      {
        error: "content_length_required",
        message: "Upload parts require a Content-Length header.",
      },
      { status: 411 },
    );
  }
  const contentLength = Number(rawContentLength);
  if (contentLength > UPLOAD_CHUNK_SIZE_BYTES) {
    return payloadTooLarge(
      "This upload part is larger than the session chunk size.",
      UPLOAD_CHUNK_SIZE_BYTES,
    );
  }
  if (!request.body || !Number.isSafeInteger(contentLength) || contentLength < 1) {
    return json({ error: "invalid_part" }, { status: 400 });
  }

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

  const session = await DB.prepare(
    `SELECT upload_id, object_key, status, expires_at, size
     FROM upload_sessions WHERE id = ? AND owner_id = ?`,
  )
    .bind(sessionId, identity.userId)
    .first<SessionRow>();
  if (!session) return json({ error: "upload_not_found" }, { status: 404 });
  if (session.status === "complete" || session.status === "cancelled") {
    return json({ error: "upload_closed" }, { status: 409 });
  }
  if (session.expires_at < Date.now()) return json({ error: "upload_expired" }, { status: 410 });

  const partCount = Math.ceil(session.size / UPLOAD_CHUNK_SIZE_BYTES);
  if (partNumber > partCount) {
    return json(
      {
        error: "part_out_of_range",
        message: "This part number is outside the declared file size.",
      },
      { status: 400 },
    );
  }
  const expectedSize =
    partNumber === partCount
      ? session.size - (partNumber - 1) * UPLOAD_CHUNK_SIZE_BYTES
      : UPLOAD_CHUNK_SIZE_BYTES;
  if (contentLength !== expectedSize) {
    return json(
      {
        error: "part_size_mismatch",
        message: "This part does not match the upload session's declared size.",
        expectedBytes: expectedSize,
        receivedBytes: contentLength,
      },
      { status: 400 },
    );
  }

  const multipart = FILES.resumeMultipartUpload(session.object_key, session.upload_id);
  const part = await multipart.uploadPart(partNumber, request.body);
  const now = Date.now();
  await DB.batch([
    DB.prepare("UPDATE upload_sessions SET status = 'uploading', updated_at = ? WHERE id = ?").bind(now, sessionId),
    DB.prepare(
      `INSERT INTO upload_parts (session_id, part_number, etag, size, uploaded_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(session_id, part_number)
       DO UPDATE SET etag = excluded.etag, size = excluded.size, uploaded_at = excluded.uploaded_at`,
    ).bind(sessionId, part.partNumber, part.etag, contentLength, now),
  ]);
  return json({ partNumber: part.partNumber, etag: part.etag });
}

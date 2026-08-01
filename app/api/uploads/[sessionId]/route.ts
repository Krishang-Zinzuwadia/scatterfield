import { ensureCanvasSchema, getCanvasBindings } from "../../../../db/runtime";
import { getRequestIdentity } from "../../_lib/identity";
import { json, unauthorized } from "../../_lib/responses";

type RouteContext = { params: Promise<{ sessionId: string }> };
type SessionRow = {
  upload_id: string;
  object_key: string;
  status: string;
  file_reference_id: string;
  version_id: string;
  display_name: string;
  mime_type: string;
  size: number;
  content_hash: string;
  expires_at: number;
};
type PartRow = { part_number: number; etag: string; size: number; uploaded_at: number };

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const { sessionId } = await context.params;
  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const session = await findSession(DB, sessionId, identity.userId);
  if (!session) return json({ error: "upload_not_found" }, { status: 404 });
  const result = await DB.prepare(
    `SELECT part_number, etag, size, uploaded_at
     FROM upload_parts WHERE session_id = ? ORDER BY part_number`,
  )
    .bind(sessionId)
    .all<PartRow>();
  return json({
    session: {
      id: sessionId,
      fileReferenceId: session.file_reference_id,
      versionId: session.version_id,
      displayName: session.display_name,
      mimeType: session.mime_type,
      size: session.size,
      contentHash: session.content_hash,
      status: session.status,
      expiresAt: session.expires_at,
      parts: (result.results ?? []).map((part) => ({
        partNumber: part.part_number,
        etag: part.etag,
        size: part.size,
        uploadedAt: part.uploaded_at,
      })),
    },
  });
}

export async function DELETE(request: Request, context: RouteContext): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const { sessionId } = await context.params;
  const { DB, FILES } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const session = await findSession(DB, sessionId, identity.userId);
  if (!session) return json({ error: "upload_not_found" }, { status: 404 });
  if (session.status !== "complete" && session.status !== "cancelled") {
    const multipart = FILES.resumeMultipartUpload(session.object_key, session.upload_id);
    await multipart.abort();
  }
  const now = Date.now();
  await DB.batch([
    DB.prepare("UPDATE upload_sessions SET status = 'cancelled', updated_at = ? WHERE id = ?").bind(now, sessionId),
    DB.prepare(
      `UPDATE file_references SET status = 'failed', updated_at = ?
       WHERE id = ? AND owner_id = ? AND current_version_id IS NULL`,
    ).bind(now, session.file_reference_id, identity.userId),
  ]);
  return new Response(null, { status: 204 });
}

function findSession(database: D1Database, sessionId: string, ownerId: string): Promise<SessionRow | null> {
  return database
    .prepare(
      `SELECT upload_id, object_key, status, file_reference_id, version_id, display_name,
              mime_type, size, content_hash, expires_at
       FROM upload_sessions WHERE id = ? AND owner_id = ?`,
    )
    .bind(sessionId, ownerId)
    .first<SessionRow>();
}

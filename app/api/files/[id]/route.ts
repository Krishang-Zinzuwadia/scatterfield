import { ensureCanvasSchema, getCanvasBindings } from "../../../../db/runtime";
import { getRequestIdentity } from "../../_lib/identity";
import { json, unauthorized } from "../../_lib/responses";
import { parseSingleByteRange } from "../../_lib/byte-range";

type RouteContext = { params: Promise<{ id: string }> };
type FileRow = {
  id: string;
  display_name: string;
  object_key: string;
  mime_type: string;
  size: number;
  content_hash: string;
  version_id: string;
};

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const { id } = await context.params;
  const { DB, FILES } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const file = await findFile(DB, identity.userId, id);
  if (!file) return json({ error: "file_not_found" }, { status: 404 });

  const object = await FILES.get(file.object_key, { range: request.headers });
  if (!object) return json({ error: "file_bytes_missing" }, { status: 410 });
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("accept-ranges", "bytes");
  headers.set("x-canvas-content-sha256", file.content_hash);
  headers.set("x-content-type-options", "nosniff");
  headers.set("content-disposition", `attachment; filename*=UTF-8''${encodeURIComponent(file.display_name)}`);
  const rangeHeader = request.headers.get("range");
  if (rangeHeader) {
    const range = parseSingleByteRange(rangeHeader, object.size);
    if (!range) {
      headers.set("content-range", `bytes */${object.size}`);
      return new Response(null, { status: 416, headers });
    }
    const { offset, length } = range;
    headers.set("content-range", `bytes ${offset}-${offset + length - 1}/${object.size}`);
    headers.set("content-length", String(length));
    return new Response(object.body, { status: 206, headers });
  }
  headers.set("content-length", String(object.size));
  return new Response(object.body, { headers });
}

export async function DELETE(request: Request, context: RouteContext): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const { id } = await context.params;
  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const now = Date.now();
  const result = await DB.prepare(
    `UPDATE file_references SET deleted_at = ?, updated_at = ?
     WHERE id = ? AND owner_id = ? AND deleted_at IS NULL`,
  )
    .bind(now, now, id, identity.userId)
    .run();
  if (!result.meta.changes) return json({ error: "file_not_found" }, { status: 404 });
  return new Response(null, { status: 204 });
}

async function findFile(database: D1Database, ownerId: string, id: string): Promise<FileRow | null> {
  return database
    .prepare(
      `SELECT fr.id, fr.display_name, fv.object_key, fv.mime_type, fv.size,
              fv.content_hash, fv.id AS version_id
       FROM file_references fr
       JOIN file_versions fv ON fv.id = fr.current_version_id
       WHERE fr.id = ? AND fr.owner_id = ? AND fr.deleted_at IS NULL`,
    )
    .bind(id, ownerId)
    .first<FileRow>();
}

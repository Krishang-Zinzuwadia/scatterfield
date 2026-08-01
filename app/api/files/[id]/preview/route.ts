import { ensureCanvasSchema, getCanvasBindings } from "../../../../../db/runtime";
import { getRequestIdentity } from "../../../_lib/identity";
import { json, unauthorized } from "../../../_lib/responses";
import { parseSingleByteRange } from "../../../_lib/byte-range";
import {
  isPreviewableMimeType,
  isTextPreview,
  normalizedMimeType,
} from "../../../_lib/preview-policy";

type RouteContext = { params: Promise<{ id: string }> };

type PreviewRow = {
  display_name: string;
  object_key: string;
  mime_type: string;
  size: number;
  content_hash: string;
};

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const { id } = await context.params;
  const { DB, FILES } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const file = await DB.prepare(
    `SELECT fr.display_name, fv.object_key, fv.mime_type, fv.size, fv.content_hash
     FROM file_references fr
     JOIN file_versions fv ON fv.id = fr.current_version_id
     WHERE fr.id = ? AND fr.owner_id = ? AND fr.deleted_at IS NULL`,
  )
    .bind(id, identity.userId)
    .first<PreviewRow>();
  if (!file) return json({ error: "file_not_found" }, { status: 404 });
  if (!isPreviewableMimeType(file.mime_type)) {
    return json(
      {
        error: "preview_not_supported",
        message: "This file type is available to download, but it cannot be shown inline safely.",
      },
      { status: 415 },
    );
  }

  const rangeHeader = request.headers.get("range");
  const range = rangeHeader ? parseSingleByteRange(rangeHeader, file.size) : null;
  if (rangeHeader && !range) {
    return new Response(null, {
      status: 416,
      headers: {
        "accept-ranges": "bytes",
        "content-range": `bytes */${file.size}`,
        "x-content-type-options": "nosniff",
      },
    });
  }

  const object = await FILES.get(
    file.object_key,
    range ? { range: { offset: range.offset, length: range.length } } : undefined,
  );
  if (!object) return json({ error: "file_bytes_missing" }, { status: 410 });

  const headers = new Headers({
    "accept-ranges": "bytes",
    "cache-control": "private, max-age=300",
    "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.display_name)}`,
    "content-type": normalizedMimeType(file.mime_type),
    "cross-origin-resource-policy": "same-origin",
    etag: object.httpEtag,
    "x-canvas-content-sha256": file.content_hash,
    "x-content-type-options": "nosniff",
  });
  if (isTextPreview(file.mime_type)) {
    headers.set("content-security-policy", "default-src 'none'; sandbox");
  }
  if (range) {
    headers.set(
      "content-range",
      `bytes ${range.offset}-${range.offset + range.length - 1}/${file.size}`,
    );
    headers.set("content-length", String(range.length));
    return new Response(object.body, { status: 206, headers });
  }
  headers.set("content-length", String(file.size));
  return new Response(object.body, { headers });
}

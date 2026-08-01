import { ensureCanvasSchema, getCanvasBindings } from "../../../../../db/runtime";
import { getRequestIdentity } from "../../../_lib/identity";
import { json, unauthorized } from "../../../_lib/responses";

type RouteContext = { params: Promise<{ id: string }> };
type VersionRow = {
  id: string;
  content_hash: string;
  size: number;
  mime_type: string;
  created_by_device_id: string | null;
  created_at: number;
  current_version_id: string | null;
};

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const { id } = await context.params;
  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const result = await DB.prepare(
    `SELECT fv.id, fv.content_hash, fv.size, fv.mime_type, fv.created_by_device_id,
            fv.created_at, fr.current_version_id
     FROM file_versions fv
     JOIN file_references fr ON fr.id = fv.file_reference_id
     WHERE fr.id = ? AND fr.owner_id = ?
     ORDER BY fv.created_at DESC`,
  )
    .bind(id, identity.userId)
    .all<VersionRow>();
  return json({
    versions: (result.results ?? []).map((row) => ({
      id: row.id,
      contentHash: row.content_hash,
      size: row.size,
      mimeType: row.mime_type,
      createdByDeviceId: row.created_by_device_id,
      createdAt: row.created_at,
      current: row.id === row.current_version_id,
    })),
  });
}

import { ensureCanvasSchema, getCanvasBindings } from "../../../../../db/runtime";
import { getRequestIdentity } from "../../../_lib/identity";
import { json, unauthorized } from "../../../_lib/responses";

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

type RouteContext = { params: Promise<{ id: string }> };
type FileMetadataRow = {
  id: string;
  workspace_id: string;
  display_name: string;
  status: string;
  current_version_id: string | null;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  content_hash: string | null;
  size: number | null;
  mime_type: string | null;
  created_by_device_id: string | null;
  version_created_at: number | null;
};

export async function GET(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const { id } = await context.params;
  if (!SAFE_ID.test(id)) {
    return json({ error: "invalid_file_id" }, { status: 400 });
  }

  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const row = await DB.prepare(
    `SELECT fr.id, fr.workspace_id, fr.display_name, fr.status,
            fr.current_version_id, fr.created_at, fr.updated_at, fr.deleted_at,
            fv.content_hash, fv.size, fv.mime_type, fv.created_by_device_id,
            fv.created_at AS version_created_at
     FROM file_references fr
     LEFT JOIN file_versions fv ON fv.id = fr.current_version_id
     WHERE fr.id = ? AND fr.owner_id = ?`,
  )
    .bind(id, identity.userId)
    .first<FileMetadataRow>();
  if (!row) return json({ error: "file_not_found" }, { status: 404 });

  const active = row.deleted_at === null;
  return json({
    file: {
      id: row.id,
      workspaceId: row.workspace_id,
      displayName: row.display_name,
      status: row.status,
      currentVersionId: row.current_version_id,
      contentHash: row.content_hash,
      size: row.size,
      mimeType: row.mime_type,
      createdByDeviceId: row.created_by_device_id,
      versionCreatedAt: row.version_created_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
      downloadUrl:
        active && row.current_version_id
          ? `/api/files/${encodeURIComponent(row.id)}`
          : null,
    },
  });
}

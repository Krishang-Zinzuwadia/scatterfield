import { ensureCanvasSchema, getCanvasBindings } from "../../../../../db/runtime";
import { getRequestIdentity } from "../../../_lib/identity";
import { json, unauthorized } from "../../../_lib/responses";

const DEVICE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;

type RouteContext = { params: Promise<{ id: string }> };

type RequestRow = {
  device_id: string;
  file_reference_id: string;
  desired_state: string;
  actual_version_id: string | null;
  actual_state: string;
  bytes_downloaded: number;
  policy_updated_at: number;
  workspace_id: string;
  display_name: string;
  current_version_id: string | null;
  content_hash: string | null;
  size: number | null;
  mime_type: string | null;
};

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const { id } = await context.params;
  if (!DEVICE_ID.test(id)) {
    return json({ error: "invalid_device_id" }, { status: 400 });
  }

  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const device = await DB.prepare(
    "SELECT id FROM devices WHERE id = ? AND owner_id = ?",
  )
    .bind(id, identity.userId)
    .first<{ id: string }>();
  if (!device) return json({ error: "device_not_found" }, { status: 404 });

  const result = await DB.prepare(
    `SELECT p.device_id, p.file_reference_id, p.desired_state,
            p.actual_version_id, p.actual_state, p.bytes_downloaded,
            p.updated_at AS policy_updated_at,
            fr.workspace_id, fr.display_name, fr.current_version_id,
            fv.content_hash, fv.size, fv.mime_type
     FROM device_file_policies p
     JOIN file_references fr ON fr.id = p.file_reference_id
     LEFT JOIN file_versions fv ON fv.id = fr.current_version_id
     WHERE p.device_id = ? AND fr.owner_id = ? AND fr.deleted_at IS NULL
     ORDER BY p.updated_at ASC, p.file_reference_id ASC`,
  )
    .bind(id, identity.userId)
    .all<RequestRow>();

  return json({
    deviceId: id,
    requests: (result.results ?? []).map((row) => ({
      deviceId: row.device_id,
      fileReferenceId: row.file_reference_id,
      desiredState: row.desired_state,
      actualState: row.actual_state,
      actualVersionId: row.actual_version_id,
      currentVersionId: row.current_version_id,
      bytesDownloaded: row.bytes_downloaded,
      updatedAt: row.policy_updated_at,
      file: {
        id: row.file_reference_id,
        workspaceId: row.workspace_id,
        displayName: row.display_name,
        currentVersionId: row.current_version_id,
        contentHash: row.content_hash,
        size: row.size,
        mimeType: row.mime_type,
        downloadUrl: row.current_version_id
          ? `/api/files/${encodeURIComponent(row.file_reference_id)}`
          : null,
      },
    })),
  });
}

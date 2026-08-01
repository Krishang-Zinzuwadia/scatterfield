import { ensureCanvasSchema, getCanvasBindings } from "../../../../../../../db/runtime";
import { getRequestIdentity } from "../../../../../_lib/identity";
import { json, unauthorized } from "../../../../../_lib/responses";

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

type RouteContext = {
  params: Promise<{ id: string; versionId: string }>;
};

type RestoredRow = {
  id: string;
  workspace_id: string;
  current_version_id: string;
  updated_at: number;
};

export async function POST(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const { id, versionId } = await context.params;
  if (!SAFE_ID.test(id)) {
    return json({ error: "invalid_file_id" }, { status: 400 });
  }
  if (!SAFE_ID.test(versionId)) {
    return json({ error: "invalid_version_id" }, { status: 400 });
  }

  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const now = Date.now();
  const restored = await DB.prepare(
    `UPDATE file_references
     SET current_version_id = ?, status = 'available', updated_at = ?
     WHERE id = ?
       AND owner_id = ?
       AND deleted_at IS NULL
       AND EXISTS (
         SELECT 1
         FROM file_versions fv
         WHERE fv.id = ? AND fv.file_reference_id = file_references.id
       )
     RETURNING id, workspace_id, current_version_id, updated_at`,
  )
    .bind(versionId, now, id, identity.userId, versionId)
    .first<RestoredRow>();

  if (!restored) {
    return json({ error: "file_or_version_not_found" }, { status: 404 });
  }
  await DB.prepare(
    `UPDATE device_file_policies
     SET actual_version_id = NULL,
         actual_state = CASE
           WHEN desired_state = 'keep_local' THEN 'waiting'
           ELSE 'removed'
         END,
         bytes_downloaded = 0,
         updated_at = ?
     WHERE file_reference_id = ?`,
  )
    .bind(now, restored.id)
    .run();
  return json({
    restored: true,
    fileId: restored.id,
    workspaceId: restored.workspace_id,
    versionId: restored.current_version_id,
    updatedAt: restored.updated_at,
  });
}

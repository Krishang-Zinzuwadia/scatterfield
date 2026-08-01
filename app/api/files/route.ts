import { ensureCanvasSchema, getCanvasBindings } from "../../../db/runtime";
import { getRequestIdentity } from "../_lib/identity";
import { json, unauthorized } from "../_lib/responses";

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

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

type FileFilters = {
  workspaceId?: string;
  trash: boolean;
};

export async function GET(request: Request): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();

  const filters = readFilters(new URL(request.url));
  if (!filters) {
    return json(
      {
        error: "invalid_file_query",
        message: "workspaceId must be a valid id and trash must be true or false.",
      },
      { status: 400 },
    );
  }

  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const conditions = [
    "fr.owner_id = ?",
    filters.trash ? "fr.deleted_at IS NOT NULL" : "fr.deleted_at IS NULL",
  ];
  const bindings: string[] = [identity.userId];
  if (filters.workspaceId) {
    conditions.push("fr.workspace_id = ?");
    bindings.push(filters.workspaceId);
  }

  const result = await DB.prepare(
    `SELECT fr.id, fr.workspace_id, fr.display_name, fr.status,
            fr.current_version_id, fr.created_at, fr.updated_at, fr.deleted_at,
            fv.content_hash, fv.size, fv.mime_type, fv.created_by_device_id,
            fv.created_at AS version_created_at
     FROM file_references fr
     LEFT JOIN file_versions fv ON fv.id = fr.current_version_id
     WHERE ${conditions.join(" AND ")}
     ORDER BY ${filters.trash ? "fr.deleted_at" : "fr.updated_at"} DESC, fr.id ASC`,
  )
    .bind(...bindings)
    .all<FileMetadataRow>();

  return json({
    filters: {
      workspaceId: filters.workspaceId ?? null,
      trash: filters.trash,
    },
    files: (result.results ?? []).map(serializeFile),
  });
}

function readFilters(url: URL): FileFilters | null {
  const workspaceValues = [
    ...url.searchParams.getAll("workspaceId"),
    ...url.searchParams.getAll("workspace"),
  ];
  if (workspaceValues.length > 1) return null;
  const workspaceId = workspaceValues[0];
  if (workspaceId !== undefined && !SAFE_ID.test(workspaceId)) return null;

  const trashValues = url.searchParams.getAll("trash");
  if (trashValues.length > 1) return null;
  const trashValue = trashValues[0];
  if (trashValue === undefined || trashValue === "false" || trashValue === "0") {
    return { workspaceId, trash: false };
  }
  if (trashValue === "true" || trashValue === "1") {
    return { workspaceId, trash: true };
  }
  return null;
}

function serializeFile(row: FileMetadataRow) {
  const active = row.deleted_at === null;
  return {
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
  };
}

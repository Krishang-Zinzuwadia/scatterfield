import { ensureCanvasSchema, getCanvasBindings } from "../../../../../../db/runtime";
import { getRequestIdentity } from "../../../../_lib/identity";
import { json, unauthorized } from "../../../../_lib/responses";

const ENTITY_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;
const DESIRED_STATES = new Set(["cloud_only", "keep_local"]);
const ACTUAL_STATES = new Set([
  "cloud_only",
  "waiting",
  "downloading",
  "available",
  "paused",
  "failed",
  "removed",
]);

type RouteContext = {
  params: Promise<{ id: string; fileReferenceId: string }>;
};

type TargetRow = {
  device_id: string;
  file_reference_id: string;
  file_status: string;
  current_version_id: string | null;
  desired_state: string | null;
  actual_version_id: string | null;
  actual_state: string | null;
  bytes_downloaded: number | null;
  updated_at: number | null;
};

type AvailabilityBody = {
  desiredState?: string;
  actualState?: string;
  actualVersionId?: string | null;
  bytesDownloaded?: number;
};

export async function GET(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const { id, fileReferenceId } = await context.params;
  if (!ENTITY_ID.test(id) || !ENTITY_ID.test(fileReferenceId)) {
    return json({ error: "invalid_availability_target" }, { status: 400 });
  }

  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const target = await findOwnedTarget(DB, identity.userId, id, fileReferenceId);
  if (!target) return json({ error: "availability_target_not_found" }, { status: 404 });

  return json({ availability: serializeAvailability(target) });
}

export async function PUT(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const { id, fileReferenceId } = await context.params;
  if (!ENTITY_ID.test(id) || !ENTITY_ID.test(fileReferenceId)) {
    return json({ error: "invalid_availability_target" }, { status: 400 });
  }

  const body = await readBody(request);
  if (!body) {
    return json(
      {
        error: "invalid_availability",
        message: "Provide a valid desired state or device-reported actual state.",
      },
      { status: 400 },
    );
  }

  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const target = await findOwnedTarget(DB, identity.userId, id, fileReferenceId);
  if (!target) return json({ error: "availability_target_not_found" }, { status: 404 });

  const desiredState = body.desiredState ?? target.desired_state ?? "cloud_only";
  let actualState = body.actualState ?? target.actual_state;
  if (!actualState) {
    actualState = desiredState === "keep_local" ? "waiting" : "cloud_only";
  } else if (
    body.desiredState === "keep_local" &&
    body.actualState === undefined &&
    (actualState === "cloud_only" || actualState === "removed")
  ) {
    actualState = "waiting";
  }

  let actualVersionId = hasOwn(body, "actualVersionId")
    ? (body.actualVersionId ?? null)
    : target.actual_version_id;
  let bytesDownloaded = body.bytesDownloaded ?? target.bytes_downloaded ?? 0;

  if (actualState === "cloud_only" || actualState === "waiting" || actualState === "removed") {
    actualVersionId = null;
    bytesDownloaded = 0;
  } else if (!actualVersionId) {
    actualVersionId = target.current_version_id;
  }

  if (actualState === "available" && target.file_status !== "available") {
    return json(
      {
        error: "file_not_available",
        message: "The file cannot be marked available before its upload completes.",
      },
      { status: 409 },
    );
  }

  let versionSize: number | null = null;
  if (actualVersionId) {
    versionSize = await findOwnedVersionSize(
      DB,
      identity.userId,
      fileReferenceId,
      actualVersionId,
    );
    if (versionSize === null) {
      return json({ error: "file_version_not_found" }, { status: 404 });
    }
  }

  if (
    !Number.isSafeInteger(bytesDownloaded) ||
    bytesDownloaded < 0 ||
    (versionSize === null && bytesDownloaded !== 0) ||
    (versionSize !== null && bytesDownloaded > versionSize)
  ) {
    return json(
      {
        error: "invalid_download_progress",
        message: "Downloaded bytes must fit the selected file version.",
      },
      { status: 400 },
    );
  }
  if (actualState === "available" && versionSize !== null) {
    bytesDownloaded = versionSize;
  }

  const now = Date.now();
  await DB.prepare(
    `INSERT INTO device_file_policies
       (device_id, file_reference_id, desired_state, actual_version_id,
        actual_state, bytes_downloaded, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(device_id, file_reference_id) DO UPDATE SET
       desired_state = excluded.desired_state,
       actual_version_id = excluded.actual_version_id,
       actual_state = excluded.actual_state,
       bytes_downloaded = excluded.bytes_downloaded,
       updated_at = excluded.updated_at`,
  )
    .bind(
      id,
      fileReferenceId,
      desiredState,
      actualVersionId,
      actualState,
      bytesDownloaded,
      now,
    )
    .run();

  return json({
    availability: {
      deviceId: id,
      fileReferenceId,
      desiredState,
      actualState,
      actualVersionId,
      currentVersionId: target.current_version_id,
      bytesDownloaded,
      updatedAt: now,
    },
  });
}

async function findOwnedTarget(
  database: D1Database,
  ownerId: string,
  deviceId: string,
  fileReferenceId: string,
): Promise<TargetRow | null> {
  return database
    .prepare(
      `SELECT d.id AS device_id, fr.id AS file_reference_id,
              fr.status AS file_status, fr.current_version_id,
              p.desired_state, p.actual_version_id, p.actual_state,
              p.bytes_downloaded, p.updated_at
       FROM devices d
       JOIN file_references fr ON fr.owner_id = d.owner_id
       LEFT JOIN device_file_policies p
         ON p.device_id = d.id AND p.file_reference_id = fr.id
       WHERE d.id = ? AND d.owner_id = ?
         AND fr.id = ? AND fr.owner_id = ? AND fr.deleted_at IS NULL`,
    )
    .bind(deviceId, ownerId, fileReferenceId, ownerId)
    .first<TargetRow>();
}

async function findOwnedVersionSize(
  database: D1Database,
  ownerId: string,
  fileReferenceId: string,
  versionId: string,
): Promise<number | null> {
  const row = await database
    .prepare(
      `SELECT fv.size
       FROM file_versions fv
       JOIN file_references fr ON fr.id = fv.file_reference_id
       WHERE fv.id = ? AND fv.file_reference_id = ?
         AND fr.owner_id = ? AND fr.deleted_at IS NULL`,
    )
    .bind(versionId, fileReferenceId, ownerId)
    .first<{ size: number }>();
  return row?.size ?? null;
}

function serializeAvailability(row: TargetRow) {
  return {
    deviceId: row.device_id,
    fileReferenceId: row.file_reference_id,
    desiredState: row.desired_state ?? "cloud_only",
    actualState: row.actual_state ?? "cloud_only",
    actualVersionId: row.actual_version_id,
    currentVersionId: row.current_version_id,
    bytesDownloaded: row.bytes_downloaded ?? 0,
    updatedAt: row.updated_at,
  };
}

async function readBody(request: Request): Promise<AvailabilityBody | null> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return null;
  }
  if (!isRecord(value)) return null;
  const allowed = new Set([
    "desiredState",
    "actualState",
    "actualVersionId",
    "bytesDownloaded",
  ]);
  const keys = Object.keys(value);
  if (keys.length === 0 || keys.some((key) => !allowed.has(key))) return null;
  if (
    (hasOwn(value, "desiredState") &&
      (typeof value.desiredState !== "string" ||
        !DESIRED_STATES.has(value.desiredState))) ||
    (hasOwn(value, "actualState") &&
      (typeof value.actualState !== "string" ||
        !ACTUAL_STATES.has(value.actualState))) ||
    (hasOwn(value, "actualVersionId") &&
      value.actualVersionId !== null &&
      (typeof value.actualVersionId !== "string" ||
        !ENTITY_ID.test(value.actualVersionId))) ||
    (hasOwn(value, "bytesDownloaded") &&
      (typeof value.bytesDownloaded !== "number" ||
        !Number.isSafeInteger(value.bytesDownloaded) ||
        value.bytesDownloaded < 0))
  ) {
    return null;
  }

  return {
    ...(typeof value.desiredState === "string"
      ? { desiredState: value.desiredState }
      : {}),
    ...(typeof value.actualState === "string"
      ? { actualState: value.actualState }
      : {}),
    ...(hasOwn(value, "actualVersionId")
      ? { actualVersionId: value.actualVersionId as string | null }
      : {}),
    ...(typeof value.bytesDownloaded === "number"
      ? { bytesDownloaded: value.bytesDownloaded }
      : {}),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasOwn(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

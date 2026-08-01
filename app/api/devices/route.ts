import { ensureCanvasSchema, getCanvasBindings } from "../../../db/runtime";
import { getRequestIdentity } from "../_lib/identity";
import { identityPayload, json, unauthorized } from "../_lib/responses";

const DEVICE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;
const PLATFORMS = new Set(["windows", "macos", "linux", "ios", "android", "web"]);
const STATUSES = new Set(["online", "offline", "syncing", "error"]);
const MAX_STORAGE_BYTES = Number.MAX_SAFE_INTEGER;

type DeviceRow = {
  id: string;
  name: string;
  platform: string;
  trusted: number;
  status: string;
  last_active_at: number;
  local_storage_limit: number | null;
  created_at: number;
};

type DeviceBody = {
  id: string;
  name: string;
  platform: string;
  status: string;
  localStorageLimit?: number | null;
};

export async function GET(request: Request): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();

  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const result = await DB.prepare(
    `SELECT id, name, platform, trusted, status, last_active_at,
            local_storage_limit, created_at
     FROM devices
     WHERE owner_id = ?
     ORDER BY last_active_at DESC, created_at DESC`,
  )
    .bind(identity.userId)
    .all<DeviceRow>();

  return json({
    user: identityPayload(identity),
    devices: (result.results ?? []).map(serializeDevice),
  });
}

export async function POST(request: Request): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();

  const body = await readDeviceBody(request);
  if (!body) {
    return json(
      {
        error: "invalid_device",
        message: "A valid device id, name, platform, status, and storage limit are required.",
      },
      { status: 400 },
    );
  }

  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const existing = await findDevice(DB, identity.userId, body.id);
  const now = Date.now();
  const result = await DB.prepare(
    `INSERT INTO devices
       (id, owner_id, name, platform, trusted, status, last_active_at,
        local_storage_limit, created_at)
     VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       platform = excluded.platform,
       status = excluded.status,
       last_active_at = excluded.last_active_at,
       local_storage_limit = COALESCE(excluded.local_storage_limit, devices.local_storage_limit)
     WHERE devices.owner_id = excluded.owner_id`,
  )
    .bind(
      body.id,
      identity.userId,
      body.name,
      body.platform,
      body.status,
      now,
      body.localStorageLimit ?? null,
      now,
    )
    .run();

  if (!result.meta.changes) {
    return json(
      {
        error: "device_id_unavailable",
        message: "This device identifier cannot be registered.",
      },
      { status: 409 },
    );
  }

  const device = await findDevice(DB, identity.userId, body.id);
  if (!device) {
    return json({ error: "device_registration_failed" }, { status: 500 });
  }

  return json(
    { device: serializeDevice(device), heartbeat: Boolean(existing) },
    { status: existing ? 200 : 201 },
  );
}

async function findDevice(
  database: D1Database,
  ownerId: string,
  id: string,
): Promise<DeviceRow | null> {
  return database
    .prepare(
      `SELECT id, name, platform, trusted, status, last_active_at,
              local_storage_limit, created_at
       FROM devices
       WHERE id = ? AND owner_id = ?`,
    )
    .bind(id, ownerId)
    .first<DeviceRow>();
}

function serializeDevice(row: DeviceRow) {
  return {
    id: row.id,
    name: row.name,
    platform: row.platform,
    trusted: Boolean(row.trusted),
    status: row.status,
    lastActiveAt: row.last_active_at,
    localStorageLimit: row.local_storage_limit,
    createdAt: row.created_at,
  };
}

async function readDeviceBody(request: Request): Promise<DeviceBody | null> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return null;
  }
  if (!isRecord(value)) return null;
  if (
    !hasOnlyKeys(value, ["id", "name", "platform", "status", "localStorageLimit"]) ||
    typeof value.id !== "string" ||
    !DEVICE_ID.test(value.id) ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    value.name.trim().length > 80 ||
    typeof value.platform !== "string" ||
    !PLATFORMS.has(value.platform) ||
    (value.status !== undefined &&
      (typeof value.status !== "string" || !STATUSES.has(value.status))) ||
    !isOptionalStorageLimit(value.localStorageLimit)
  ) {
    return null;
  }

  return {
    id: value.id,
    name: value.name.trim(),
    platform: value.platform,
    status: typeof value.status === "string" ? value.status : "online",
    localStorageLimit: value.localStorageLimit as number | null | undefined,
  };
}

function isOptionalStorageLimit(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === "number" &&
      Number.isSafeInteger(value) &&
      value >= 0 &&
      value <= MAX_STORAGE_BYTES)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: string[]): boolean {
  const keys = new Set(allowed);
  return Object.keys(value).every((key) => keys.has(key));
}

import { ensureCanvasSchema, getCanvasBindings } from "../../../../db/runtime";
import { getRequestIdentity } from "../../_lib/identity";
import { json, unauthorized } from "../../_lib/responses";

const DEVICE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;
const STATUSES = new Set(["online", "offline", "syncing", "error"]);

type RouteContext = { params: Promise<{ id: string }> };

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

type DevicePatch = {
  name?: string;
  trusted?: boolean;
  status?: string;
  localStorageLimit?: number | null;
};

export async function PATCH(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const { id } = await context.params;
  if (!DEVICE_ID.test(id)) {
    return json({ error: "invalid_device_id" }, { status: 400 });
  }

  const patch = await readPatch(request);
  if (!patch) {
    return json(
      {
        error: "invalid_device_update",
        message: "Provide a valid name, trusted flag, status, or local storage limit.",
      },
      { status: 400 },
    );
  }

  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const current = await findDevice(DB, identity.userId, id);
  if (!current) return json({ error: "device_not_found" }, { status: 404 });

  const next = {
    name: patch.name ?? current.name,
    trusted: patch.trusted ?? Boolean(current.trusted),
    status: patch.status ?? current.status,
    localStorageLimit: hasOwn(patch, "localStorageLimit")
      ? (patch.localStorageLimit ?? null)
      : current.local_storage_limit,
  };
  const now = Date.now();
  const result = await DB.prepare(
    `UPDATE devices
     SET name = ?, trusted = ?, status = ?, last_active_at = ?,
         local_storage_limit = ?
     WHERE id = ? AND owner_id = ?`,
  )
    .bind(
      next.name,
      next.trusted ? 1 : 0,
      next.status,
      now,
      next.localStorageLimit,
      id,
      identity.userId,
    )
    .run();
  if (!result.meta.changes) {
    return json({ error: "device_not_found" }, { status: 404 });
  }

  return json({
    device: serializeDevice({
      ...current,
      name: next.name,
      trusted: next.trusted ? 1 : 0,
      status: next.status,
      last_active_at: now,
      local_storage_limit: next.localStorageLimit,
    }),
  });
}

export async function DELETE(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const { id } = await context.params;
  if (!DEVICE_ID.test(id)) {
    return json({ error: "invalid_device_id" }, { status: 400 });
  }

  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const results = await DB.batch([
    DB.prepare(
      `DELETE FROM device_file_policies
       WHERE device_id IN (
         SELECT id FROM devices WHERE id = ? AND owner_id = ?
       )`,
    ).bind(id, identity.userId),
    DB.prepare("DELETE FROM devices WHERE id = ? AND owner_id = ?").bind(
      id,
      identity.userId,
    ),
  ]);

  if (!results[1]?.meta.changes) {
    return json({ error: "device_not_found" }, { status: 404 });
  }
  return new Response(null, { status: 204 });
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

async function readPatch(request: Request): Promise<DevicePatch | null> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return null;
  }
  if (!isRecord(value)) return null;
  const allowed = new Set(["name", "trusted", "status", "localStorageLimit"]);
  const keys = Object.keys(value);
  if (keys.length === 0 || keys.some((key) => !allowed.has(key))) return null;

  if (
    (hasOwn(value, "name") &&
      (typeof value.name !== "string" ||
        !value.name.trim() ||
        value.name.trim().length > 80)) ||
    (hasOwn(value, "trusted") && typeof value.trusted !== "boolean") ||
    (hasOwn(value, "status") &&
      (typeof value.status !== "string" || !STATUSES.has(value.status))) ||
    (hasOwn(value, "localStorageLimit") &&
      value.localStorageLimit !== null &&
      (typeof value.localStorageLimit !== "number" ||
        !Number.isSafeInteger(value.localStorageLimit) ||
        value.localStorageLimit < 0))
  ) {
    return null;
  }

  return {
    ...(typeof value.name === "string" ? { name: value.name.trim() } : {}),
    ...(typeof value.trusted === "boolean" ? { trusted: value.trusted } : {}),
    ...(typeof value.status === "string" ? { status: value.status } : {}),
    ...(hasOwn(value, "localStorageLimit")
      ? { localStorageLimit: value.localStorageLimit as number | null }
      : {}),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasOwn(value: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

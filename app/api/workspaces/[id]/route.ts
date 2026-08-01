import { ensureCanvasSchema, getCanvasBindings } from "../../../../db/runtime";
import { getRequestIdentity } from "../../_lib/identity";
import { json, unauthorized } from "../../_lib/responses";

type RouteContext = { params: Promise<{ id: string }> };
type WorkspaceRow = {
  id: string;
  name: string;
  snapshot: string;
  version: number;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
};

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const { id } = await context.params;
  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const row = await findWorkspace(DB, identity.userId, id);
  if (!row || row.deleted_at !== null) return json({ error: "not_found" }, { status: 404 });
  return json({ workspace: serializeWorkspace(row) });
}

export async function PUT(request: Request, context: RouteContext): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const { id } = await context.params;
  const body = await readUpdate(request);
  if (!body) return json({ error: "invalid_update" }, { status: 400 });

  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const current = await findWorkspace(DB, identity.userId, id);
  if (!current || current.deleted_at !== null) return json({ error: "not_found" }, { status: 404 });
  if (body.expectedVersion !== current.version) {
    return json(
      { error: "version_conflict", workspace: serializeWorkspace(current) },
      { status: 409 },
    );
  }

  const nextVersion = current.version + 1;
  const now = Date.now();
  const operationId = request.headers.get("x-canvas-operation-id") ?? crypto.randomUUID();
  await DB.batch([
    DB.prepare(
      `UPDATE workspaces
       SET name = ?, snapshot = ?, version = ?, updated_at = ?
       WHERE id = ? AND owner_id = ? AND version = ? AND deleted_at IS NULL`,
    ).bind(body.name, JSON.stringify(body.snapshot), nextVersion, now, id, identity.userId, current.version),
    DB.prepare(
      `INSERT OR IGNORE INTO sync_operations
       (operation_id, owner_id, workspace_id, device_id, operation_type, payload, schema_version, base_version, created_at)
       VALUES (?, ?, ?, ?, 'workspace_snapshot', ?, 1, ?, ?)`,
    ).bind(
      operationId,
      identity.userId,
      id,
      request.headers.get("x-canvas-device-id"),
      JSON.stringify({ name: body.name, version: nextVersion }),
      current.version,
      now,
    ),
  ]);

  return json({
    workspace: {
      id,
      name: body.name,
      snapshot: body.snapshot,
      version: nextVersion,
      createdAt: current.created_at,
      updatedAt: now,
    },
  });
}

export async function DELETE(request: Request, context: RouteContext): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const { id } = await context.params;
  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const now = Date.now();
  const result = await DB.prepare(
    `UPDATE workspaces SET deleted_at = ?, updated_at = ?
     WHERE id = ? AND owner_id = ? AND deleted_at IS NULL`,
  )
    .bind(now, now, id, identity.userId)
    .run();
  if (!result.meta.changes) return json({ error: "not_found" }, { status: 404 });
  return new Response(null, { status: 204 });
}

async function findWorkspace(database: D1Database, ownerId: string, id: string): Promise<WorkspaceRow | null> {
  return database
    .prepare(
      `SELECT id, name, snapshot, version, created_at, updated_at, deleted_at
       FROM workspaces WHERE id = ? AND owner_id = ?`,
    )
    .bind(id, ownerId)
    .first<WorkspaceRow>();
}

function serializeWorkspace(row: WorkspaceRow) {
  return {
    id: row.id,
    name: row.name,
    snapshot: safeParse(row.snapshot),
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function safeParse(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

async function readUpdate(request: Request): Promise<{ name: string; snapshot: unknown; expectedVersion: number } | null> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const body = value as { name?: unknown; snapshot?: unknown; expectedVersion?: unknown };
  if (
    typeof body.name !== "string" ||
    !body.name.trim() ||
    body.snapshot === undefined ||
    typeof body.expectedVersion !== "number" ||
    !Number.isInteger(body.expectedVersion)
  ) {
    return null;
  }
  return { name: body.name.trim().slice(0, 120), snapshot: body.snapshot, expectedVersion: body.expectedVersion };
}

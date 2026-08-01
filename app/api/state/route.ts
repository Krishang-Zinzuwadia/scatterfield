import { ensureCanvasSchema, getCanvasBindings } from "../../../db/runtime";
import { getRequestIdentity } from "../_lib/identity";
import { json, unauthorized } from "../_lib/responses";

const MAX_SNAPSHOT_BYTES = 5 * 1024 * 1024;

type AccountStateRow = {
  owner_id: string;
  snapshot: string;
  version: number;
  created_at: number;
  updated_at: number;
};

export async function GET(request: Request): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();

  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const row = await findAccountState(DB, identity.userId);
  if (!row) {
    return new Response(null, {
      status: 204,
      headers: { "cache-control": "no-store" },
    });
  }
  return json({ state: serialize(row) });
}

export async function PUT(request: Request): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const body = await readUpdate(request);
  if (!body) {
    return json(
      {
        error: "invalid_state",
        message: "The local workspace snapshot could not be synchronized.",
      },
      { status: 400 },
    );
  }

  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const current = await findAccountState(DB, identity.userId);
  const operationId = request.headers.get("x-canvas-operation-id") ?? crypto.randomUUID();
  const duplicateOperation = await DB.prepare(
    `SELECT operation_id FROM sync_operations
     WHERE operation_id = ? AND owner_id = ?`,
  )
    .bind(operationId, identity.userId)
    .first<{ operation_id: string }>();
  if (duplicateOperation && current) {
    return json({ state: serialize(current), duplicate: true });
  }
  if ((current?.version ?? 0) !== body.expectedVersion) {
    return json(
      {
        error: "version_conflict",
        state: current ? serialize(current) : null,
      },
      { status: 409 },
    );
  }

  const now = Date.now();
  const nextVersion = body.expectedVersion + 1;
  const snapshot = JSON.stringify(body.snapshot);
  const deviceId = request.headers.get("x-canvas-device-id");

  if (!current) {
    await DB.batch([
      DB.prepare(
        `INSERT INTO account_states (owner_id, snapshot, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
      ).bind(identity.userId, snapshot, nextVersion, now, now),
      operationStatement(
        DB,
        operationId,
        identity.userId,
        body.activeWorkspaceId,
        deviceId,
        body.expectedVersion,
        nextVersion,
        now,
      ),
    ]);
  } else {
    const result = await DB.prepare(
      `UPDATE account_states
       SET snapshot = ?, version = ?, updated_at = ?
       WHERE owner_id = ? AND version = ?`,
    )
      .bind(snapshot, nextVersion, now, identity.userId, body.expectedVersion)
      .run();
    if (!result.meta.changes) {
      const latest = await findAccountState(DB, identity.userId);
      return json(
        {
          error: "version_conflict",
          state: latest ? serialize(latest) : null,
        },
        { status: 409 },
      );
    }
    await operationStatement(
      DB,
      operationId,
      identity.userId,
      body.activeWorkspaceId,
      deviceId,
      body.expectedVersion,
      nextVersion,
      now,
    ).run();
  }

  return json({
    state: {
      snapshot: body.snapshot,
      version: nextVersion,
      createdAt: current?.created_at ?? now,
      updatedAt: now,
    },
  });
}

function operationStatement(
  database: D1Database,
  operationId: string,
  ownerId: string,
  workspaceId: string,
  deviceId: string | null,
  baseVersion: number,
  version: number,
  createdAt: number,
): D1PreparedStatement {
  return database
    .prepare(
      `INSERT OR IGNORE INTO sync_operations
       (operation_id, owner_id, workspace_id, device_id, operation_type, payload, schema_version, base_version, created_at)
       VALUES (?, ?, ?, ?, 'account_snapshot', ?, 1, ?, ?)`,
    )
    .bind(
      operationId,
      ownerId,
      workspaceId,
      deviceId,
      JSON.stringify({ version }),
      baseVersion,
      createdAt,
    );
}

async function findAccountState(
  database: D1Database,
  ownerId: string,
): Promise<AccountStateRow | null> {
  return database
    .prepare(
      `SELECT owner_id, snapshot, version, created_at, updated_at
       FROM account_states WHERE owner_id = ?`,
    )
    .bind(ownerId)
    .first<AccountStateRow>();
}

function serialize(row: AccountStateRow) {
  return {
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

async function readUpdate(
  request: Request,
): Promise<
  | {
      snapshot: unknown;
      expectedVersion: number;
      activeWorkspaceId: string;
    }
  | null
> {
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_SNAPSHOT_BYTES) return null;

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return null;
  }
  if (!raw || new TextEncoder().encode(raw).byteLength > MAX_SNAPSHOT_BYTES) return null;

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const body = value as { snapshot?: unknown; expectedVersion?: unknown };
  if (
    !body.snapshot ||
    typeof body.snapshot !== "object" ||
    typeof body.expectedVersion !== "number" ||
    !Number.isInteger(body.expectedVersion) ||
    body.expectedVersion < 0
  ) {
    return null;
  }
  const snapshot = body.snapshot as {
    schemaVersion?: unknown;
    activeWorkspaceId?: unknown;
  };
  if (
    snapshot.schemaVersion !== 1 ||
    typeof snapshot.activeWorkspaceId !== "string" ||
    !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(snapshot.activeWorkspaceId)
  ) {
    return null;
  }
  return {
    snapshot: body.snapshot,
    expectedVersion: body.expectedVersion,
    activeWorkspaceId: snapshot.activeWorkspaceId,
  };
}

import { ensureCanvasSchema, getCanvasBindings } from "../../../db/runtime";
import { getRequestIdentity } from "../_lib/identity";
import { identityPayload, json, unauthorized } from "../_lib/responses";

type WorkspaceRow = {
  id: string;
  name: string;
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
  const result = await DB.prepare(
    `SELECT id, name, snapshot, version, created_at, updated_at
     FROM workspaces
     WHERE owner_id = ? AND deleted_at IS NULL
     ORDER BY updated_at DESC`,
  )
    .bind(identity.userId)
    .all<WorkspaceRow>();

  return json({
    user: identityPayload(identity),
    workspaces: (result.results ?? []).map(serializeWorkspace),
  });
}

export async function POST(request: Request): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();

  const body = await readWorkspaceBody(request);
  if (!body) {
    return json({ error: "invalid_workspace", message: "A workspace name and snapshot are required." }, { status: 400 });
  }

  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const now = Date.now();
  const id = body.id ?? crypto.randomUUID();
  await DB.prepare(
    `INSERT INTO workspaces (id, owner_id, name, snapshot, version, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)`,
  )
    .bind(id, identity.userId, body.name, JSON.stringify(body.snapshot), now, now)
    .run();

  return json(
    {
      workspace: {
        id,
        name: body.name,
        snapshot: body.snapshot,
        version: 1,
        createdAt: now,
        updatedAt: now,
      },
    },
    { status: 201 },
  );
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

async function readWorkspaceBody(request: Request): Promise<{ id?: string; name: string; snapshot: unknown } | null> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const candidate = value as { id?: unknown; name?: unknown; snapshot?: unknown };
  if (
    (candidate.id !== undefined &&
      (typeof candidate.id !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(candidate.id))) ||
    typeof candidate.name !== "string" ||
    !candidate.name.trim() ||
    candidate.snapshot === undefined
  ) {
    return null;
  }
  return {
    id: typeof candidate.id === "string" ? candidate.id : undefined,
    name: candidate.name.trim().slice(0, 120),
    snapshot: candidate.snapshot,
  };
}

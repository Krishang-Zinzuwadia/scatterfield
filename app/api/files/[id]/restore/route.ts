import { ensureCanvasSchema, getCanvasBindings } from "../../../../../db/runtime";
import { getRequestIdentity } from "../../../_lib/identity";
import { json, unauthorized } from "../../../_lib/responses";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  const { id } = await context.params;
  const { DB } = getCanvasBindings();
  await ensureCanvasSchema(DB);
  const now = Date.now();
  const result = await DB.prepare(
    `UPDATE file_references SET deleted_at = NULL, updated_at = ?
     WHERE id = ? AND owner_id = ? AND deleted_at IS NOT NULL`,
  )
    .bind(now, id, identity.userId)
    .run();
  if (!result.meta.changes) return json({ error: "file_not_found" }, { status: 404 });
  return json({ restored: true, id, updatedAt: now });
}

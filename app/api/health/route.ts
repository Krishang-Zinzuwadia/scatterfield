import { getCanvasBindings, ensureCanvasSchema } from "../../../db/runtime";
import { json } from "../_lib/responses";

export async function GET(): Promise<Response> {
  try {
    const { DB, FILES } = getCanvasBindings();
    await ensureCanvasSchema(DB);
    await FILES.head("__canvas_healthcheck__");
    return json({ status: "ok", database: "ready", storage: "ready" });
  } catch (error) {
    return json(
      {
        status: "degraded",
        message: error instanceof Error ? error.message : "Scatterfield services are unavailable.",
      },
      { status: 503 },
    );
  }
}

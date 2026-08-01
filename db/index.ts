import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";
import { getCanvasBindings } from "./runtime";

export function getDb() {
  return drizzle(getCanvasBindings().DB, { schema });
}

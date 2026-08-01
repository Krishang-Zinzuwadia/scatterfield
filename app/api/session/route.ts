import { getRequestIdentity } from "../_lib/identity";
import { identityPayload, json, unauthorized } from "../_lib/responses";

export async function GET(request: Request): Promise<Response> {
  const identity = getRequestIdentity(request);
  if (!identity) return unauthorized();
  return json({ user: identityPayload(identity) });
}

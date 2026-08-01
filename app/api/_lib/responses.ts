import type { CanvasIdentity } from "./identity";

export function json(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "no-store");
  return new Response(JSON.stringify(data), { ...init, headers });
}

export function unauthorized(): Response {
  return json(
    {
      error: "authentication_required",
      message: "Sign in to access your synchronized workspaces.",
      signInPath: "/signin-with-chatgpt?return_to=%2F",
    },
    { status: 401 },
  );
}

export function identityPayload(identity: CanvasIdentity) {
  return {
    id: identity.userId,
    email: identity.email,
    displayName: identity.displayName,
    localPreview: identity.localPreview,
  };
}

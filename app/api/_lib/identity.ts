export type CanvasIdentity = {
  userId: string;
  email: string;
  displayName: string;
  localPreview: boolean;
};

export function getRequestIdentity(request: Request): CanvasIdentity | null {
  const userId = request.headers.get("oai-authenticated-user-id");
  const email = request.headers.get("oai-authenticated-user-email");
  const fullName = decodeFullName(request);

  if (userId && email) {
    return {
      userId,
      email,
      displayName: fullName ?? email,
      localPreview: false,
    };
  }

  const hostname = new URL(request.url).hostname;
  if (hostname === "localhost" || hostname === "127.0.0.1") {
    return {
      userId: "local-preview-user",
      email: "preview@canvas.local",
      displayName: "Local preview",
      localPreview: true,
    };
  }

  return null;
}

function decodeFullName(request: Request): string | null {
  const encoded = request.headers.get("oai-authenticated-user-full-name");
  const encoding = request.headers.get("oai-authenticated-user-full-name-encoding");
  if (!encoded || encoding !== "percent-encoded-utf-8") return null;
  try {
    return decodeURIComponent(encoded);
  } catch {
    return null;
  }
}

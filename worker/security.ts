const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Browser mutations must originate from this deployment. Requests without an
 * Origin header remain valid so installed and native clients can use the API.
 */
export function isCrossSiteMutation(request: Request): boolean {
  if (!MUTATING_METHODS.has(request.method.toUpperCase())) return false;

  const fetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (fetchSite === "cross-site") return true;

  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    return new URL(origin).origin !== new URL(request.url).origin;
  } catch {
    return true;
  }
}

export function secureResponse(response: Response, requestUrl: URL): Response {
  const secured = new Response(response.body, response);
  secured.headers.set("x-content-type-options", "nosniff");
  // Passive file previews are intentionally embedded by the Canvas UI. Keep
  // them same-origin-only; every other response remains non-frameable.
  secured.headers.set(
    "x-frame-options",
    /^\/api\/files\/[^/]+\/preview$/.test(requestUrl.pathname) ? "SAMEORIGIN" : "DENY",
  );
  secured.headers.set("referrer-policy", "strict-origin-when-cross-origin");
  secured.headers.set(
    "permissions-policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  );

  if (requestUrl.protocol === "https:") {
    secured.headers.set(
      "strict-transport-security",
      "max-age=31536000; includeSubDomains",
    );
  }

  return secured;
}

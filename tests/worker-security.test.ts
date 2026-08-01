import { describe, expect, it } from "vitest";
import { isCrossSiteMutation, secureResponse } from "../worker/security";

describe("worker request security", () => {
  it("blocks browser mutations from a different origin", () => {
    const request = new Request("https://canvas.example/api/state", {
      method: "PUT",
      headers: {
        origin: "https://attacker.example",
        "sec-fetch-site": "cross-site",
      },
    });

    expect(isCrossSiteMutation(request)).toBe(true);
  });

  it("allows same-origin and native mutations", () => {
    const browserRequest = new Request("https://canvas.example/api/state", {
      method: "PUT",
      headers: { origin: "https://canvas.example" },
    });
    const nativeRequest = new Request("https://canvas.example/api/state", {
      method: "PUT",
    });

    expect(isCrossSiteMutation(browserRequest)).toBe(false);
    expect(isCrossSiteMutation(nativeRequest)).toBe(false);
  });

  it("does not apply mutation checks to reads", () => {
    const request = new Request("https://canvas.example/api/state", {
      headers: { origin: "https://attacker.example", "sec-fetch-site": "cross-site" },
    });

    expect(isCrossSiteMutation(request)).toBe(false);
  });

  it("adds browser hardening headers without replacing the response", async () => {
    const response = secureResponse(
      new Response("canvas", { status: 201, headers: { "x-canvas": "kept" } }),
      new URL("https://canvas.example/"),
    );

    expect(response.status).toBe(201);
    expect(response.headers.get("x-canvas")).toBe("kept");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("strict-transport-security")).toContain("max-age=31536000");
    expect(await response.text()).toBe("canvas");
  });

  it("allows passive file previews to render only in same-origin frames", () => {
    const response = secureResponse(
      new Response("preview"),
      new URL("https://canvas.example/api/files/file-1/preview"),
    );

    expect(response.headers.get("x-frame-options")).toBe("SAMEORIGIN");
  });
});

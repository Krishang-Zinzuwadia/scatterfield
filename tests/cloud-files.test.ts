import { describe, expect, it } from "vitest";
import {
  CloudFilesError,
  createCloudFilesClient,
  type CloudFilesFetch,
} from "../app/canvas/cloud-files";

describe("cloud files browser client", () => {
  it("lists owner-scoped files and applies search locally", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    const fetch: CloudFilesFetch = async (input, init) => {
      requests.push({ url: String(input), init });
      return jsonResponse({
        filters: { workspaceId: "workspace/a", trash: false },
        files: [
          fileFixture({ id: "file-report", displayName: "Release Report.pdf" }),
          fileFixture({ id: "file-image", displayName: "cover.png", mimeType: "image/png" }),
        ],
      });
    };
    const client = createCloudFilesClient({
      baseUrl: "https://canvas.example/",
      fetch,
    });

    const result = await client.searchFiles("  REPORT ", {
      workspaceId: "workspace/a",
      trash: false,
    });

    expect(result.files.map((file) => file.id)).toEqual(["file-report"]);
    expect(requests[0].url).toBe(
      "https://canvas.example/api/files?workspaceId=workspace%2Fa&trash=false",
    );
    expect(requests[0].init).toMatchObject({
      method: "GET",
      credentials: "same-origin",
    });
    expect(new Headers(requests[0].init?.headers).get("accept")).toBe(
      "application/json",
    );
  });

  it("loads file metadata with encoded path ids", async () => {
    const urls: string[] = [];
    const client = createCloudFilesClient({
      fetch: async (input) => {
        urls.push(String(input));
        return jsonResponse({ file: fileFixture({ id: "file/one" }) });
      },
    });

    const file = await client.getFileMetadata("file/one");

    expect(file.id).toBe("file/one");
    expect(urls).toEqual(["/api/files/file%2Fone/metadata"]);
  });

  it("lists versions and restores a selected historical version", async () => {
    const requests: Array<{ url: string; method?: string }> = [];
    const responses = [
      jsonResponse({
        versions: [
          {
            id: "version-2",
            contentHash: "hash-2",
            size: 22,
            mimeType: "text/plain",
            createdByDeviceId: "device-1",
            createdAt: 2,
            current: true,
          },
          {
            id: "version-1",
            contentHash: "hash-1",
            size: 11,
            mimeType: "text/plain",
            createdByDeviceId: null,
            createdAt: 1,
            current: false,
          },
        ],
      }),
      jsonResponse({
        restored: true,
        fileId: "file-1",
        workspaceId: "workspace-1",
        versionId: "version-1",
        updatedAt: 3,
      }),
    ];
    const client = createCloudFilesClient({
      fetch: async (input, init) => {
        requests.push({ url: String(input), method: init?.method });
        return responses.shift()!;
      },
    });

    const versions = await client.listFileVersions("file-1");
    const restored = await client.restoreFileVersion("file-1", "version-1");

    expect(versions).toHaveLength(2);
    expect(versions[0]).toMatchObject({ id: "version-2", current: true });
    expect(restored).toMatchObject({ versionId: "version-1", restored: true });
    expect(requests).toEqual([
      { url: "/api/files/file-1/versions", method: "GET" },
      {
        url: "/api/files/file-1/versions/version-1/restore",
        method: "POST",
      },
    ]);
  });

  it("soft-deletes and restores files through their recovery endpoints", async () => {
    const requests: Array<{ url: string; method?: string }> = [];
    const responses = [
      new Response(null, { status: 204 }),
      jsonResponse({ restored: true, id: "file-1", updatedAt: 4 }),
    ];
    const client = createCloudFilesClient({
      fetch: async (input, init) => {
        requests.push({ url: String(input), method: init?.method });
        return responses.shift()!;
      },
    });

    await client.softDeleteFile("file-1");
    await expect(client.restoreFile("file-1")).resolves.toEqual({
      restored: true,
      id: "file-1",
      updatedAt: 4,
    });
    expect(requests).toEqual([
      { url: "/api/files/file-1", method: "DELETE" },
      { url: "/api/files/file-1/restore", method: "POST" },
    ]);
  });

  it("translates domain availability states when reading and updating device policy", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    const responses = [
      jsonResponse({
        availability: policyFixture({
          desiredState: "cloud_only",
          actualState: "cloud_only",
        }),
      }),
      jsonResponse({
        availability: policyFixture({
          desiredState: "keep_local",
          actualState: "downloading",
          actualVersionId: "version-1",
          bytesDownloaded: 12,
          updatedAt: 5,
        }),
      }),
    ];
    const client = createCloudFilesClient({
      fetch: async (input, init) => {
        requests.push({ url: String(input), init });
        return responses.shift()!;
      },
    });

    const initial = await client.getDeviceFilePolicy("device-1", "file-1");
    const updated = await client.updateDeviceFilePolicy("device-1", "file-1", {
      desiredState: "keep-local",
      actualState: "downloading",
      actualVersionId: "version-1",
      bytesDownloaded: 12,
    });

    expect(initial).toMatchObject({
      desiredState: "cloud-only",
      actualState: "cloud-only",
    });
    expect(updated).toMatchObject({
      desiredState: "keep-local",
      actualState: "downloading",
    });
    expect(JSON.parse(String(requests[1].init?.body))).toEqual({
      desiredState: "keep_local",
      actualState: "downloading",
      actualVersionId: "version-1",
      bytesDownloaded: 12,
    });
    expect(new Headers(requests[1].init?.headers).get("content-type")).toBe(
      "application/json",
    );
  });

  it("lists actionable file requests for a device", async () => {
    const client = createCloudFilesClient({
      fetch: async (input) => {
        expect(String(input)).toBe("/api/devices/device-1/files");
        return jsonResponse({
          deviceId: "device-1",
          requests: [
            {
              ...policyFixture({
                desiredState: "keep_local",
                actualState: "waiting",
                updatedAt: 8,
              }),
              file: {
                id: "file-1",
                workspaceId: "workspace-1",
                displayName: "file.txt",
                currentVersionId: "version-1",
                contentHash: "sha256-file",
                size: 12,
                mimeType: "text/plain",
                downloadUrl: "/api/files/file-1",
              },
            },
          ],
        });
      },
    });

    await expect(client.listDeviceFileRequests("device-1")).resolves.toEqual([
      expect.objectContaining({
        desiredState: "keep-local",
        actualState: "waiting",
        file: expect.objectContaining({ displayName: "file.txt", size: 12 }),
      }),
    ]);
  });

  it("rejects empty policy updates before making a request", async () => {
    let called = false;
    const client = createCloudFilesClient({
      fetch: async () => {
        called = true;
        return jsonResponse({});
      },
    });

    await expect(
      client.updateDeviceFilePolicy("device-1", "file-1", {}),
    ).rejects.toMatchObject({
      name: "CloudFilesError",
      code: "invalid_policy_update",
      status: null,
      retryable: false,
    });
    expect(called).toBe(false);
  });

  it("turns HTTP, non-JSON, and network failures into safe user-facing errors", async () => {
    const serverErrorClient = createCloudFilesClient({
      fetch: async () =>
        new Response("<h1>private proxy failure</h1>", {
          status: 502,
          headers: { "content-type": "text/html" },
        }),
    });
    const authErrorClient = createCloudFilesClient({
      fetch: async () =>
        jsonResponse(
          {
            error: "authentication_required",
            message: "private internal detail",
          },
          401,
        ),
    });
    const malformedSuccessClient = createCloudFilesClient({
      fetch: async () =>
        new Response("not json", {
          status: 200,
          headers: { "content-type": "text/plain" },
        }),
    });
    const networkClient = createCloudFilesClient({
      fetch: async () => {
        throw new Error("secret upstream hostname");
      },
    });

    const serverError = await captureError(() => serverErrorClient.listFiles());
    expect(serverError).toMatchObject({
      code: "http_error",
      status: 502,
      retryable: true,
      message: "File sync is temporarily unavailable. Please try again.",
    });
    expect(serverError.message).not.toContain("private proxy");

    await expect(authErrorClient.listFiles()).rejects.toMatchObject({
      code: "authentication_required",
      status: 401,
      message: "Sign in to access your synchronized files.",
    });
    await expect(malformedSuccessClient.listFiles()).rejects.toMatchObject({
      code: "invalid_response",
      status: 200,
      message: "Scatterfield returned an unexpected response. Please try again.",
    });
    const networkError = await captureError(() => networkClient.listFiles());
    expect(networkError).toMatchObject({
      code: "network_error",
      status: null,
      retryable: true,
    });
    expect(networkError.message).not.toContain("secret upstream");
  });
});

function fileFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: "file-1",
    workspaceId: "workspace-1",
    displayName: "file.txt",
    status: "available",
    currentVersionId: "version-1",
    contentHash: "sha256-file",
    size: 12,
    mimeType: "text/plain",
    createdByDeviceId: "device-1",
    versionCreatedAt: 2,
    createdAt: 1,
    updatedAt: 2,
    deletedAt: null,
    downloadUrl: "/api/files/file-1",
    ...overrides,
  };
}

function policyFixture(overrides: Record<string, unknown> = {}) {
  return {
    deviceId: "device-1",
    fileReferenceId: "file-1",
    desiredState: "cloud_only",
    actualState: "cloud_only",
    actualVersionId: null,
    currentVersionId: "version-1",
    bytesDownloaded: 0,
    updatedAt: null,
    ...overrides,
  };
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

async function captureError(run: () => Promise<unknown>): Promise<CloudFilesError> {
  try {
    await run();
  } catch (error) {
    expect(error).toBeInstanceOf(CloudFilesError);
    return error as CloudFilesError;
  }
  throw new Error("Expected the request to fail");
}

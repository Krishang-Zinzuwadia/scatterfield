import { describe, expect, it } from "vitest";
import {
  CONTENT_SHA256_HEADER,
  UPLOAD_CHUNK_SIZE_BYTES,
  TransferIntegrityError,
  TransferProtocolError,
  computeSha256Hex,
  downloadVerifiedFile,
  uploadFile,
} from "../app/canvas/transfers";

describe("transfer integrity", () => {
  it("computes deterministic SHA-256 values", async () => {
    const digest = await computeSha256Hex(new Blob(["hello"]));
    expect(digest).toBe("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
  });

  it("returns a downloaded blob only after validating its hash", async () => {
    const blob = new Blob(["verified canvas file"], { type: "text/plain" });
    const hash = await computeSha256Hex(blob);
    const bytes = await blob.arrayBuffer();
    const result = await downloadVerifiedFile("file-1", {
      expectedContentHash: hash,
      fetch: async () =>
        new Response(bytes.slice(0), {
          status: 200,
          headers: { [CONTENT_SHA256_HEADER]: hash },
        }),
    });
    expect(await result.text()).toBe("verified canvas file");
  });

  it("resumes a download from an explicit byte offset and verifies the rebuilt file", async () => {
    const complete = new Blob(["verified canvas file"], { type: "text/plain" });
    const hash = await computeSha256Hex(complete);
    const resumeOffset = 9;
    const existingPrefix = complete.slice(0, resumeOffset, complete.type);
    const remainder = await complete.slice(resumeOffset).arrayBuffer();
    let requestedRange: string | null = null;

    const result = await downloadVerifiedFile("file-1", {
      expectedContentHash: hash,
      resumeOffset,
      existingPrefix,
      headers: { range: "bytes=1-2" },
      fetch: async (_input, init) => {
        requestedRange = new Headers(init?.headers).get("range");
        return new Response(remainder.slice(0), {
          status: 206,
          headers: {
            "content-type": complete.type,
            "content-range": `bytes ${resumeOffset}-${complete.size - 1}/${complete.size}`,
            [CONTENT_SHA256_HEADER]: hash,
          },
        });
      },
    });

    expect(requestedRange).toBe(`bytes=${resumeOffset}-`);
    expect(result.size).toBe(complete.size);
    expect(result.type).toBe("text/plain");
    expect(await result.text()).toBe("verified canvas file");
  });

  it("rejects a resumed response whose Content-Range starts at another offset", async () => {
    const complete = new Blob(["abcdefgh"]);
    const hash = await computeSha256Hex(complete);
    const existingPrefix = complete.slice(0, 4);
    const remainder = await complete.slice(4).arrayBuffer();

    await expect(
      downloadVerifiedFile("file-1", {
        resumeOffset: 4,
        existingPrefix,
        fetch: async () =>
          new Response(remainder.slice(0), {
            status: 206,
            headers: {
              "content-range": "bytes 5-7/8",
              [CONTENT_SHA256_HEADER]: hash,
            },
          }),
      }),
    ).rejects.toThrow("began at byte 5, not the requested byte 4");
  });

  it("rejects a resumed response that does not contain the complete remaining range", async () => {
    const complete = new Blob(["abcdefgh"]);
    const hash = await computeSha256Hex(complete);

    await expect(
      downloadVerifiedFile("file-1", {
        resumeOffset: 4,
        existingPrefix: complete.slice(0, 4),
        fetch: async () =>
          new Response(await complete.slice(4, 7).arrayBuffer(), {
            status: 206,
            headers: {
              "content-range": "bytes 4-6/8",
              [CONTENT_SHA256_HEADER]: hash,
            },
          }),
      }),
    ).rejects.toThrow("did not include the complete remaining file range");
  });

  it("hash-verifies the complete reconstructed download, including existing bytes", async () => {
    const complete = new Blob(["abcdefgh"]);
    const hash = await computeSha256Hex(complete);
    const corruptPrefix = new Blob(["abXd"]);

    await expect(
      downloadVerifiedFile("file-1", {
        expectedContentHash: hash,
        resumeOffset: corruptPrefix.size,
        existingPrefix: corruptPrefix,
        fetch: async () =>
          new Response(await complete.slice(4).arrayBuffer(), {
            status: 206,
            headers: {
              "content-range": "bytes 4-7/8",
              [CONTENT_SHA256_HEADER]: hash,
            },
          }),
      }),
    ).rejects.toBeInstanceOf(TransferIntegrityError);
  });

  it("requires persisted prefix bytes to match a non-zero resume offset", async () => {
    await expect(
      downloadVerifiedFile("file-1", {
        resumeOffset: 4,
        existingPrefix: new Blob(["abc"]),
        fetch: async () => {
          throw new Error("fetch should not be called");
        },
      }),
    ).rejects.toBeInstanceOf(TransferProtocolError);
  });

  it("rejects corrupted downloads", async () => {
    const expected = await computeSha256Hex(new Blob(["expected"]));
    const corruptBytes = await new Blob(["corrupt"]).arrayBuffer();
    await expect(
      downloadVerifiedFile("file-1", {
        fetch: async () =>
          new Response(corruptBytes.slice(0), {
            status: 200,
            headers: { [CONTENT_SHA256_HEADER]: expected },
          }),
      }),
    ).rejects.toBeInstanceOf(TransferIntegrityError);
  });

  it("resumes a multipart upload without retransmitting confirmed parts", async () => {
    const file = new Blob([new Uint8Array(UPLOAD_CHUNK_SIZE_BYTES + 3).fill(7)], {
      type: "application/octet-stream",
    });
    const hash = await computeSha256Hex(file);
    const requests: Array<{ method: string; url: string; body?: unknown }> = [];
    const result = await uploadFile({
      workspaceId: "workspace-1",
      file,
      displayName: "resume.bin",
      resumeSessionId: "session-1",
      fetch: async (input, init) => {
        const url = String(input);
        requests.push({ method: init?.method ?? "GET", url, body: init?.body });
        if (url.endsWith("/api/uploads/session-1")) {
          return Response.json({
            session: {
              id: "session-1",
              fileReferenceId: "file-1",
              versionId: "version-1",
              displayName: "resume.bin",
              mimeType: "application/octet-stream",
              size: file.size,
              contentHash: hash,
              status: "uploading",
              expiresAt: Date.now() + 60_000,
              parts: [
                {
                  partNumber: 1,
                  etag: "etag-1",
                  size: UPLOAD_CHUNK_SIZE_BYTES,
                  uploadedAt: Date.now(),
                },
              ],
            },
          });
        }
        if (url.endsWith("/parts/2")) {
          return Response.json({ partNumber: 2, etag: "etag-2" });
        }
        if (url.endsWith("/complete")) {
          return Response.json({
            file: {
              id: "file-1",
              versionId: "version-1",
              displayName: "resume.bin",
              mimeType: "application/octet-stream",
              size: file.size,
              contentHash: hash,
              status: "available",
              createdAt: Date.now(),
            },
          });
        }
        throw new Error(`Unexpected request: ${url}`);
      },
    });

    expect(result.file.id).toBe("file-1");
    expect(requests.some((request) => request.url.endsWith("/parts/1"))).toBe(false);
    expect(requests.some((request) => request.url.endsWith("/parts/2"))).toBe(true);
    const completion = requests.find((request) => request.url.endsWith("/complete"));
    expect(JSON.parse(String(completion?.body))).toEqual({
      parts: [
        { partNumber: 1, etag: "etag-1" },
        { partNumber: 2, etag: "etag-2" },
      ],
    });
  });

  it("preserves a multipart session when the network interrupts a part", async () => {
    const file = new Blob(["retry me"], { type: "text/plain" });
    const hash = await computeSha256Hex(file);
    const methods: string[] = [];
    await expect(
      uploadFile({
        workspaceId: "workspace-1",
        file,
        displayName: "retry.txt",
        fetch: async (input, init) => {
          methods.push(init?.method ?? "GET");
          const url = String(input);
          if (url.endsWith("/api/uploads/initiate")) {
            return Response.json(
              {
                deduplicated: false,
                session: {
                  id: "session-retry",
                  fileReferenceId: "file-retry",
                  versionId: "version-retry",
                  chunkSize: UPLOAD_CHUNK_SIZE_BYTES,
                  expiresAt: Date.now() + 60_000,
                },
              },
              { status: 201 },
            );
          }
          if (url.includes("/parts/1")) {
            return Response.json({ error: "temporarily_unavailable" }, { status: 503 });
          }
          throw new Error(`Unexpected request for ${hash}: ${url}`);
        },
      }),
    ).rejects.toMatchObject({ status: 503 });
    expect(methods).not.toContain("DELETE");
  });
});

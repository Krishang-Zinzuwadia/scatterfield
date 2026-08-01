import { afterEach, describe, expect, it } from "vitest";
import {
  createCanvasLocalStore,
  type CanvasLocalStore,
} from "../app/canvas/local-store";

const openStores: CanvasLocalStore[] = [];

afterEach(async () => {
  for (const store of openStores.splice(0)) {
    await store.clearAll();
    store.close();
  }
});

describe("durable staged file storage", () => {
  it("persists file bytes and typed metadata across store instances", async () => {
    const databaseName = `canvas-files-${crypto.randomUUID()}`;
    const writer = createCanvasLocalStore(databaseName);
    const source = new Blob(["offline payload"], { type: "text/plain" });
    const metadata = await writer.stageFile({
      key: "staged-object-1",
      workspaceId: "workspace-1",
      objectId: "object-1",
      blob: source,
      name: "notes.txt",
      lastModified: 1_722_518_400_000,
      contentHash: "sha256-placeholder",
      stagedAt: "2026-08-01T09:00:00.000Z",
    });

    expect(writer.kind).toBe("indexeddb");
    expect(metadata).toEqual({
      key: "staged-object-1",
      workspaceId: "workspace-1",
      objectId: "object-1",
      name: "notes.txt",
      mimeType: "text/plain",
      size: 15,
      lastModified: 1_722_518_400_000,
      contentHash: "sha256-placeholder",
      stagedAt: "2026-08-01T09:00:00.000Z",
      lastAccessedAt: "2026-08-01T09:00:00.000Z",
      pinned: false,
      cloudSafe: false,
    });
    const writerPayload = await writer.getStagedFile(metadata.key);
    expect(writerPayload?.metadata).toMatchObject({
      ...metadata,
      lastAccessedAt: expect.any(String),
    });
    expect(Date.parse(writerPayload!.metadata.lastAccessedAt)).toBeGreaterThanOrEqual(
      Date.parse(metadata.lastAccessedAt),
    );

    const reader = createCanvasLocalStore(databaseName);
    openStores.push(writer, reader);
    const restored = await reader.getStagedFile(metadata.key);

    expect(restored?.metadata).toMatchObject({
      ...metadata,
      lastAccessedAt: expect.any(String),
    });
    expect(await restored?.blob.text()).toBe("offline payload");
  });

  it("lists a deterministic, filterable queue and deletes payloads idempotently", async () => {
    const store = createCanvasLocalStore(`canvas-files-${crypto.randomUUID()}`);
    openStores.push(store);

    await store.stageFile({
      key: "later",
      workspaceId: "workspace-a",
      objectId: "object-a",
      blob: new Blob(["later"]),
      name: "later.bin",
      stagedAt: "2026-08-01T11:00:00.000Z",
    });
    await store.stageFile({
      key: "earlier",
      workspaceId: "workspace-a",
      objectId: "object-b",
      blob: new Blob(["earlier"]),
      name: "earlier.bin",
      stagedAt: "2026-08-01T10:00:00.000Z",
    });
    await store.stageFile({
      key: "other-workspace",
      workspaceId: "workspace-b",
      objectId: "object-c",
      blob: new Blob(["other"]),
      name: "other.bin",
      stagedAt: "2026-08-01T08:00:00.000Z",
    });

    expect(
      (await store.listStagedFiles({ workspaceId: "workspace-a" })).map(
        (file) => file.key,
      ),
    ).toEqual(["earlier", "later"]);
    expect(await store.stagedFileCount({ objectId: "object-b" })).toBe(1);

    await store.deleteStagedFile("earlier");
    await store.deleteStagedFile("earlier");
    expect(await store.getStagedFile("earlier")).toBeNull();
    expect(await store.stagedFileCount()).toBe(2);
  });

  it("updates access time and evicts only least-recent cloud-safe payloads", async () => {
    const store = createCanvasLocalStore(`canvas-files-${crypto.randomUUID()}`);
    openStores.push(store);

    await store.stageFile({
      key: "safe-read",
      workspaceId: "workspace-quota",
      objectId: "object-safe-read",
      blob: new Blob(["read"]),
      name: "read.bin",
      cloudSafe: true,
      lastAccessedAt: "2020-01-01T00:00:00.000Z",
    });
    await store.stageFile({
      key: "safe-stale",
      workspaceId: "workspace-quota",
      objectId: "object-safe-stale",
      blob: new Blob(["stale"]),
      name: "stale.bin",
      cloudSafe: true,
      lastAccessedAt: "2021-01-01T00:00:00.000Z",
    });
    await store.stageFile({
      key: "pinned",
      workspaceId: "workspace-quota",
      objectId: "object-pinned",
      blob: new Blob(["pin"]),
      name: "pinned.bin",
      cloudSafe: true,
      pinned: true,
      lastAccessedAt: "2010-01-01T00:00:00.000Z",
    });
    await store.stageFile({
      key: "unsynced",
      workspaceId: "workspace-quota",
      objectId: "object-unsynced",
      blob: new Blob(["unsafe"]),
      name: "unsynced.bin",
      lastAccessedAt: "2010-01-01T00:00:00.000Z",
    });
    await store.stageFile({
      key: "active-transfer",
      workspaceId: "workspace-quota",
      objectId: "object-active",
      blob: new Blob(["protect"]),
      name: "active.bin",
      cloudSafe: true,
      lastAccessedAt: "2011-01-01T00:00:00.000Z",
    });

    const beforeRead = (await store.listStagedFiles()).find(
      (file) => file.key === "safe-read",
    )!;
    await store.getStagedFile("safe-read");
    const afterRead = (await store.listStagedFiles()).find(
      (file) => file.key === "safe-read",
    )!;
    expect(Date.parse(afterRead.lastAccessedAt)).toBeGreaterThan(
      Date.parse(beforeRead.lastAccessedAt),
    );
    expect(await store.totalStagedBytes()).toBe(25);

    const first = await store.evictStagedFiles({
      bytesToFree: 5,
      filter: { workspaceId: "workspace-quota" },
      protectedKeys: ["active-transfer"],
    });
    expect(first).toEqual({
      requestedBytes: 5,
      deletedKeys: ["safe-stale"],
      deletedCount: 1,
      freedBytes: 5,
      shortfallBytes: 0,
    });

    const second = await store.evictStagedFiles({
      bytesToFree: 10,
      protectedKeys: ["active-transfer"],
    });
    expect(second.deletedKeys).toEqual(["safe-read"]);
    expect(second.freedBytes).toBe(4);
    expect(second.shortfallBytes).toBe(6);
    expect((await store.listStagedFiles()).map((file) => file.key).sort()).toEqual([
      "active-transfer",
      "pinned",
      "unsynced",
    ]);
  });

  it("marks retention state and removes local payloads by object or workspace", async () => {
    const store = createCanvasLocalStore(`canvas-files-${crypto.randomUUID()}`);
    openStores.push(store);
    for (const [key, workspaceId, objectId, contents] of [
      ["a-1", "workspace-a", "object-a", "1"],
      ["a-2", "workspace-a", "object-a", "22"],
      ["a-3", "workspace-a", "object-b", "333"],
      ["b-1", "workspace-b", "object-c", "4444"],
    ] as const) {
      await store.stageFile({
        key,
        workspaceId,
        objectId,
        blob: new Blob([contents]),
        name: `${key}.bin`,
      });
    }

    expect(await store.totalStagedBytes()).toBe(10);
    expect(
      await store.updateStagedFileRetention("a-1", {
        cloudSafe: true,
        pinned: true,
      }),
    ).toMatchObject({ cloudSafe: true, pinned: true });
    expect(
      await store.updateStagedFileRetention("missing", { cloudSafe: true }),
    ).toBeNull();

    expect(
      await store.deleteStagedFilesByObject("workspace-a", "object-a"),
    ).toEqual({
      deletedKeys: ["a-1", "a-2"],
      deletedCount: 2,
      freedBytes: 3,
    });
    expect(await store.deleteStagedFilesByWorkspace("workspace-b")).toEqual({
      deletedKeys: ["b-1"],
      deletedCount: 1,
      freedBytes: 4,
    });
    expect(await store.totalStagedBytes({ workspaceId: "workspace-a" })).toBe(3);
  });

  it("migrates v2 payloads as protected unsynced records", async () => {
    const databaseName = `canvas-files-migration-${crypto.randomUUID()}`;
    const bytes = await new Blob(["legacy"]).arrayBuffer();
    await createVersionTwoStagedFile(databaseName, bytes);

    const store = createCanvasLocalStore(databaseName);
    openStores.push(store);
    const [legacy] = await store.listStagedFiles();
    expect(legacy).toMatchObject({
      key: "legacy-file",
      lastAccessedAt: "2025-01-01T00:00:00.000Z",
      pinned: false,
      cloudSafe: false,
    });
    expect(await store.evictStagedFiles({ bytesToFree: 100 })).toMatchObject({
      deletedCount: 0,
      freedBytes: 0,
      shortfallBytes: 100,
    });
    expect(await store.getStagedFile("legacy-file")).not.toBeNull();
  });

  it("uses the same file API when IndexedDB is unavailable", async () => {
    const indexedDbDescriptor = Object.getOwnPropertyDescriptor(
      globalThis,
      "indexedDB",
    );
    Object.defineProperty(globalThis, "indexedDB", {
      configurable: true,
      value: undefined,
    });

    try {
      const store = createCanvasLocalStore(`canvas-memory-${crypto.randomUUID()}`);
      openStores.push(store);
      const metadata = await store.stageFile({
        workspaceId: "workspace-memory",
        objectId: "object-memory",
        blob: new Blob(["kept in memory"], { type: "text/plain" }),
        name: "memory.txt",
      });

      expect(store.kind).toBe("memory");
      expect((await store.listStagedFiles())[0]).toEqual(metadata);
      expect(await (await store.getStagedFile(metadata.key))?.blob.text()).toBe(
        "kept in memory",
      );
    } finally {
      if (indexedDbDescriptor) {
        Object.defineProperty(globalThis, "indexedDB", indexedDbDescriptor);
      }
    }
  });
});

function createVersionTwoStagedFile(
  databaseName: string,
  bytes: ArrayBuffer,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 2);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("staged-files", { keyPath: "key" });
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const transaction = database.transaction("staged-files", "readwrite");
      transaction.objectStore("staged-files").put({
        key: "legacy-file",
        workspaceId: "workspace-legacy",
        objectId: "object-legacy",
        name: "legacy.bin",
        mimeType: "application/octet-stream",
        size: bytes.byteLength,
        stagedAt: "2025-01-01T00:00:00.000Z",
        bytes,
      });
      transaction.onerror = () => reject(transaction.error);
      transaction.oncomplete = () => {
        database.close();
        resolve();
      };
    };
  });
}

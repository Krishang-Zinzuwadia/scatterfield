import { afterEach, describe, expect, it } from "vitest";
import { createCanvasLocalStore, type CanvasLocalStore } from "../app/canvas/local-store";
import {
  createSeededCanvasState,
  deviceAvailabilityKey,
  type CanvasState,
  type OperationDescription,
} from "../app/canvas/model";
import { canvasReducer, createActionMeta } from "../app/canvas/reducer";

const stores: CanvasLocalStore[] = [];

afterEach(async () => {
  await Promise.all(stores.splice(0).map((store) => store.clearAll()));
});

describe("canvas domain reducer", () => {
  it("moves objects immediately and restores exact geometry through undo and redo", () => {
    const initial = createSeededCanvasState();
    const objectId = "object-architecture-note";
    const original = initial.objects[objectId].position;
    const moved = canvasReducer(initial, {
      type: "object/move",
      positions: { [objectId]: { x: 42, y: 84 } },
      meta: createActionMeta(initial.currentDeviceId, 1, "2026-08-01T12:01:00.000Z"),
    });

    expect(moved.objects[objectId].position).toEqual({ x: 42, y: 84 });
    expect(moved.operations).toHaveLength(1);
    expect(moved.sync.metadata.state).toBe("pending");

    const undone = canvasReducer(moved, {
      type: "history/undo",
      meta: createActionMeta(initial.currentDeviceId, 2, "2026-08-01T12:02:00.000Z"),
    });
    expect(undone.objects[objectId].position).toEqual(original);

    const redone = canvasReducer(undone, {
      type: "history/redo",
      meta: createActionMeta(initial.currentDeviceId, 3, "2026-08-01T12:03:00.000Z"),
    });
    expect(redone.objects[objectId].position).toEqual({ x: 42, y: 84 });
  });

  it("moves deleted content to recoverable trash and restores it", () => {
    const initial = createSeededCanvasState();
    const objectId = "object-api-reference";
    const deleted = canvasReducer(initial, {
      type: "object/delete",
      objectIds: [objectId],
      meta: createActionMeta(initial.currentDeviceId, 10, "2026-08-01T12:10:00.000Z"),
    });

    expect(deleted.objects[objectId].deletedAt).toBe("2026-08-01T12:10:00.000Z");
    expect(Object.values(deleted.trash)).toEqual(
      expect.arrayContaining([expect.objectContaining({ entityId: objectId, entityKind: "object" })]),
    );

    const restored = canvasReducer(deleted, {
      type: "object/restore",
      objectIds: [objectId],
      meta: createActionMeta(initial.currentDeviceId, 11, "2026-08-01T12:11:00.000Z"),
    });
    expect(restored.objects[objectId]?.title).toBe("API reference");
    expect(Object.values(restored.trash).some((entry) => entry.entityId === objectId)).toBe(false);
  });

  it("keeps requested and actual device availability as separate states", () => {
    const initial = createSeededCanvasState();
    const objectId = "object-release-archive";
    const phoneId = "device-phone";
    const requested = canvasReducer(initial, {
      type: "device-availability/request",
      objectId,
      deviceId: phoneId,
      desired: "keep-local",
      totalBytes: 428_000_000,
      meta: createActionMeta(initial.currentDeviceId, 20, "2026-08-01T12:20:00.000Z"),
    });
    const key = deviceAvailabilityKey(objectId, phoneId);
    expect(requested.deviceAvailability[key]).toMatchObject({
      desired: "keep-local",
      actual: "waiting",
      bytesDownloaded: 0,
    });

    const available = canvasReducer(requested, {
      type: "device-availability/update-actual",
      objectId,
      deviceId: phoneId,
      actual: "available",
      bytesDownloaded: 428_000_000,
      updatedAt: "2026-08-01T12:21:00.000Z",
    });
    expect(available.deviceAvailability[key]).toMatchObject({
      desired: "keep-local",
      actual: "available",
    });
  });

  it("applies a remote operation idempotently", () => {
    const initial = createSeededCanvasState();
    const local = canvasReducer(initial, {
      type: "object/move",
      positions: { "object-release-archive": { x: 999, y: 420 } },
      meta: createActionMeta(initial.currentDeviceId, 30, "2026-08-01T12:30:00.000Z"),
    });
    const operation = local.operations[0];
    const first = canvasReducer(initial, { type: "operation/apply-remote", operation });
    const second = canvasReducer(first, { type: "operation/apply-remote", operation });
    expect(first.objects["object-release-archive"].position).toEqual({ x: 999, y: 420 });
    expect(second.operations.filter((item) => item.id === operation.id)).toHaveLength(1);
  });
});

describe("offline cache", () => {
  it("persists snapshots and orders pending operations by logical timestamp", async () => {
    const store = createCanvasLocalStore(`canvas-test-${crypto.randomUUID()}`);
    stores.push(store);
    const state = createSeededCanvasState();
    await store.saveState(state);
    expect((await store.loadState())?.activeWorkspaceId).toBe(state.activeWorkspaceId);

    const later = operation("later", 2, state);
    const earlier = operation("earlier", 1, state);
    await store.enqueueOperations([later, earlier]);
    expect((await store.listPendingOperations()).map((item) => item.label)).toEqual([
      "earlier",
      "later",
    ]);
    await store.removeOperations([earlier.id]);
    expect(await store.pendingOperationCount()).toBe(1);
  });
});

function operation(label: string, logicalTimestamp: number, state: CanvasState): OperationDescription {
  return {
    id: `operation-${label}`,
    workspaceId: state.activeWorkspaceId,
    deviceId: state.currentDeviceId,
    label,
    forward: {},
    inverse: {},
    createdAt: `2026-08-01T12:0${logicalTimestamp}:00.000Z`,
    logicalTimestamp,
    status: "pending",
  };
}

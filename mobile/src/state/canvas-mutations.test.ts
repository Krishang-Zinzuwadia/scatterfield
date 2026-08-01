import { describe, expect, it } from "vitest";

import type { CanvasSnapshot } from "@/api/types";
import { applyCaptures, searchSnapshot, type PendingCapture } from "./canvas-mutations";

const snapshot: CanvasSnapshot = {
  schemaVersion: 1,
  revision: 4,
  ownerId: "user",
  currentDeviceId: "phone",
  activeWorkspaceId: "workspace-a",
  workspaces: {
    "workspace-a": {
      id: "workspace-a",
      name: "Field notes",
      createdAt: "2026-08-01T00:00:00.000Z",
      updatedAt: "2026-08-01T00:00:00.000Z",
    },
  },
  objects: {},
  regions: {},
  devices: {},
};

describe("mobile captures", () => {
  const note: PendingCapture = {
    id: "capture-1",
    kind: "note",
    workspaceId: "workspace-a",
    title: "Observation",
    text: "Moss grows on the northern wall",
    createdAt: "2026-08-01T00:00:00.000Z",
  };

  it("applies each queued capture exactly once", () => {
    const first = applyCaptures(snapshot, [note]);
    const second = applyCaptures(first, [note]);
    expect(first.revision).toBe(5);
    expect(second.revision).toBe(5);
    expect(second.objects["capture-1"]?.content.text).toBe(note.text);
  });

  it("searches note content across workspaces", () => {
    const next = applyCaptures(snapshot, [note]);
    expect(searchSnapshot(next, "northern")).toEqual([
      expect.objectContaining({ id: "capture-1", workspaceName: "Field notes" }),
    ]);
  });

  it("ignores captures targeting missing workspaces", () => {
    const invalid = { ...note, id: "capture-2", workspaceId: "missing" };
    expect(applyCaptures(snapshot, [invalid])).toBe(snapshot);
  });
});


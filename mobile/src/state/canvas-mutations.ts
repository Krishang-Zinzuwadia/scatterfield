import type { CanvasObject, CanvasSnapshot, FileAsset } from "@/api/types";

export type PendingCapture =
  | {
      id: string;
      kind: "note";
      workspaceId: string;
      title: string;
      text: string;
      createdAt: string;
    }
  | {
      id: string;
      kind: "link";
      workspaceId: string;
      title: string;
      url: string;
      createdAt: string;
    }
  | {
      id: string;
      kind: "file";
      workspaceId: string;
      title: string;
      file: FileAsset;
      createdAt: string;
    };

export type SearchResult = {
  id: string;
  workspaceId: string;
  workspaceName: string;
  title: string;
  kind: CanvasObject["kind"];
  detail: string;
  fileReferenceId?: string;
};

export function applyCaptures(
  snapshot: CanvasSnapshot,
  captures: PendingCapture[],
): CanvasSnapshot {
  if (captures.length === 0) return snapshot;
  const objects = { ...snapshot.objects };
  let applied = 0;

  for (const capture of captures) {
    if (objects[capture.id] || !snapshot.workspaces[capture.workspaceId]) continue;
    const position = nextCapturePosition(snapshot, objects, capture.workspaceId);
    const base = {
      id: capture.id,
      workspaceId: capture.workspaceId,
      title: capture.title,
      position,
      size: capture.kind === "note" ? { width: 260, height: 180 } : { width: 260, height: 150 },
      rotation: 0,
      zIndex: maxZIndex(objects, capture.workspaceId) + 1,
      tags: ["mobile-capture"],
      locked: false,
      createdAt: capture.createdAt,
      updatedAt: capture.createdAt,
    };

    if (capture.kind === "note") {
      objects[capture.id] = {
        ...base,
        kind: "note",
        content: { format: "plain", text: capture.text },
      };
    } else if (capture.kind === "link") {
      objects[capture.id] = {
        ...base,
        kind: "link",
        content: { url: capture.url },
      };
    } else {
      objects[capture.id] = {
        ...base,
        kind: capture.file.category === "image" ? "image" : "file",
        content: { file: capture.file },
      };
    }
    applied += 1;
  }

  if (applied === 0) return snapshot;
  return {
    ...snapshot,
    revision: snapshot.revision + applied,
    objects,
    sync: {
      ...(snapshot.sync ?? {}),
      metadata: {
        state: "pending",
        updatedAt: new Date().toISOString(),
      },
    },
  };
}

export function searchSnapshot(snapshot: CanvasSnapshot, input: string): SearchResult[] {
  const query = input.trim().toLocaleLowerCase();
  if (!query) return [];
  const results: SearchResult[] = [];

  for (const object of Object.values(snapshot.objects)) {
    if (object.deletedAt) continue;
    const workspace = snapshot.workspaces[object.workspaceId];
    if (!workspace || workspace.deletedAt) continue;
    const noteText = typeof object.content.text === "string" ? object.content.text : "";
    const description =
      typeof object.content.description === "string" ? object.content.description : "";
    const url = typeof object.content.url === "string" ? object.content.url : "";
    const fileName = object.content.file?.name ?? "";
    const haystack = [object.title, noteText, description, url, fileName, ...object.tags]
      .join("\n")
      .toLocaleLowerCase();
    if (!haystack.includes(query)) continue;
    results.push({
      id: object.id,
      workspaceId: object.workspaceId,
      workspaceName: workspace.name,
      title: object.title,
      kind: object.kind,
      detail: noteText || url || fileName || object.tags.join(" · "),
      fileReferenceId: object.content.file?.referenceId,
    });
  }

  return results.sort((left, right) => left.title.localeCompare(right.title));
}

function nextCapturePosition(
  snapshot: CanvasSnapshot,
  objects: Record<string, CanvasObject>,
  workspaceId: string,
): { x: number; y: number } {
  const count = Object.values(objects).filter(
    (object) => object.workspaceId === workspaceId && !object.deletedAt,
  ).length;
  const viewportKey = `${workspaceId}:${snapshot.currentDeviceId}`;
  const viewports = snapshot.viewports as
    | Record<string, { viewport?: { center?: { x?: number; y?: number } } }>
    | undefined;
  const center = viewports?.[viewportKey]?.viewport?.center;
  const x = typeof center?.x === "number" ? center.x : 0;
  const y = typeof center?.y === "number" ? center.y : 0;
  return {
    x: x + (count % 3) * 290 - 290,
    y: y + Math.floor(count / 3) * 210 - 100,
  };
}

function maxZIndex(objects: Record<string, CanvasObject>, workspaceId: string): number {
  return Object.values(objects).reduce(
    (maximum, object) =>
      object.workspaceId === workspaceId ? Math.max(maximum, object.zIndex) : maximum,
    0,
  );
}


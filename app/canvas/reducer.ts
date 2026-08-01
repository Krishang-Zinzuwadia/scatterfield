import type {
  ActionMeta,
  ActualAvailability,
  CanvasGroup,
  CanvasObject,
  CanvasObjectId,
  CanvasState,
  Connection,
  ConnectionId,
  DeviceAvailability,
  DeviceId,
  DomainPatch,
  DesiredAvailability,
  GroupId,
  OperationDescription,
  OperationId,
  OperationStatus,
  Point,
  Rect,
  Region,
  RegionId,
  SelectionState,
  SyncOverview,
  Transfer,
  TransferId,
  TrashEntry,
  Viewport,
  Workspace,
  WorkspaceId,
  WorkspaceViewport,
} from "./model";
import {
  deviceAvailabilityKey,
  workspaceViewportKey,
} from "./model";

const HISTORY_LIMIT = 100;

type WorkspaceChanges = Partial<Pick<Workspace, "name" | "thumbnail">>;

export type CanvasAction =
  | {
      type: "state/replace";
      state: CanvasState;
    }
  | {
      type: "workspace/create";
      workspace: Workspace;
      initialViewport?: Viewport;
      meta: ActionMeta;
    }
  | {
      type: "workspace/update";
      workspaceId: WorkspaceId;
      changes: WorkspaceChanges;
      meta: ActionMeta;
    }
  | {
      type: "workspace/delete";
      workspaceId: WorkspaceId;
      meta: ActionMeta;
    }
  | {
      type: "workspace/restore";
      workspaceId: WorkspaceId;
      meta: ActionMeta;
    }
  | {
      type: "workspace/switch";
      workspaceId: WorkspaceId;
    }
  | {
      type: "object/create";
      object: CanvasObject;
      meta: ActionMeta;
    }
  | {
      type: "object/update";
      object: CanvasObject;
      meta: ActionMeta;
    }
  | {
      type: "object/move";
      positions: Partial<Record<CanvasObjectId, Point>>;
      meta: ActionMeta;
    }
  | {
      type: "object/resize";
      objectId: CanvasObjectId;
      rect: Rect;
      meta: ActionMeta;
    }
  | {
      type: "object/delete";
      objectIds: CanvasObjectId[];
      meta: ActionMeta;
    }
  | {
      type: "object/restore";
      objectIds: CanvasObjectId[];
      meta: ActionMeta;
    }
  | {
      type: "object/duplicate";
      copies: CanvasObject[];
      meta: ActionMeta;
    }
  | {
      type: "group/create";
      group: CanvasGroup;
      objectIds: CanvasObjectId[];
      meta: ActionMeta;
    }
  | {
      type: "group/update";
      group: CanvasGroup;
      meta: ActionMeta;
    }
  | {
      type: "group/move";
      groupId: GroupId;
      delta: Point;
      meta: ActionMeta;
    }
  | {
      type: "group/ungroup";
      groupId: GroupId;
      meta: ActionMeta;
    }
  | {
      type: "region/create";
      region: Region;
      meta: ActionMeta;
    }
  | {
      type: "region/update";
      region: Region;
      meta: ActionMeta;
    }
  | {
      type: "region/move";
      regionId: RegionId;
      position: Point;
      moveContents?: boolean;
      meta: ActionMeta;
    }
  | {
      type: "region/resize";
      regionId: RegionId;
      rect: Rect;
      meta: ActionMeta;
    }
  | {
      type: "region/delete";
      regionId: RegionId;
      meta: ActionMeta;
    }
  | {
      type: "region/restore";
      regionId: RegionId;
      meta: ActionMeta;
    }
  | {
      type: "connection/create";
      connection: Connection;
      meta: ActionMeta;
    }
  | {
      type: "connection/update";
      connection: Connection;
      meta: ActionMeta;
    }
  | {
      type: "connection/delete";
      connectionId: ConnectionId;
      meta: ActionMeta;
    }
  | {
      type: "selection/set";
      selection: SelectionState;
    }
  | {
      type: "selection/toggle-object";
      objectId: CanvasObjectId;
      additive?: boolean;
    }
  | {
      type: "selection/clear";
    }
  | {
      type: "viewport/set";
      workspaceId: WorkspaceId;
      deviceId: DeviceId;
      viewport: Viewport;
      updatedAt: string;
    }
  | {
      type: "device-availability/request";
      objectId: CanvasObjectId;
      deviceId: DeviceId;
      desired: DesiredAvailability;
      totalBytes: number;
      meta: ActionMeta;
    }
  | {
      type: "device-availability/update-actual";
      objectId: CanvasObjectId;
      deviceId: DeviceId;
      actual: ActualAvailability;
      bytesDownloaded: number;
      updatedAt: string;
      error?: string;
    }
  | {
      type: "transfer/upsert";
      transfer: Transfer;
    }
  | {
      type: "transfer/update";
      transferId: TransferId;
      changes: Partial<
        Pick<
          Transfer,
          "state" | "bytesTransferred" | "totalBytes" | "updatedAt" | "error"
        >
      >;
    }
  | {
      type: "transfer/remove";
      transferId: TransferId;
    }
  | {
      type: "sync/update";
      changes: Partial<SyncOverview>;
    }
  | {
      type: "operation/apply-remote";
      operation: OperationDescription;
    }
  | {
      type: "operation/mark";
      operationIds: OperationId[];
      status: OperationStatus;
      updatedAt: string;
      error?: string;
    }
  | {
      type: "operation/prune-acknowledged";
      keepLatest?: number;
    }
  | {
      type: "history/undo";
      meta: ActionMeta;
    }
  | {
      type: "history/redo";
      meta: ActionMeta;
    };

function patchRecord<T>(
  source: Record<string, T>,
  patch: Record<string, T | null> | undefined,
): Record<string, T> {
  if (!patch) return source;

  const next = { ...source };
  for (const [id, value] of Object.entries(patch)) {
    if (value === null) delete next[id];
    else next[id] = value;
  }
  return next;
}

export function applyDomainPatch(
  state: CanvasState,
  patch: DomainPatch,
): CanvasState {
  return {
    ...state,
    workspaces: patchRecord(state.workspaces, patch.workspaces),
    objects: patchRecord(state.objects, patch.objects),
    regions: patchRecord(state.regions, patch.regions),
    groups: patchRecord(state.groups, patch.groups),
    connections: patchRecord(state.connections, patch.connections),
    deviceAvailability: patchRecord(
      state.deviceAvailability,
      patch.deviceAvailability,
    ),
    trash: patchRecord(state.trash, patch.trash),
    viewports: patchRecord(state.viewports, patch.viewports),
  };
}

function pendingOperationCount(operations: OperationDescription[]): number {
  return operations.filter(
    (operation) =>
      operation.status === "pending" || operation.status === "syncing",
  ).length;
}

function activeTransferCount(transfers: Record<TransferId, Transfer>): number {
  return Object.values(transfers).filter(
    (transfer) =>
      transfer.state === "queued" ||
      transfer.state === "running" ||
      transfer.state === "paused",
  ).length;
}

function makeOperation(
  meta: ActionMeta,
  label: string,
  workspaceId: WorkspaceId | undefined,
  forward: DomainPatch,
  inverse: DomainPatch,
  relationship?: Pick<OperationDescription, "undoOf" | "redoOf">,
): OperationDescription {
  return {
    id: meta.operationId,
    workspaceId,
    deviceId: meta.deviceId,
    label,
    forward,
    inverse,
    createdAt: meta.createdAt,
    logicalTimestamp: meta.logicalTimestamp,
    status: "pending",
    ...relationship,
  };
}

function commitOperation(
  state: CanvasState,
  operation: OperationDescription,
): CanvasState {
  if (state.operations.some((candidate) => candidate.id === operation.id)) {
    return state;
  }

  const operations = [...state.operations, operation];
  const patched = applyDomainPatch(state, operation.forward);
  return {
    ...patched,
    revision: state.revision + 1,
    operations,
    history: {
      undo: [...state.history.undo, operation].slice(-HISTORY_LIMIT),
      redo: [],
    },
    sync: {
      ...state.sync,
      local: { state: "saving", updatedAt: operation.createdAt },
      metadata: { state: "pending", updatedAt: operation.createdAt },
      pendingOperationCount: pendingOperationCount(operations),
    },
  };
}

function trashId(entityKind: TrashEntry["entityKind"], entityId: string) {
  return `trash:${entityKind}:${entityId}`;
}

function matchingTrashPatch(
  state: CanvasState,
  entityKind: TrashEntry["entityKind"],
  entityIds: string[],
): Record<string, null> {
  const ids = new Set(entityIds);
  return Object.fromEntries(
    Object.entries(state.trash)
      .filter(
        ([, entry]) =>
          entry.entityKind === entityKind && ids.has(entry.entityId),
      )
      .map(([id]) => [id, null]),
  );
}

function currentWorkspaceIdForObjects(
  state: CanvasState,
  objectIds: CanvasObjectId[],
): WorkspaceId | undefined {
  return objectIds
    .map((id) => state.objects[id]?.workspaceId)
    .find((workspaceId): workspaceId is WorkspaceId => Boolean(workspaceId));
}

function chooseAvailableWorkspace(
  state: CanvasState,
  excluding?: WorkspaceId,
): WorkspaceId | undefined {
  return Object.values(state.workspaces).find(
    (workspace) => !workspace.deletedAt && workspace.id !== excluding,
  )?.id;
}

function withTransferSummary(state: CanvasState): CanvasState {
  return {
    ...state,
    sync: {
      ...state.sync,
      activeTransferCount: activeTransferCount(state.transfers),
    },
  };
}

export function canvasReducer(
  state: CanvasState,
  action: CanvasAction,
): CanvasState {
  switch (action.type) {
    case "state/replace":
      return action.state.schemaVersion === 1 ? action.state : state;

    case "workspace/create": {
      if (state.workspaces[action.workspace.id]) return state;

      const viewportKey = workspaceViewportKey(
        action.workspace.id,
        state.currentDeviceId,
      );
      const viewport: WorkspaceViewport = {
        workspaceId: action.workspace.id,
        deviceId: state.currentDeviceId,
        viewport: action.initialViewport ?? {
          center: { x: 0, y: 0 },
          zoom: 1,
        },
        updatedAt: action.meta.createdAt,
      };
      const forward: DomainPatch = {
        workspaces: { [action.workspace.id]: action.workspace },
        viewports: { [viewportKey]: viewport },
      };
      const inverse: DomainPatch = {
        workspaces: { [action.workspace.id]: null },
        viewports: { [viewportKey]: null },
      };
      const committed = commitOperation(
        state,
        makeOperation(
          action.meta,
          `Create workspace “${action.workspace.name}”`,
          action.workspace.id,
          forward,
          inverse,
        ),
      );
      return {
        ...committed,
        activeWorkspaceId: action.workspace.id,
        selection: {
          workspaceId: action.workspace.id,
          objectIds: [],
          regionIds: [],
          connectionIds: [],
        },
      };
    }

    case "workspace/update": {
      const previous = state.workspaces[action.workspaceId];
      if (!previous || previous.deletedAt) return state;
      const next: Workspace = {
        ...previous,
        ...action.changes,
        id: previous.id,
        ownerId: previous.ownerId,
        updatedAt: action.meta.createdAt,
      };
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          `Update workspace “${previous.name}”`,
          action.workspaceId,
          { workspaces: { [action.workspaceId]: next } },
          { workspaces: { [action.workspaceId]: previous } },
        ),
      );
    }

    case "workspace/delete": {
      const previous = state.workspaces[action.workspaceId];
      if (!previous || previous.deletedAt) return state;
      const deleted = { ...previous, deletedAt: action.meta.createdAt };
      const entry: TrashEntry = {
        id: trashId("workspace", previous.id),
        entityKind: "workspace",
        entityId: previous.id,
        title: previous.name,
        deletedAt: action.meta.createdAt,
      };
      const operation = makeOperation(
        action.meta,
        `Move workspace “${previous.name}” to trash`,
        action.workspaceId,
        {
          workspaces: { [previous.id]: deleted },
          trash: { [entry.id]: entry },
        },
        {
          workspaces: { [previous.id]: previous },
          trash: { [entry.id]: null },
        },
      );
      const committed = commitOperation(state, operation);
      if (state.activeWorkspaceId !== action.workspaceId) return committed;
      const nextWorkspaceId = chooseAvailableWorkspace(committed, action.workspaceId);
      if (!nextWorkspaceId) return committed;
      return {
        ...committed,
        activeWorkspaceId: nextWorkspaceId,
        selection: {
          workspaceId: nextWorkspaceId,
          objectIds: [],
          regionIds: [],
          connectionIds: [],
        },
      };
    }

    case "workspace/restore": {
      const previous = state.workspaces[action.workspaceId];
      if (!previous?.deletedAt) return state;
      const restored: Workspace = {
        ...previous,
        deletedAt: undefined,
        updatedAt: action.meta.createdAt,
      };
      const removedTrash = matchingTrashPatch(state, "workspace", [previous.id]);
      const inverseTrash = Object.fromEntries(
        Object.keys(removedTrash).map((id) => [id, state.trash[id]]),
      );
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          `Restore workspace “${previous.name}”`,
          action.workspaceId,
          {
            workspaces: { [previous.id]: restored },
            trash: removedTrash,
          },
          {
            workspaces: { [previous.id]: previous },
            trash: inverseTrash,
          },
        ),
      );
    }

    case "workspace/switch": {
      const workspace = state.workspaces[action.workspaceId];
      if (!workspace || workspace.deletedAt) return state;
      return {
        ...state,
        activeWorkspaceId: workspace.id,
        selection: {
          workspaceId: workspace.id,
          objectIds: [],
          regionIds: [],
          connectionIds: [],
        },
      };
    }

    case "object/create": {
      if (
        state.objects[action.object.id] ||
        !state.workspaces[action.object.workspaceId] ||
        state.workspaces[action.object.workspaceId].deletedAt
      ) {
        return state;
      }
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          `Create ${action.object.kind} “${action.object.title}”`,
          action.object.workspaceId,
          { objects: { [action.object.id]: action.object } },
          { objects: { [action.object.id]: null } },
        ),
      );
    }

    case "object/update": {
      const previous = state.objects[action.object.id];
      if (
        !previous ||
        previous.deletedAt ||
        previous.workspaceId !== action.object.workspaceId ||
        previous.kind !== action.object.kind
      ) {
        return state;
      }
      const next = { ...action.object, updatedAt: action.meta.createdAt };
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          `Update “${previous.title}”`,
          previous.workspaceId,
          { objects: { [previous.id]: next } },
          { objects: { [previous.id]: previous } },
        ),
      );
    }

    case "object/move": {
      const previousObjects: Record<string, CanvasObject> = {};
      const nextObjects: Record<string, CanvasObject> = {};
      for (const [objectId, position] of Object.entries(action.positions)) {
        const previous = state.objects[objectId];
        if (!previous || previous.deletedAt || previous.locked || !position) continue;
        previousObjects[objectId] = previous;
        nextObjects[objectId] = {
          ...previous,
          position,
          updatedAt: action.meta.createdAt,
        };
      }
      const objectIds = Object.keys(nextObjects);
      if (objectIds.length === 0) return state;
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          objectIds.length === 1 ? "Move object" : `Move ${objectIds.length} objects`,
          currentWorkspaceIdForObjects(state, objectIds),
          { objects: nextObjects },
          { objects: previousObjects },
        ),
      );
    }

    case "object/resize": {
      const previous = state.objects[action.objectId];
      if (!previous || previous.deletedAt || previous.locked) return state;
      const next: CanvasObject = {
        ...previous,
        position: { x: action.rect.x, y: action.rect.y },
        size: { width: action.rect.width, height: action.rect.height },
        updatedAt: action.meta.createdAt,
      };
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          `Resize “${previous.title}”`,
          previous.workspaceId,
          { objects: { [previous.id]: next } },
          { objects: { [previous.id]: previous } },
        ),
      );
    }

    case "object/delete": {
      const previousObjects: Record<string, CanvasObject> = {};
      const nextObjects: Record<string, CanvasObject> = {};
      const nextTrash: Record<string, TrashEntry> = {};
      const previousTrash: Record<string, TrashEntry | null> = {};
      for (const objectId of action.objectIds) {
        const previous = state.objects[objectId];
        if (!previous || previous.deletedAt) continue;
        const entry: TrashEntry = {
          id: trashId("object", objectId),
          entityKind: "object",
          entityId: objectId,
          workspaceId: previous.workspaceId,
          title: previous.title,
          deletedAt: action.meta.createdAt,
          originalRegionId: previous.regionId,
        };
        previousObjects[objectId] = previous;
        nextObjects[objectId] = { ...previous, deletedAt: action.meta.createdAt };
        nextTrash[entry.id] = entry;
        previousTrash[entry.id] = state.trash[entry.id] ?? null;
      }
      const objectIds = Object.keys(nextObjects);
      if (objectIds.length === 0) return state;
      const committed = commitOperation(
        state,
        makeOperation(
          action.meta,
          objectIds.length === 1
            ? `Move “${nextTrash[trashId("object", objectIds[0])]?.title ?? "object"}” to trash`
            : `Move ${objectIds.length} objects to trash`,
          currentWorkspaceIdForObjects(state, objectIds),
          { objects: nextObjects, trash: nextTrash },
          { objects: previousObjects, trash: previousTrash },
        ),
      );
      return {
        ...committed,
        selection: {
          ...committed.selection,
          objectIds: committed.selection.objectIds.filter(
            (id) => !nextObjects[id],
          ),
        },
      };
    }

    case "object/restore": {
      const previousObjects: Record<string, CanvasObject> = {};
      const nextObjects: Record<string, CanvasObject> = {};
      for (const objectId of action.objectIds) {
        const previous = state.objects[objectId];
        if (!previous?.deletedAt) continue;
        previousObjects[objectId] = previous;
        nextObjects[objectId] = {
          ...previous,
          deletedAt: undefined,
          updatedAt: action.meta.createdAt,
        };
      }
      const objectIds = Object.keys(nextObjects);
      if (objectIds.length === 0) return state;
      const removedTrash = matchingTrashPatch(state, "object", objectIds);
      const inverseTrash = Object.fromEntries(
        Object.keys(removedTrash).map((id) => [id, state.trash[id]]),
      );
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          objectIds.length === 1 ? "Restore object" : `Restore ${objectIds.length} objects`,
          currentWorkspaceIdForObjects(state, objectIds),
          { objects: nextObjects, trash: removedTrash },
          { objects: previousObjects, trash: inverseTrash },
        ),
      );
    }

    case "object/duplicate": {
      const copies = action.copies.filter(
        (copy) =>
          !state.objects[copy.id] &&
          Boolean(state.workspaces[copy.workspaceId]) &&
          !state.workspaces[copy.workspaceId]?.deletedAt,
      );
      if (copies.length === 0) return state;
      const forwardObjects = Object.fromEntries(
        copies.map((copy) => [copy.id, copy]),
      );
      const inverseObjects = Object.fromEntries(
        copies.map((copy) => [copy.id, null]),
      );
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          copies.length === 1 ? `Duplicate “${copies[0].title}”` : `Duplicate ${copies.length} objects`,
          copies[0].workspaceId,
          { objects: forwardObjects },
          { objects: inverseObjects },
        ),
      );
    }

    case "group/create": {
      if (state.groups[action.group.id]) return state;
      const previousObjects: Record<string, CanvasObject> = {};
      const nextObjects: Record<string, CanvasObject> = {};
      const objectIds = action.objectIds.filter((objectId) => {
        const object = state.objects[objectId];
        return (
          object &&
          !object.deletedAt &&
          object.workspaceId === action.group.workspaceId
        );
      });
      if (objectIds.length < 2) return state;
      for (const objectId of objectIds) {
        const previous = state.objects[objectId];
        previousObjects[objectId] = previous;
        nextObjects[objectId] = {
          ...previous,
          groupId: action.group.id,
          updatedAt: action.meta.createdAt,
        };
      }
      const group = { ...action.group, objectIds };
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          `Group ${objectIds.length} objects`,
          group.workspaceId,
          { groups: { [group.id]: group }, objects: nextObjects },
          { groups: { [group.id]: null }, objects: previousObjects },
        ),
      );
    }

    case "group/update": {
      const previous = state.groups[action.group.id];
      if (!previous || previous.workspaceId !== action.group.workspaceId) return state;
      const next = { ...action.group, updatedAt: action.meta.createdAt };
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          "Update group",
          previous.workspaceId,
          { groups: { [previous.id]: next } },
          { groups: { [previous.id]: previous } },
        ),
      );
    }

    case "group/move": {
      const group = state.groups[action.groupId];
      if (!group) return state;
      const previousObjects: Record<string, CanvasObject> = {};
      const nextObjects: Record<string, CanvasObject> = {};
      for (const objectId of group.objectIds) {
        const previous = state.objects[objectId];
        if (!previous || previous.deletedAt || previous.locked) continue;
        previousObjects[objectId] = previous;
        nextObjects[objectId] = {
          ...previous,
          position: {
            x: previous.position.x + action.delta.x,
            y: previous.position.y + action.delta.y,
          },
          updatedAt: action.meta.createdAt,
        };
      }
      if (Object.keys(nextObjects).length === 0) return state;
      const nextGroup = { ...group, updatedAt: action.meta.createdAt };
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          "Move group",
          group.workspaceId,
          { groups: { [group.id]: nextGroup }, objects: nextObjects },
          { groups: { [group.id]: group }, objects: previousObjects },
        ),
      );
    }

    case "group/ungroup": {
      const group = state.groups[action.groupId];
      if (!group) return state;
      const previousObjects: Record<string, CanvasObject> = {};
      const nextObjects: Record<string, CanvasObject> = {};
      for (const objectId of group.objectIds) {
        const previous = state.objects[objectId];
        if (!previous || previous.groupId !== group.id) continue;
        previousObjects[objectId] = previous;
        nextObjects[objectId] = {
          ...previous,
          groupId: undefined,
          updatedAt: action.meta.createdAt,
        };
      }
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          "Ungroup objects",
          group.workspaceId,
          { groups: { [group.id]: null }, objects: nextObjects },
          { groups: { [group.id]: group }, objects: previousObjects },
        ),
      );
    }

    case "region/create": {
      if (
        state.regions[action.region.id] ||
        !state.workspaces[action.region.workspaceId]
      ) {
        return state;
      }
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          `Create region “${action.region.name}”`,
          action.region.workspaceId,
          { regions: { [action.region.id]: action.region } },
          { regions: { [action.region.id]: null } },
        ),
      );
    }

    case "region/update": {
      const previous = state.regions[action.region.id];
      if (
        !previous ||
        previous.deletedAt ||
        previous.workspaceId !== action.region.workspaceId
      ) {
        return state;
      }
      const next = { ...action.region, updatedAt: action.meta.createdAt };
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          `Update region “${previous.name}”`,
          previous.workspaceId,
          { regions: { [previous.id]: next } },
          { regions: { [previous.id]: previous } },
        ),
      );
    }

    case "region/move": {
      const previous = state.regions[action.regionId];
      if (!previous || previous.deletedAt || previous.locked) return state;
      const delta = {
        x: action.position.x - previous.rect.x,
        y: action.position.y - previous.rect.y,
      };
      const next: Region = {
        ...previous,
        rect: { ...previous.rect, ...action.position },
        updatedAt: action.meta.createdAt,
      };
      const previousObjects: Record<string, CanvasObject> = {};
      const nextObjects: Record<string, CanvasObject> = {};
      if (action.moveContents !== false) {
        for (const object of Object.values(state.objects)) {
          if (
            object.regionId !== previous.id ||
            object.deletedAt ||
            object.locked
          ) {
            continue;
          }
          previousObjects[object.id] = object;
          nextObjects[object.id] = {
            ...object,
            position: {
              x: object.position.x + delta.x,
              y: object.position.y + delta.y,
            },
            updatedAt: action.meta.createdAt,
          };
        }
      }
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          `Move region “${previous.name}”`,
          previous.workspaceId,
          { regions: { [previous.id]: next }, objects: nextObjects },
          { regions: { [previous.id]: previous }, objects: previousObjects },
        ),
      );
    }

    case "region/resize": {
      const previous = state.regions[action.regionId];
      if (!previous || previous.deletedAt || previous.locked) return state;
      const next = {
        ...previous,
        rect: action.rect,
        updatedAt: action.meta.createdAt,
      };
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          `Resize region “${previous.name}”`,
          previous.workspaceId,
          { regions: { [previous.id]: next } },
          { regions: { [previous.id]: previous } },
        ),
      );
    }

    case "region/delete": {
      const previous = state.regions[action.regionId];
      if (!previous || previous.deletedAt) return state;
      const next = { ...previous, deletedAt: action.meta.createdAt };
      const entry: TrashEntry = {
        id: trashId("region", previous.id),
        entityKind: "region",
        entityId: previous.id,
        workspaceId: previous.workspaceId,
        title: previous.name,
        deletedAt: action.meta.createdAt,
      };
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          `Move region “${previous.name}” to trash`,
          previous.workspaceId,
          {
            regions: { [previous.id]: next },
            trash: { [entry.id]: entry },
          },
          {
            regions: { [previous.id]: previous },
            trash: { [entry.id]: null },
          },
        ),
      );
    }

    case "region/restore": {
      const previous = state.regions[action.regionId];
      if (!previous?.deletedAt) return state;
      const next: Region = {
        ...previous,
        deletedAt: undefined,
        updatedAt: action.meta.createdAt,
      };
      const removedTrash = matchingTrashPatch(state, "region", [previous.id]);
      const inverseTrash = Object.fromEntries(
        Object.keys(removedTrash).map((id) => [id, state.trash[id]]),
      );
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          `Restore region “${previous.name}”`,
          previous.workspaceId,
          {
            regions: { [previous.id]: next },
            trash: removedTrash,
          },
          {
            regions: { [previous.id]: previous },
            trash: inverseTrash,
          },
        ),
      );
    }

    case "connection/create": {
      const connection = action.connection;
      const source = state.objects[connection.sourceObjectId];
      const target = state.objects[connection.targetObjectId];
      if (
        state.connections[connection.id] ||
        !source ||
        !target ||
        source.deletedAt ||
        target.deletedAt ||
        source.workspaceId !== connection.workspaceId ||
        target.workspaceId !== connection.workspaceId ||
        source.id === target.id
      ) {
        return state;
      }
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          "Create connection",
          connection.workspaceId,
          { connections: { [connection.id]: connection } },
          { connections: { [connection.id]: null } },
        ),
      );
    }

    case "connection/update": {
      const previous = state.connections[action.connection.id];
      if (
        !previous ||
        previous.workspaceId !== action.connection.workspaceId ||
        !state.objects[action.connection.sourceObjectId] ||
        !state.objects[action.connection.targetObjectId]
      ) {
        return state;
      }
      const next = { ...action.connection, updatedAt: action.meta.createdAt };
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          "Update connection",
          previous.workspaceId,
          { connections: { [previous.id]: next } },
          { connections: { [previous.id]: previous } },
        ),
      );
    }

    case "connection/delete": {
      const previous = state.connections[action.connectionId];
      if (!previous) return state;
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          "Delete connection",
          previous.workspaceId,
          { connections: { [previous.id]: null } },
          { connections: { [previous.id]: previous } },
        ),
      );
    }

    case "selection/set": {
      if (action.selection.workspaceId !== state.activeWorkspaceId) return state;
      return { ...state, selection: action.selection };
    }

    case "selection/toggle-object": {
      const object = state.objects[action.objectId];
      if (
        !object ||
        object.deletedAt ||
        object.workspaceId !== state.activeWorkspaceId
      ) {
        return state;
      }
      const selected = state.selection.objectIds.includes(object.id);
      const objectIds = action.additive
        ? selected
          ? state.selection.objectIds.filter((id) => id !== object.id)
          : [...state.selection.objectIds, object.id]
        : selected && state.selection.objectIds.length === 1
          ? []
          : [object.id];
      return {
        ...state,
        selection: {
          workspaceId: state.activeWorkspaceId,
          objectIds,
          regionIds: [],
          connectionIds: [],
        },
      };
    }

    case "selection/clear":
      return {
        ...state,
        selection: {
          workspaceId: state.activeWorkspaceId,
          objectIds: [],
          regionIds: [],
          connectionIds: [],
        },
      };

    case "viewport/set": {
      if (!state.workspaces[action.workspaceId]) return state;
      const key = workspaceViewportKey(action.workspaceId, action.deviceId);
      return {
        ...state,
        viewports: {
          ...state.viewports,
          [key]: {
            workspaceId: action.workspaceId,
            deviceId: action.deviceId,
            viewport: {
              center: action.viewport.center,
              zoom: Math.min(8, Math.max(0.08, action.viewport.zoom)),
            },
            updatedAt: action.updatedAt,
          },
        },
      };
    }

    case "device-availability/request": {
      const object = state.objects[action.objectId];
      const device = state.devices[action.deviceId];
      if (
        !object ||
        object.deletedAt ||
        !device ||
        (object.kind !== "file" && object.kind !== "image")
      ) {
        return state;
      }
      const key = deviceAvailabilityKey(action.objectId, action.deviceId);
      const previous = state.deviceAvailability[key] ?? null;
      const next: DeviceAvailability = {
        objectId: action.objectId,
        deviceId: action.deviceId,
        desired: action.desired,
        actual:
          action.desired === "keep-local"
            ? previous?.actual === "available"
              ? "available"
              : "waiting"
            : previous?.actual === "cloud-only"
              ? "cloud-only"
              : "removed",
        bytesDownloaded: previous?.bytesDownloaded ?? 0,
        totalBytes: action.totalBytes,
        updatedAt: action.meta.createdAt,
      };
      return commitOperation(
        state,
        makeOperation(
          action.meta,
          action.desired === "keep-local"
            ? `Keep “${object.title}” on ${device.name}`
            : `Remove local copy of “${object.title}” from ${device.name}`,
          object.workspaceId,
          { deviceAvailability: { [key]: next } },
          { deviceAvailability: { [key]: previous } },
        ),
      );
    }

    case "device-availability/update-actual": {
      const key = deviceAvailabilityKey(action.objectId, action.deviceId);
      const previous = state.deviceAvailability[key];
      if (!previous) return state;
      return {
        ...state,
        deviceAvailability: {
          ...state.deviceAvailability,
          [key]: {
            ...previous,
            actual: action.actual,
            bytesDownloaded: Math.max(
              0,
              Math.min(action.bytesDownloaded, previous.totalBytes),
            ),
            updatedAt: action.updatedAt,
            error: action.error,
          },
        },
      };
    }

    case "transfer/upsert":
      return withTransferSummary({
        ...state,
        transfers: {
          ...state.transfers,
          [action.transfer.id]: action.transfer,
        },
      });

    case "transfer/update": {
      const previous = state.transfers[action.transferId];
      if (!previous) return state;
      return withTransferSummary({
        ...state,
        transfers: {
          ...state.transfers,
          [previous.id]: { ...previous, ...action.changes },
        },
      });
    }

    case "transfer/remove": {
      if (!state.transfers[action.transferId]) return state;
      const transfers = { ...state.transfers };
      delete transfers[action.transferId];
      return withTransferSummary({ ...state, transfers });
    }

    case "sync/update":
      return { ...state, sync: { ...state.sync, ...action.changes } };

    case "operation/apply-remote": {
      if (state.operations.some((operation) => operation.id === action.operation.id)) {
        return state;
      }
      const operation: OperationDescription = {
        ...action.operation,
        status: "remote",
      };
      const operations = [...state.operations, operation];
      const patched = applyDomainPatch(state, operation.forward);
      return {
        ...patched,
        revision: state.revision + 1,
        operations,
        sync: {
          ...state.sync,
          pendingOperationCount: pendingOperationCount(operations),
        },
      };
    }

    case "operation/mark": {
      const ids = new Set(action.operationIds);
      const operations = state.operations.map((operation) =>
        ids.has(operation.id)
          ? { ...operation, status: action.status, error: action.error }
          : operation,
      );
      const remaining = pendingOperationCount(operations);
      return {
        ...state,
        operations,
        sync: {
          ...state.sync,
          pendingOperationCount: remaining,
          metadata: {
            state:
              action.status === "failed"
                ? "failed"
                : remaining === 0
                  ? "synced"
                  : state.sync.metadata.state,
            updatedAt: action.updatedAt,
            error: action.status === "failed" ? action.error : undefined,
          },
          lastFullySyncedAt:
            remaining === 0 && action.status === "acknowledged"
              ? action.updatedAt
              : state.sync.lastFullySyncedAt,
        },
      };
    }

    case "operation/prune-acknowledged": {
      const keepLatest = Math.max(0, action.keepLatest ?? 100);
      const retainedAcknowledged = state.operations
        .filter((operation) => operation.status === "acknowledged")
        .slice(-keepLatest)
        .map((operation) => operation.id);
      const keep = new Set(retainedAcknowledged);
      const operations = state.operations.filter(
        (operation) =>
          operation.status !== "acknowledged" || keep.has(operation.id),
      );
      return { ...state, operations };
    }

    case "history/undo": {
      const target = state.history.undo.at(-1);
      if (!target) return state;
      const operation = makeOperation(
        action.meta,
        `Undo: ${target.label}`,
        target.workspaceId,
        target.inverse,
        target.forward,
        { undoOf: target.id },
      );
      if (state.operations.some((candidate) => candidate.id === operation.id)) {
        return state;
      }
      const operations = [...state.operations, operation];
      const patched = applyDomainPatch(state, operation.forward);
      return {
        ...patched,
        revision: state.revision + 1,
        operations,
        history: {
          undo: state.history.undo.slice(0, -1),
          redo: [...state.history.redo, target].slice(-HISTORY_LIMIT),
        },
        sync: {
          ...state.sync,
          local: { state: "saving", updatedAt: operation.createdAt },
          metadata: { state: "pending", updatedAt: operation.createdAt },
          pendingOperationCount: pendingOperationCount(operations),
        },
      };
    }

    case "history/redo": {
      const target = state.history.redo.at(-1);
      if (!target) return state;
      const operation = makeOperation(
        action.meta,
        `Redo: ${target.label}`,
        target.workspaceId,
        target.forward,
        target.inverse,
        { redoOf: target.id },
      );
      if (state.operations.some((candidate) => candidate.id === operation.id)) {
        return state;
      }
      const operations = [...state.operations, operation];
      const patched = applyDomainPatch(state, operation.forward);
      return {
        ...patched,
        revision: state.revision + 1,
        operations,
        history: {
          undo: [...state.history.undo, target].slice(-HISTORY_LIMIT),
          redo: state.history.redo.slice(0, -1),
        },
        sync: {
          ...state.sync,
          local: { state: "saving", updatedAt: operation.createdAt },
          metadata: { state: "pending", updatedAt: operation.createdAt },
          pendingOperationCount: pendingOperationCount(operations),
        },
      };
    }
  }
}

/**
 * Convenience helper for UI event handlers. Randomness and wall-clock time
 * stay outside the reducer, preserving reducer determinism.
 */
export function createActionMeta(
  deviceId: DeviceId,
  logicalTimestamp: number,
  createdAt = new Date().toISOString(),
): ActionMeta {
  const operationId =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `operation-${logicalTimestamp}-${createdAt}`;
  return { operationId, deviceId, createdAt, logicalTimestamp };
}

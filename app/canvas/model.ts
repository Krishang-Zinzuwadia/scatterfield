/**
 * Serializable client-side domain model for the Canvas workspace.
 *
 * The browser cache is intentionally not authoritative: these records mirror
 * data that can later be reconciled with the sync service. Keep this module
 * free of browser APIs so reducers, workers, and tests can share it.
 */

export type ISODateString = string;

export type WorkspaceId = string;
export type CanvasObjectId = string;
export type RegionId = string;
export type GroupId = string;
export type ConnectionId = string;
export type DeviceId = string;
export type TransferId = string;
export type TrashEntryId = string;
export type OperationId = string;
export type FileReferenceId = string;
export type FileVersionId = string;

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Point, Size {}

export interface Viewport {
  /** Canvas-space point at the visual center of the viewport. */
  center: Point;
  zoom: number;
}

export interface WorkspaceViewport {
  workspaceId: WorkspaceId;
  deviceId: DeviceId;
  viewport: Viewport;
  updatedAt: ISODateString;
}

export interface Workspace {
  id: WorkspaceId;
  name: string;
  ownerId: string;
  thumbnail?: string;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  deletedAt?: ISODateString;
}

export type LocalSaveState = "saving" | "saved" | "failed";
export type MetadataSyncState =
  | "pending"
  | "syncing"
  | "synced"
  | "conflict"
  | "failed";
export type CloudFileState =
  | "not-applicable"
  | "local-only"
  | "waiting-for-internet"
  | "uploading"
  | "available"
  | "failed";

export interface SyncDimension<TState extends string> {
  state: TState;
  updatedAt: ISODateString;
  error?: string;
}

/**
 * Saving locally, synchronizing metadata, and uploading file bytes are
 * deliberately separate. A note can be locally safe while metadata is still
 * pending, and a file card can be movable while its bytes are uploading.
 */
export interface SyncDimensions {
  local: SyncDimension<LocalSaveState>;
  metadata: SyncDimension<MetadataSyncState>;
  cloud: SyncDimension<CloudFileState>;
}

export type FileCategory =
  | "image"
  | "pdf"
  | "video"
  | "audio"
  | "archive"
  | "document"
  | "spreadsheet"
  | "presentation"
  | "code"
  | "text"
  | "folder"
  | "binary";

export interface FileAsset {
  referenceId: FileReferenceId;
  versionId: FileVersionId;
  name: string;
  mimeType: string;
  category: FileCategory;
  size: number;
  contentHash?: string;
  /** Key into an app-controlled local blob store, never an OS filesystem path. */
  localBlobKey?: string;
  /** Device-local multipart session used to continue an interrupted upload. */
  uploadSessionId?: string;
  previewUrl?: string;
  sync: SyncDimensions;
}

export interface CanvasObjectBase {
  id: CanvasObjectId;
  workspaceId: WorkspaceId;
  title: string;
  position: Point;
  size: Size;
  rotation: number;
  zIndex: number;
  regionId?: RegionId;
  groupId?: GroupId;
  tags: string[];
  locked: boolean;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  deletedAt?: ISODateString;
}

export interface NoteObject extends CanvasObjectBase {
  kind: "note";
  content: {
    format: "plain" | "markdown" | "rich-text";
    text: string;
  };
}

export interface LinkObject extends CanvasObjectBase {
  kind: "link";
  content: {
    url: string;
    description?: string;
    faviconUrl?: string;
  };
}

export interface ImageObject extends CanvasObjectBase {
  kind: "image";
  content: {
    file: FileAsset;
    alt?: string;
    dominantColor?: string;
  };
}

export interface FileObject extends CanvasObjectBase {
  kind: "file";
  content: {
    file: FileAsset;
  };
}

export interface DeviceInboxObject extends CanvasObjectBase {
  kind: "device-inbox";
  content: {
    deviceId: DeviceId;
  };
}

export type CanvasObject =
  | NoteObject
  | LinkObject
  | ImageObject
  | FileObject
  | DeviceInboxObject;

export interface Region {
  id: RegionId;
  workspaceId: WorkspaceId;
  name: string;
  rect: Rect;
  color: string;
  zIndex: number;
  locked: boolean;
  collapsed: boolean;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  deletedAt?: ISODateString;
}

export interface CanvasGroup {
  id: GroupId;
  workspaceId: WorkspaceId;
  name?: string;
  objectIds: CanvasObjectId[];
  collapsed: boolean;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export type ConnectionDirection = "none" | "forward" | "backward";

export interface Connection {
  id: ConnectionId;
  workspaceId: WorkspaceId;
  sourceObjectId: CanvasObjectId;
  targetObjectId: CanvasObjectId;
  direction: ConnectionDirection;
  label?: string;
  hidden: boolean;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export type DeviceKind = "desktop" | "laptop" | "phone" | "tablet" | "web";
export type DevicePlatform =
  | "windows"
  | "macos"
  | "linux"
  | "ios"
  | "android"
  | "web";

export interface Device {
  id: DeviceId;
  name: string;
  kind: DeviceKind;
  platform: DevicePlatform;
  current: boolean;
  trusted: boolean;
  online: boolean;
  lastSeenAt: ISODateString;
  localStorageUsed: number;
  localStorageLimit?: number;
}

export type DesiredAvailability = "cloud-only" | "keep-local";
export type ActualAvailability =
  | "cloud-only"
  | "waiting"
  | "downloading"
  | "available"
  | "paused"
  | "failed"
  | "removed";

export interface DeviceAvailability {
  objectId: CanvasObjectId;
  deviceId: DeviceId;
  desired: DesiredAvailability;
  actual: ActualAvailability;
  bytesDownloaded: number;
  totalBytes: number;
  updatedAt: ISODateString;
  error?: string;
}

export type TransferDirection = "upload" | "download";
export type TransferState =
  | "queued"
  | "running"
  | "paused"
  | "completed"
  | "cancelled"
  | "failed";

export interface Transfer {
  id: TransferId;
  workspaceId: WorkspaceId;
  objectId: CanvasObjectId;
  deviceId: DeviceId;
  direction: TransferDirection;
  state: TransferState;
  bytesTransferred: number;
  totalBytes: number;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  error?: string;
}

export type TrashEntityKind = "workspace" | "object" | "region";

export interface TrashEntry {
  id: TrashEntryId;
  entityKind: TrashEntityKind;
  entityId: WorkspaceId | CanvasObjectId | RegionId;
  workspaceId?: WorkspaceId;
  title: string;
  deletedAt: ISODateString;
  originalRegionId?: RegionId;
}

export interface SelectionState {
  workspaceId: WorkspaceId;
  objectIds: CanvasObjectId[];
  regionIds: RegionId[];
  connectionIds: ConnectionId[];
}

export type ConnectivityState = "online" | "offline";

export interface SyncOverview {
  connectivity: ConnectivityState;
  local: SyncDimension<LocalSaveState>;
  metadata: SyncDimension<MetadataSyncState>;
  pendingOperationCount: number;
  activeTransferCount: number;
  lastFullySyncedAt?: ISODateString;
}

export type OperationStatus =
  | "pending"
  | "syncing"
  | "acknowledged"
  | "failed"
  | "remote";

export interface ActionMeta {
  operationId: OperationId;
  deviceId: DeviceId;
  createdAt: ISODateString;
  logicalTimestamp: number;
}

type EntityPatch<T> = Record<string, T | null>;

/** A serializable before/after patch that can be replayed or inverted. */
export interface DomainPatch {
  workspaces?: EntityPatch<Workspace>;
  objects?: EntityPatch<CanvasObject>;
  regions?: EntityPatch<Region>;
  groups?: EntityPatch<CanvasGroup>;
  connections?: EntityPatch<Connection>;
  deviceAvailability?: EntityPatch<DeviceAvailability>;
  trash?: EntityPatch<TrashEntry>;
  viewports?: EntityPatch<WorkspaceViewport>;
}

export interface OperationDescription {
  id: OperationId;
  workspaceId?: WorkspaceId;
  deviceId: DeviceId;
  label: string;
  forward: DomainPatch;
  inverse: DomainPatch;
  createdAt: ISODateString;
  logicalTimestamp: number;
  status: OperationStatus;
  undoOf?: OperationId;
  redoOf?: OperationId;
  error?: string;
}

export interface HistoryState {
  undo: OperationDescription[];
  redo: OperationDescription[];
}

export interface CanvasState {
  schemaVersion: 1;
  revision: number;
  ownerId: string;
  currentDeviceId: DeviceId;
  activeWorkspaceId: WorkspaceId;
  workspaces: Record<WorkspaceId, Workspace>;
  objects: Record<CanvasObjectId, CanvasObject>;
  regions: Record<RegionId, Region>;
  groups: Record<GroupId, CanvasGroup>;
  connections: Record<ConnectionId, Connection>;
  devices: Record<DeviceId, Device>;
  deviceAvailability: Record<string, DeviceAvailability>;
  transfers: Record<TransferId, Transfer>;
  trash: Record<TrashEntryId, TrashEntry>;
  viewports: Record<string, WorkspaceViewport>;
  selection: SelectionState;
  sync: SyncOverview;
  operations: OperationDescription[];
  history: HistoryState;
}

export function deviceAvailabilityKey(
  objectId: CanvasObjectId,
  deviceId: DeviceId,
): string {
  return `${objectId}:${deviceId}`;
}

export function workspaceViewportKey(
  workspaceId: WorkspaceId,
  deviceId: DeviceId,
): string {
  return `${workspaceId}:${deviceId}`;
}

const DEMO_TIME = "2026-08-01T12:00:00.000Z";
const DEMO_WORKSPACE_ID = "workspace-project-atlas";
const DEMO_DEVICE_ID = "device-laptop";
const DEMO_PHONE_ID = "device-phone";

function syncedDimensions(): SyncDimensions {
  return {
    local: { state: "saved", updatedAt: DEMO_TIME },
    metadata: { state: "synced", updatedAt: DEMO_TIME },
    cloud: { state: "available", updatedAt: DEMO_TIME },
  };
}

/** Returns a fresh state object suitable for demos, tests, and first launch. */
export function createSeededCanvasState(): CanvasState {
  const researchRegion: Region = {
    id: "region-research",
    workspaceId: DEMO_WORKSPACE_ID,
    name: "Research",
    rect: { x: -420, y: -250, width: 740, height: 470 },
    color: "#dce8df",
    zIndex: 0,
    locked: false,
    collapsed: false,
    createdAt: DEMO_TIME,
    updatedAt: DEMO_TIME,
  };

  const buildRegion: Region = {
    id: "region-build",
    workspaceId: DEMO_WORKSPACE_ID,
    name: "Build",
    rect: { x: 390, y: -120, width: 620, height: 430 },
    color: "#e7e1d5",
    zIndex: 0,
    locked: false,
    collapsed: false,
    createdAt: DEMO_TIME,
    updatedAt: DEMO_TIME,
  };

  const note: NoteObject = {
    id: "object-architecture-note",
    workspaceId: DEMO_WORKSPACE_ID,
    kind: "note",
    title: "Architecture notes",
    position: { x: -330, y: -120 },
    size: { width: 250, height: 180 },
    rotation: 0,
    zIndex: 2,
    regionId: researchRegion.id,
    tags: ["backend"],
    locked: false,
    content: {
      format: "markdown",
      text: "## Sync contract\n\n- Save locally first\n- Upload in the background\n- Never hide a conflict",
    },
    createdAt: DEMO_TIME,
    updatedAt: DEMO_TIME,
  };

  const link: LinkObject = {
    id: "object-api-reference",
    workspaceId: DEMO_WORKSPACE_ID,
    kind: "link",
    title: "API reference",
    position: { x: 10, y: -70 },
    size: { width: 230, height: 128 },
    rotation: 0,
    zIndex: 3,
    regionId: researchRegion.id,
    tags: ["reference"],
    locked: false,
    content: {
      url: "https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API",
      description: "Offline storage reference",
    },
    createdAt: DEMO_TIME,
    updatedAt: DEMO_TIME,
  };

  const file: FileObject = {
    id: "object-release-archive",
    workspaceId: DEMO_WORKSPACE_ID,
    kind: "file",
    title: "release-candidate.zip",
    position: { x: 510, y: 35 },
    size: { width: 270, height: 168 },
    rotation: 0,
    zIndex: 2,
    regionId: buildRegion.id,
    tags: ["release"],
    locked: false,
    content: {
      file: {
        referenceId: "file-reference-release",
        versionId: "file-version-release-v3",
        name: "release-candidate.zip",
        mimeType: "application/zip",
        category: "archive",
        size: 428_000_000,
        contentHash: "demo-sha256-release-candidate",
        sync: syncedDimensions(),
      },
    },
    createdAt: DEMO_TIME,
    updatedAt: DEMO_TIME,
  };

  const workspace: Workspace = {
    id: DEMO_WORKSPACE_ID,
    name: "Project Atlas",
    ownerId: "demo-user",
    createdAt: DEMO_TIME,
    updatedAt: DEMO_TIME,
  };

  const laptop: Device = {
    id: DEMO_DEVICE_ID,
    name: "Studio laptop",
    kind: "laptop",
    platform: "windows",
    current: true,
    trusted: true,
    online: true,
    lastSeenAt: DEMO_TIME,
    localStorageUsed: 1_620_000_000,
    localStorageLimit: 20_000_000_000,
  };

  const phone: Device = {
    id: DEMO_PHONE_ID,
    name: "Phone",
    kind: "phone",
    platform: "android",
    current: false,
    trusted: true,
    online: true,
    lastSeenAt: DEMO_TIME,
    localStorageUsed: 428_000_000,
    localStorageLimit: 5_000_000_000,
  };

  const availability: DeviceAvailability = {
    objectId: file.id,
    deviceId: laptop.id,
    desired: "keep-local",
    actual: "available",
    bytesDownloaded: file.content.file.size,
    totalBytes: file.content.file.size,
    updatedAt: DEMO_TIME,
  };

  return {
    schemaVersion: 1,
    revision: 0,
    ownerId: workspace.ownerId,
    currentDeviceId: laptop.id,
    activeWorkspaceId: workspace.id,
    workspaces: { [workspace.id]: workspace },
    objects: {
      [note.id]: note,
      [link.id]: link,
      [file.id]: file,
    },
    regions: {
      [researchRegion.id]: researchRegion,
      [buildRegion.id]: buildRegion,
    },
    groups: {},
    connections: {
      "connection-note-file": {
        id: "connection-note-file",
        workspaceId: workspace.id,
        sourceObjectId: note.id,
        targetObjectId: file.id,
        direction: "forward",
        label: "ships as",
        hidden: false,
        createdAt: DEMO_TIME,
        updatedAt: DEMO_TIME,
      },
    },
    devices: { [laptop.id]: laptop, [phone.id]: phone },
    deviceAvailability: {
      [deviceAvailabilityKey(file.id, laptop.id)]: availability,
    },
    transfers: {},
    trash: {},
    viewports: {
      [workspaceViewportKey(workspace.id, laptop.id)]: {
        workspaceId: workspace.id,
        deviceId: laptop.id,
        viewport: { center: { x: 260, y: 20 }, zoom: 0.82 },
        updatedAt: DEMO_TIME,
      },
    },
    selection: {
      workspaceId: workspace.id,
      objectIds: [],
      regionIds: [],
      connectionIds: [],
    },
    sync: {
      connectivity: "online",
      local: { state: "saved", updatedAt: DEMO_TIME },
      metadata: { state: "synced", updatedAt: DEMO_TIME },
      pendingOperationCount: 0,
      activeTransferCount: 0,
      lastFullySyncedAt: DEMO_TIME,
    },
    operations: [],
    history: { undo: [], redo: [] },
  };
}

/**
 * Creates an empty, install-specific workspace for a real first launch.
 * The caller supplies the random token so this domain module remains usable in
 * deterministic tests and non-browser runtimes.
 */
export function createFreshCanvasState(
  installationToken: string,
  createdAt: ISODateString,
): CanvasState {
  const token = installationToken.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 72);
  if (!token) throw new Error("A non-empty installation token is required.");

  const workspaceId = `workspace-${token}`;
  const deviceId = `device-${token}`;
  const workspace: Workspace = {
    id: workspaceId,
    name: "My workspace",
    ownerId: "local-user",
    createdAt,
    updatedAt: createdAt,
  };
  const device: Device = {
    id: deviceId,
    name: "This device",
    kind: "web",
    platform: "web",
    current: true,
    trusted: true,
    online: true,
    lastSeenAt: createdAt,
    localStorageUsed: 0,
  };

  return {
    schemaVersion: 1,
    revision: 0,
    ownerId: workspace.ownerId,
    currentDeviceId: device.id,
    activeWorkspaceId: workspace.id,
    workspaces: { [workspace.id]: workspace },
    objects: {},
    regions: {},
    groups: {},
    connections: {},
    devices: { [device.id]: device },
    deviceAvailability: {},
    transfers: {},
    trash: {},
    viewports: {
      [workspaceViewportKey(workspace.id, device.id)]: {
        workspaceId: workspace.id,
        deviceId: device.id,
        viewport: { center: { x: 0, y: 0 }, zoom: 1 },
        updatedAt: createdAt,
      },
    },
    selection: {
      workspaceId: workspace.id,
      objectIds: [],
      regionIds: [],
      connectionIds: [],
    },
    sync: {
      connectivity: "online",
      local: { state: "saved", updatedAt: createdAt },
      metadata: { state: "pending", updatedAt: createdAt },
      pendingOperationCount: 0,
      activeTransferCount: 0,
    },
    operations: [],
    history: { undo: [], redo: [] },
  };
}

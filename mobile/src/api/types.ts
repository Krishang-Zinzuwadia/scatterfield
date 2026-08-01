export type UserIdentity = {
  id: string;
  email: string;
  displayName: string;
  localPreview: boolean;
};

export type AuthConfig = {
  baseUrl: string;
  accessToken: string;
  user: UserIdentity;
  deviceId: string;
};

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

export type Workspace = {
  id: string;
  name: string;
  ownerId?: string;
  thumbnail?: string;
  createdAt: string | number;
  updatedAt: string | number;
  deletedAt?: string | number;
};

export type FileAsset = {
  referenceId: string;
  versionId: string;
  name: string;
  mimeType: string;
  category: string;
  size: number;
  contentHash?: string;
  previewUrl?: string;
  sync?: unknown;
};

export type CanvasObject = {
  id: string;
  workspaceId: string;
  kind: "note" | "link" | "image" | "file" | "device-inbox";
  title: string;
  position: Point;
  size: Size;
  rotation: number;
  zIndex: number;
  regionId?: string;
  groupId?: string;
  tags: string[];
  locked: boolean;
  content: Record<string, unknown> & {
    text?: string;
    url?: string;
    description?: string;
    file?: FileAsset;
  };
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
};

export type Region = {
  id: string;
  workspaceId: string;
  name: string;
  rect: { x: number; y: number; width: number; height: number };
  color: string;
  collapsed?: boolean;
  deletedAt?: string;
};

export type CanvasSnapshot = {
  schemaVersion: 1;
  revision: number;
  ownerId: string;
  currentDeviceId: string;
  activeWorkspaceId: string;
  workspaces: Record<string, Workspace>;
  objects: Record<string, CanvasObject>;
  regions: Record<string, Region>;
  devices: Record<string, unknown>;
  sync?: Record<string, unknown>;
  [key: string]: unknown;
};

export type AccountEnvelope = {
  snapshot: CanvasSnapshot;
  version: number;
  createdAt: number;
  updatedAt: number;
};

export type FileMetadata = {
  id: string;
  workspaceId: string;
  displayName: string;
  status: string;
  currentVersionId: string | null;
  contentHash: string | null;
  size: number | null;
  mimeType: string | null;
  createdByDeviceId: string | null;
  versionCreatedAt: number | null;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  downloadUrl: string | null;
};

export type DeviceRecord = {
  id: string;
  name: string;
  platform: "windows" | "macos" | "linux" | "ios" | "android" | "web";
  trusted: boolean;
  status: "online" | "offline" | "syncing" | "error";
  lastActiveAt: number;
  localStorageLimit: number | null;
  createdAt: number;
};

export type DeviceAvailability = {
  deviceId: string;
  fileReferenceId: string;
  desiredState: "cloud_only" | "keep_local";
  actualState:
    | "cloud_only"
    | "waiting"
    | "downloading"
    | "available"
    | "paused"
    | "failed"
    | "removed";
  actualVersionId: string | null;
  currentVersionId: string | null;
  bytesDownloaded: number;
  updatedAt: number | null;
};

export type UploadSession = {
  id: string;
  fileReferenceId: string;
  versionId: string;
  chunkSize: number;
  expiresAt: number;
};

export type UploadedFile = {
  id: string;
  versionId: string;
  displayName: string;
  mimeType: string;
  size: number;
  contentHash: string;
  status: string;
  downloadUrl?: string;
  createdAt: number;
};

export function isCanvasSnapshot(value: unknown): value is CanvasSnapshot {
  if (!isRecord(value)) return false;
  return (
    value.schemaVersion === 1 &&
    typeof value.revision === "number" &&
    typeof value.ownerId === "string" &&
    typeof value.currentDeviceId === "string" &&
    typeof value.activeWorkspaceId === "string" &&
    isRecord(value.workspaces) &&
    isRecord(value.objects) &&
    isRecord(value.regions) &&
    isRecord(value.devices)
  );
}

export function isAccountEnvelope(value: unknown): value is AccountEnvelope {
  if (!isRecord(value)) return false;
  return (
    isCanvasSnapshot(value.snapshot) &&
    typeof value.version === "number" &&
    Number.isInteger(value.version) &&
    typeof value.createdAt === "number" &&
    typeof value.updatedAt === "number"
  );
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}


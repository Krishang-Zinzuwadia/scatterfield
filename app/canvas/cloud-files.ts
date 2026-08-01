import type {
  ActualAvailability,
  DesiredAvailability,
  DeviceId,
  FileReferenceId,
  FileVersionId,
  WorkspaceId,
} from "./model";

export interface CloudFile {
  id: FileReferenceId;
  workspaceId: WorkspaceId;
  displayName: string;
  status: string;
  currentVersionId: FileVersionId | null;
  contentHash: string | null;
  size: number | null;
  mimeType: string | null;
  createdByDeviceId: DeviceId | null;
  versionCreatedAt: number | null;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  downloadUrl: string | null;
}

export interface CloudFileListResult {
  filters: { workspaceId: WorkspaceId | null; trash: boolean };
  files: CloudFile[];
}

export interface CloudFileListOptions {
  workspaceId?: WorkspaceId;
  trash?: boolean;
  /** Applied locally to the owner-scoped API result. */
  search?: string;
  signal?: AbortSignal;
}

export interface CloudFileVersion {
  id: FileVersionId;
  contentHash: string;
  size: number;
  mimeType: string;
  createdByDeviceId: DeviceId | null;
  createdAt: number;
  current: boolean;
}

export interface RestoredFileVersion {
  restored: true;
  fileId: FileReferenceId;
  workspaceId: WorkspaceId;
  versionId: FileVersionId;
  updatedAt: number;
}

export interface RestoredFile {
  restored: true;
  id: FileReferenceId;
  updatedAt: number;
}

export interface DeviceFilePolicy {
  deviceId: DeviceId;
  fileReferenceId: FileReferenceId;
  desiredState: DesiredAvailability;
  actualState: ActualAvailability;
  actualVersionId: FileVersionId | null;
  currentVersionId: FileVersionId | null;
  bytesDownloaded: number;
  updatedAt: number | null;
}

export interface DeviceFilePolicyUpdate {
  desiredState?: DesiredAvailability;
  actualState?: ActualAvailability;
  actualVersionId?: FileVersionId | null;
  bytesDownloaded?: number;
}

export interface DeviceFileRequest extends DeviceFilePolicy {
  file: {
    id: FileReferenceId;
    workspaceId: WorkspaceId;
    displayName: string;
    currentVersionId: FileVersionId | null;
    contentHash: string | null;
    size: number | null;
    mimeType: string | null;
    downloadUrl: string | null;
  };
}

export interface CloudFilesClientOptions {
  baseUrl?: string;
  fetch?: CloudFilesFetch;
}

export type CloudFilesFetch = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export class CloudFilesError extends Error {
  readonly code: string;
  readonly status: number | null;
  readonly retryable: boolean;

  constructor(
    message: string,
    options: {
      code: string;
      status?: number | null;
      retryable?: boolean;
      cause?: unknown;
    },
  ) {
    super(message, { cause: options.cause });
    this.name = "CloudFilesError";
    this.code = options.code;
    this.status = options.status ?? null;
    this.retryable = options.retryable ?? false;
  }
}

export class CloudFilesClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: CloudFilesFetch;

  constructor(options: CloudFilesClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? "").replace(/\/$/, "");
    const fetchImpl = options.fetch ?? globalThis.fetch?.bind(globalThis);
    if (!fetchImpl) {
      throw new CloudFilesError("File sync is unavailable in this browser.", {
        code: "fetch_unavailable",
      });
    }
    this.fetchImpl = fetchImpl;
  }

  async listFiles(options: CloudFileListOptions = {}): Promise<CloudFileListResult> {
    const query = new URLSearchParams();
    if (options.workspaceId) query.set("workspaceId", options.workspaceId);
    if (options.trash !== undefined) query.set("trash", String(options.trash));
    const suffix = query.size ? `?${query}` : "";
    const result = await this.requestJson(
      `/api/files${suffix}`,
      { method: "GET", signal: options.signal },
      parseFileList,
    );
    const search = options.search?.trim().toLocaleLowerCase();
    if (!search) return result;
    return {
      ...result,
      files: result.files.filter((file) => fileMatchesSearch(file, search)),
    };
  }

  searchFiles(
    search: string,
    options: Omit<CloudFileListOptions, "search"> = {},
  ): Promise<CloudFileListResult> {
    return this.listFiles({ ...options, search });
  }

  async getFileMetadata(
    fileId: FileReferenceId,
    signal?: AbortSignal,
  ): Promise<CloudFile> {
    const result = await this.requestJson(
      `/api/files/${pathId(fileId)}/metadata`,
      { method: "GET", signal },
      parseFileEnvelope,
    );
    return result.file;
  }

  async listFileVersions(
    fileId: FileReferenceId,
    signal?: AbortSignal,
  ): Promise<CloudFileVersion[]> {
    const result = await this.requestJson(
      `/api/files/${pathId(fileId)}/versions`,
      { method: "GET", signal },
      parseVersionList,
    );
    return result.versions;
  }

  restoreFileVersion(
    fileId: FileReferenceId,
    versionId: FileVersionId,
    signal?: AbortSignal,
  ): Promise<RestoredFileVersion> {
    return this.requestJson(
      `/api/files/${pathId(fileId)}/versions/${pathId(versionId)}/restore`,
      { method: "POST", signal },
      parseRestoredFileVersion,
    );
  }

  async softDeleteFile(
    fileId: FileReferenceId,
    signal?: AbortSignal,
  ): Promise<void> {
    await this.requestVoid(`/api/files/${pathId(fileId)}`, {
      method: "DELETE",
      signal,
    });
  }

  restoreFile(
    fileId: FileReferenceId,
    signal?: AbortSignal,
  ): Promise<RestoredFile> {
    return this.requestJson(
      `/api/files/${pathId(fileId)}/restore`,
      { method: "POST", signal },
      parseRestoredFile,
    );
  }

  async getDeviceFilePolicy(
    deviceId: DeviceId,
    fileReferenceId: FileReferenceId,
    signal?: AbortSignal,
  ): Promise<DeviceFilePolicy> {
    const result = await this.requestJson(
      `/api/devices/${pathId(deviceId)}/files/${pathId(fileReferenceId)}`,
      { method: "GET", signal },
      parseDevicePolicyEnvelope,
    );
    return result.availability;
  }

  async listDeviceFileRequests(
    deviceId: DeviceId,
    signal?: AbortSignal,
  ): Promise<DeviceFileRequest[]> {
    const result = await this.requestJson(
      `/api/devices/${pathId(deviceId)}/files`,
      { method: "GET", signal },
      parseDeviceFileRequests,
    );
    return result.requests;
  }

  async updateDeviceFilePolicy(
    deviceId: DeviceId,
    fileReferenceId: FileReferenceId,
    update: DeviceFilePolicyUpdate,
    signal?: AbortSignal,
  ): Promise<DeviceFilePolicy> {
    const body = serializeDevicePolicyUpdate(update);
    if (Object.keys(body).length === 0) {
      throw new CloudFilesError("Choose a file availability change first.", {
        code: "invalid_policy_update",
      });
    }
    const result = await this.requestJson(
      `/api/devices/${pathId(deviceId)}/files/${pathId(fileReferenceId)}`,
      {
        method: "PUT",
        signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
      parseDevicePolicyEnvelope,
    );
    return result.availability;
  }

  private async requestVoid(path: string, init: RequestInit): Promise<void> {
    const response = await this.fetchResponse(path, init);
    if (!response.ok) throw await responseError(response);
    if (response.status !== 204) {
      throw invalidResponseError(response.status);
    }
  }

  private async requestJson<T>(
    path: string,
    init: RequestInit,
    parse: (value: unknown) => T | null,
  ): Promise<T> {
    const response = await this.fetchResponse(path, init);
    if (!response.ok) throw await responseError(response);
    const value = await responseJson(response);
    const parsed = value.ok ? parse(value.value) : null;
    if (!parsed) {
      throw invalidResponseError(response.status);
    }
    return parsed;
  }

  private async fetchResponse(path: string, init: RequestInit): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set("accept", "application/json");
    try {
      return await this.fetchImpl(`${this.baseUrl}${path}`, {
        credentials: "same-origin",
        ...init,
        headers,
      });
    } catch (error) {
      if (init.signal?.aborted || isAbortError(error)) {
        throw new CloudFilesError("The file request was cancelled.", {
          code: "request_cancelled",
          cause: error,
        });
      }
      throw new CloudFilesError(
        "Couldn’t connect to Scatterfield. Check your connection and try again.",
        {
          code: "network_error",
          retryable: true,
          cause: error,
        },
      );
    }
  }
}

export function createCloudFilesClient(
  options: CloudFilesClientOptions = {},
): CloudFilesClient {
  return new CloudFilesClient(options);
}

function pathId(id: string): string {
  return encodeURIComponent(id);
}

function fileMatchesSearch(file: CloudFile, search: string): boolean {
  return [
    file.displayName,
    file.id,
    file.mimeType ?? "",
    file.status,
    file.contentHash ?? "",
  ].some((field) => field.toLocaleLowerCase().includes(search));
}

function parseFileList(value: unknown): CloudFileListResult | null {
  if (!isRecord(value) || !isRecord(value.filters) || !Array.isArray(value.files)) {
    return null;
  }
  const workspaceId = value.filters.workspaceId;
  if (!isNullableString(workspaceId) || typeof value.filters.trash !== "boolean") {
    return null;
  }
  const files = parseArray(value.files, parseCloudFile);
  return files
    ? { filters: { workspaceId, trash: value.filters.trash }, files }
    : null;
}

function parseFileEnvelope(value: unknown): { file: CloudFile } | null {
  if (!isRecord(value)) return null;
  const file = parseCloudFile(value.file);
  return file ? { file } : null;
}

function parseCloudFile(value: unknown): CloudFile | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.workspaceId !== "string" ||
    typeof value.displayName !== "string" ||
    typeof value.status !== "string" ||
    !isNullableString(value.currentVersionId) ||
    !isNullableString(value.contentHash) ||
    !isNullableNumber(value.size) ||
    !isNullableString(value.mimeType) ||
    !isNullableString(value.createdByDeviceId) ||
    !isNullableNumber(value.versionCreatedAt) ||
    !isFiniteNumber(value.createdAt) ||
    !isFiniteNumber(value.updatedAt) ||
    !isNullableNumber(value.deletedAt) ||
    !isNullableString(value.downloadUrl)
  ) {
    return null;
  }
  return value as unknown as CloudFile;
}

function parseVersionList(
  value: unknown,
): { versions: CloudFileVersion[] } | null {
  if (!isRecord(value) || !Array.isArray(value.versions)) return null;
  const versions = parseArray(value.versions, parseCloudFileVersion);
  return versions ? { versions } : null;
}

function parseCloudFileVersion(value: unknown): CloudFileVersion | null {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.contentHash !== "string" ||
    !isFiniteNumber(value.size) ||
    typeof value.mimeType !== "string" ||
    !isNullableString(value.createdByDeviceId) ||
    !isFiniteNumber(value.createdAt) ||
    typeof value.current !== "boolean"
  ) {
    return null;
  }
  return value as unknown as CloudFileVersion;
}

function parseRestoredFileVersion(value: unknown): RestoredFileVersion | null {
  if (
    !isRecord(value) ||
    value.restored !== true ||
    typeof value.fileId !== "string" ||
    typeof value.workspaceId !== "string" ||
    typeof value.versionId !== "string" ||
    !isFiniteNumber(value.updatedAt)
  ) {
    return null;
  }
  return value as unknown as RestoredFileVersion;
}

function parseRestoredFile(value: unknown): RestoredFile | null {
  if (
    !isRecord(value) ||
    value.restored !== true ||
    typeof value.id !== "string" ||
    !isFiniteNumber(value.updatedAt)
  ) {
    return null;
  }
  return value as unknown as RestoredFile;
}

function parseDevicePolicyEnvelope(
  value: unknown,
): { availability: DeviceFilePolicy } | null {
  if (!isRecord(value) || !isRecord(value.availability)) return null;
  const policy = value.availability;
  const desiredState = parseDesiredState(policy.desiredState);
  const actualState = parseActualState(policy.actualState);
  if (
    !desiredState ||
    !actualState ||
    typeof policy.deviceId !== "string" ||
    typeof policy.fileReferenceId !== "string" ||
    !isNullableString(policy.actualVersionId) ||
    !isNullableString(policy.currentVersionId) ||
    !isNonNegativeSafeInteger(policy.bytesDownloaded) ||
    !isNullableNumber(policy.updatedAt)
  ) {
    return null;
  }
  return {
    availability: {
      deviceId: policy.deviceId,
      fileReferenceId: policy.fileReferenceId,
      desiredState,
      actualState,
      actualVersionId: policy.actualVersionId,
      currentVersionId: policy.currentVersionId,
      bytesDownloaded: policy.bytesDownloaded,
      updatedAt: policy.updatedAt,
    },
  };
}

function parseDeviceFileRequests(
  value: unknown,
): { requests: DeviceFileRequest[] } | null {
  if (!isRecord(value) || !Array.isArray(value.requests)) return null;
  const requests = parseArray(value.requests, (entry): DeviceFileRequest | null => {
    if (!isRecord(entry) || !isRecord(entry.file)) return null;
    const policy = parseDevicePolicyEnvelope({ availability: entry })?.availability;
    const file = entry.file;
    if (
      !policy ||
      typeof file.id !== "string" ||
      typeof file.workspaceId !== "string" ||
      typeof file.displayName !== "string" ||
      !isNullableString(file.currentVersionId) ||
      !isNullableString(file.contentHash) ||
      !isNullableNumber(file.size) ||
      !isNullableString(file.mimeType) ||
      !isNullableString(file.downloadUrl)
    ) {
      return null;
    }
    return {
      ...policy,
      file: {
        id: file.id,
        workspaceId: file.workspaceId,
        displayName: file.displayName,
        currentVersionId: file.currentVersionId,
        contentHash: file.contentHash,
        size: file.size,
        mimeType: file.mimeType,
        downloadUrl: file.downloadUrl,
      },
    };
  });
  return requests ? { requests } : null;
}

function serializeDevicePolicyUpdate(
  update: DeviceFilePolicyUpdate,
): Record<string, unknown> {
  return {
    ...(update.desiredState
      ? { desiredState: serializeDesiredState(update.desiredState) }
      : {}),
    ...(update.actualState
      ? { actualState: serializeActualState(update.actualState) }
      : {}),
    ...(Object.prototype.hasOwnProperty.call(update, "actualVersionId")
      ? { actualVersionId: update.actualVersionId }
      : {}),
    ...(update.bytesDownloaded !== undefined
      ? { bytesDownloaded: update.bytesDownloaded }
      : {}),
  };
}

function parseDesiredState(value: unknown): DesiredAvailability | null {
  if (value === "cloud_only") return "cloud-only";
  if (value === "keep_local") return "keep-local";
  return null;
}

function serializeDesiredState(value: DesiredAvailability): string {
  return value === "cloud-only" ? "cloud_only" : "keep_local";
}

function parseActualState(value: unknown): ActualAvailability | null {
  if (value === "cloud_only") return "cloud-only";
  if (
    value === "waiting" ||
    value === "downloading" ||
    value === "available" ||
    value === "paused" ||
    value === "failed" ||
    value === "removed"
  ) {
    return value;
  }
  return null;
}

function serializeActualState(value: ActualAvailability): string {
  return value === "cloud-only" ? "cloud_only" : value;
}

async function responseError(response: Response): Promise<CloudFilesError> {
  const parsed = await responseJson(response);
  const code =
    parsed.ok && isRecord(parsed.value) && typeof parsed.value.error === "string"
      ? parsed.value.error
      : "http_error";
  return new CloudFilesError(errorMessage(code, response.status), {
    code,
    status: response.status,
    retryable: response.status === 429 || response.status >= 500,
  });
}

function invalidResponseError(status: number): CloudFilesError {
  return new CloudFilesError(
    "Scatterfield returned an unexpected response. Please try again.",
    {
      code: "invalid_response",
      status,
      retryable: status >= 500,
    },
  );
}

function errorMessage(code: string, status: number): string {
  const known: Record<string, string> = {
    authentication_required: "Sign in to access your synchronized files.",
    file_not_found: "This file could not be found.",
    file_or_version_not_found: "That file version is no longer available.",
    file_bytes_missing: "The file record exists, but its cloud copy is unavailable.",
    availability_target_not_found: "That file or device could not be found.",
    file_version_not_found: "That file version is no longer available.",
    file_not_available: "Wait for the file upload to finish before keeping it offline.",
    invalid_download_progress: "The saved download progress is not valid for this file.",
    invalid_availability: "Choose a valid availability setting and try again.",
  };
  if (known[code]) return known[code];
  if (status === 401) return "Sign in to access your synchronized files.";
  if (status === 403) return "You don’t have access to this file.";
  if (status === 404) return "The requested file could not be found.";
  if (status === 409) return "The file changed elsewhere. Refresh and try again.";
  if (status === 429) return "File sync is busy. Please wait a moment and try again.";
  if (status >= 500) return "File sync is temporarily unavailable. Please try again.";
  return "The file request couldn’t be completed. Please try again.";
}

async function responseJson(
  response: Response,
): Promise<{ ok: true; value: unknown } | { ok: false }> {
  const contentType = response.headers.get("content-type")?.toLocaleLowerCase();
  if (!contentType?.includes("json")) return { ok: false };
  try {
    return { ok: true, value: await response.json() };
  } catch {
    return { ok: false };
  }
}

function parseArray<T>(
  values: unknown[],
  parse: (value: unknown) => T | null,
): T[] | null {
  const parsed: T[] = [];
  for (const value of values) {
    const item = parse(value);
    if (!item) return null;
    parsed.push(item);
  }
  return parsed;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || isFiniteNumber(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return (
    typeof value === "number" && Number.isSafeInteger(value) && value >= 0
  );
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    error.name === "AbortError"
  );
}

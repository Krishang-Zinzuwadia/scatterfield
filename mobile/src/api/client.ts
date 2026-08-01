import { fetch as expoFetch } from "expo/fetch";

import {
  type AccountEnvelope,
  type AuthConfig,
  type DeviceAvailability,
  type DeviceRecord,
  type FileMetadata,
  type UploadedFile,
  type UploadSession,
  type UserIdentity,
  isAccountEnvelope,
  isRecord,
} from "@/api/types";

const DEFAULT_TIMEOUT_MS = 20_000;

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function normalizeBaseUrl(value: string): string {
  const parsed = new URL(value.trim());
  const privateHost =
    parsed.hostname === "localhost" ||
    parsed.hostname === "127.0.0.1" ||
    parsed.hostname.startsWith("10.") ||
    parsed.hostname.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(parsed.hostname);
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && privateHost)) {
    throw new ApiError(
      "Use HTTPS, or an HTTP address on your private network for local development.",
      0,
      "INSECURE_API_URL",
    );
  }
  parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  parsed.search = "";
  parsed.hash = "";
  return parsed.toString().replace(/\/$/, "");
}

export class CanvasApi {
  readonly baseUrl: string;

  constructor(private readonly config: Pick<AuthConfig, "baseUrl" | "accessToken">) {
    this.baseUrl = normalizeBaseUrl(config.baseUrl);
  }

  async getSession(signal?: AbortSignal): Promise<UserIdentity> {
    const data = await this.json<{ user?: unknown }>("/api/session", { signal });
    if (!isRecord(data.user) || typeof data.user.id !== "string") {
      throw new ApiError("The server returned an invalid session.", 502, "INVALID_SESSION");
    }
    return data.user as UserIdentity;
  }

  async getAccountState(signal?: AbortSignal): Promise<AccountEnvelope | null> {
    const response = await this.request("/api/state", { signal });
    if (response.status === 204) return null;
    const body = await parseJsonResponse(response);
    const state = isRecord(body) ? body.state : null;
    if (!isAccountEnvelope(state)) {
      throw new ApiError("The synchronized workspace snapshot is invalid.", 502, "INVALID_STATE");
    }
    return state;
  }

  async putAccountState(
    envelope: Pick<AccountEnvelope, "snapshot" | "version">,
    operationId: string,
    deviceId: string,
    signal?: AbortSignal,
  ): Promise<AccountEnvelope> {
    const body = await this.json<{ state?: unknown }>("/api/state", {
      method: "PUT",
      signal,
      headers: {
        "content-type": "application/json",
        "x-canvas-operation-id": operationId,
        "x-canvas-device-id": deviceId,
      },
      body: JSON.stringify({
        snapshot: envelope.snapshot,
        expectedVersion: envelope.version,
      }),
    });
    if (!isAccountEnvelope(body.state)) {
      throw new ApiError("The server did not confirm the synchronized state.", 502, "INVALID_STATE");
    }
    return body.state;
  }

  async listFiles(workspaceId?: string, signal?: AbortSignal): Promise<FileMetadata[]> {
    const query = workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : "";
    const body = await this.json<{ files?: unknown }>(`/api/files${query}`, { signal });
    if (!Array.isArray(body.files)) {
      throw new ApiError("The server returned an invalid file list.", 502, "INVALID_FILES");
    }
    return body.files as FileMetadata[];
  }

  async getFile(id: string, signal?: AbortSignal): Promise<FileMetadata> {
    const body = await this.json<{ file?: unknown }>(
      `/api/files/${encodeURIComponent(id)}/metadata`,
      { signal },
    );
    if (!isRecord(body.file) || typeof body.file.id !== "string") {
      throw new ApiError("The server returned invalid file metadata.", 502, "INVALID_FILE");
    }
    return body.file as FileMetadata;
  }

  async listDevices(signal?: AbortSignal): Promise<DeviceRecord[]> {
    const body = await this.json<{ devices?: unknown }>("/api/devices", { signal });
    if (!Array.isArray(body.devices)) {
      throw new ApiError("The server returned an invalid device list.", 502, "INVALID_DEVICES");
    }
    return body.devices as DeviceRecord[];
  }

  async registerDevice(
    device: Pick<DeviceRecord, "id" | "name" | "platform" | "status">,
    signal?: AbortSignal,
  ): Promise<DeviceRecord> {
    const body = await this.json<{ device?: unknown }>("/api/devices", {
      method: "POST",
      signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(device),
    });
    if (!isRecord(body.device) || typeof body.device.id !== "string") {
      throw new ApiError("The server did not confirm this device.", 502, "INVALID_DEVICE");
    }
    return body.device as DeviceRecord;
  }

  async removeDevice(id: string, signal?: AbortSignal): Promise<void> {
    await this.request(`/api/devices/${encodeURIComponent(id)}`, {
      method: "DELETE",
      signal,
    });
  }

  async getAvailability(
    deviceId: string,
    fileReferenceId: string,
    signal?: AbortSignal,
  ): Promise<DeviceAvailability> {
    const body = await this.json<{ availability?: unknown }>(
      `/api/devices/${encodeURIComponent(deviceId)}/files/${encodeURIComponent(fileReferenceId)}`,
      { signal },
    );
    if (!isRecord(body.availability)) {
      throw new ApiError("The server returned invalid download status.", 502, "INVALID_AVAILABILITY");
    }
    return body.availability as DeviceAvailability;
  }

  async updateAvailability(
    deviceId: string,
    fileReferenceId: string,
    patch: Partial<
      Pick<DeviceAvailability, "desiredState" | "actualState" | "actualVersionId" | "bytesDownloaded">
    >,
    signal?: AbortSignal,
  ): Promise<DeviceAvailability> {
    const body = await this.json<{ availability?: unknown }>(
      `/api/devices/${encodeURIComponent(deviceId)}/files/${encodeURIComponent(fileReferenceId)}`,
      {
        method: "PUT",
        signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      },
    );
    if (!isRecord(body.availability)) {
      throw new ApiError("The server did not confirm download status.", 502, "INVALID_AVAILABILITY");
    }
    return body.availability as DeviceAvailability;
  }

  async initiateUpload(
    input: {
      workspaceId: string;
      displayName: string;
      mimeType: string;
      size: number;
      contentHash: string;
      deviceId: string;
    },
    signal?: AbortSignal,
  ): Promise<{ deduplicated: boolean; session?: UploadSession; file?: UploadedFile }> {
    return this.json("/api/uploads/initiate", {
      method: "POST",
      signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
      timeoutMs: 30_000,
    });
  }

  async putUploadPart(
    sessionId: string,
    partNumber: number,
    body: Blob,
    signal?: AbortSignal,
  ): Promise<{ partNumber: number; etag: string }> {
    return this.json(
      `/api/uploads/${encodeURIComponent(sessionId)}/parts/${partNumber}`,
      {
        method: "PUT",
        signal,
        body,
        headers: {
          "content-type": "application/octet-stream",
          "content-length": String(body.size),
        },
        timeoutMs: 120_000,
      },
    );
  }

  async getUploadSession(
    sessionId: string,
    signal?: AbortSignal,
  ): Promise<{
    id: string;
    fileReferenceId: string;
    versionId: string;
    size: number;
    status: string;
    parts: Array<{ partNumber: number; etag: string; size: number }>;
  }> {
    const body = await this.json<{ session?: unknown }>(
      `/api/uploads/${encodeURIComponent(sessionId)}`,
      { signal },
    );
    if (!isRecord(body.session) || !Array.isArray(body.session.parts)) {
      throw new ApiError("The upload session could not be resumed.", 502, "INVALID_UPLOAD_SESSION");
    }
    return body.session as {
      id: string;
      fileReferenceId: string;
      versionId: string;
      size: number;
      status: string;
      parts: Array<{ partNumber: number; etag: string; size: number }>;
    };
  }

  async completeUpload(
    sessionId: string,
    parts: Array<{ partNumber: number; etag: string }>,
    signal?: AbortSignal,
  ): Promise<UploadedFile> {
    const body = await this.json<{ file?: unknown }>(
      `/api/uploads/${encodeURIComponent(sessionId)}/complete`,
      {
        method: "POST",
        signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ parts }),
        timeoutMs: 120_000,
      },
    );
    if (!isRecord(body.file) || typeof body.file.id !== "string") {
      throw new ApiError("The server did not confirm the uploaded file.", 502, "INVALID_UPLOAD");
    }
    return body.file as UploadedFile;
  }

  async cancelUpload(sessionId: string, signal?: AbortSignal): Promise<void> {
    await this.request(`/api/uploads/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
      signal,
    });
  }

  async openFileDownload(
    fileReferenceId: string,
    rangeStart?: number,
    signal?: AbortSignal,
  ): Promise<Response> {
    return this.request(`/api/files/${encodeURIComponent(fileReferenceId)}`, {
      signal,
      headers:
        typeof rangeStart === "number" && rangeStart > 0
          ? { range: `bytes=${rangeStart}-` }
          : undefined,
      timeoutMs: 120_000,
    });
  }

  private async json<T>(path: string, init: CanvasRequestInit = {}): Promise<T> {
    const response = await this.request(path, init);
    return (await parseJsonResponse(response)) as T;
  }

  private async request(path: string, init: CanvasRequestInit = {}): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort("timeout"), init.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    const externalSignal = init.signal;
    const abort = () => controller.abort(externalSignal?.reason);
    externalSignal?.addEventListener("abort", abort, { once: true });
    const headers = new Headers(init.headers);
    headers.set("accept", headers.get("accept") ?? "application/json");
    if (this.config.accessToken) headers.set("authorization", `Bearer ${this.config.accessToken}`);

    try {
      const response = await expoFetch(`${this.baseUrl}${path}`, {
        ...init,
        headers,
        signal: controller.signal,
      });
      if (!response.ok) await throwResponseError(response);
      return response;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (error instanceof Error && error.name === "AbortError") {
        throw new ApiError(
          externalSignal?.aborted ? "The request was cancelled." : "The server took too long to respond.",
          0,
          externalSignal?.aborted ? "REQUEST_CANCELLED" : "REQUEST_TIMEOUT",
          error,
        );
      }
      throw new ApiError(
        "Could not reach the server. Your local content is still safe.",
        0,
        "NETWORK_ERROR",
        error,
      );
    } finally {
      clearTimeout(timeout);
      externalSignal?.removeEventListener("abort", abort);
    }
  }
}

type CanvasRequestInit = RequestInit & { timeoutMs?: number };

async function parseJsonResponse(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new ApiError("The server returned unreadable data.", 502, "INVALID_JSON", error);
  }
}

async function throwResponseError(response: Response): Promise<never> {
  let details: unknown;
  try {
    details = await response.json();
  } catch {
    details = null;
  }
  const code = isRecord(details) && typeof details.error === "string" ? details.error : "HTTP_ERROR";
  const message =
    isRecord(details) && typeof details.message === "string"
      ? details.message
      : response.status === 401
        ? "This server has not accepted the mobile credential."
        : `The server returned HTTP ${response.status}.`;
  throw new ApiError(message, response.status, code, details);
}

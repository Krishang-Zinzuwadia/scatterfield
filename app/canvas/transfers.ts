/** Browser-side, same-origin helpers for Canvas file transfers. */

export const UPLOAD_CHUNK_SIZE_BYTES = 8 * 1024 * 1024;
export const MAX_UPLOAD_SIZE_BYTES = 512 * 1024 * 1024;
export const CONTENT_SHA256_HEADER = "x-canvas-content-sha256";

const SHA_256 = /^[a-f0-9]{64}$/i;

export type TransferFetch = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface TransferClientOptions {
  /** Optional origin or path prefix. Empty means the current origin. */
  baseUrl?: string;
  /** Additional headers, such as a bearer token. Canvas-owned headers win. */
  headers?: HeadersInit;
  credentials?: RequestCredentials;
  signal?: AbortSignal;
  /** Injectable for tests and non-window browser runtimes. */
  fetch?: TransferFetch;
}

export type UploadPhase =
  | "hashing"
  | "initiating"
  | "uploading"
  | "completing"
  | "deduplicated"
  | "cancelling"
  | "completed";

export interface UploadProgress {
  phase: UploadPhase;
  /** Confirmed bytes; updates at part boundaries because fetch has no portable upload-progress API. */
  bytesUploaded: number;
  totalBytes: number;
  fraction: number;
  partsCompleted: number;
  partCount: number;
  partNumber?: number;
}

export interface UploadFileOptions extends TransferClientOptions {
  workspaceId: string;
  file: Blob;
  /** Inferred from File.name when omitted. Required for a plain Blob. */
  displayName?: string;
  /** Defaults to file.type, then application/octet-stream. */
  mimeType?: string;
  deviceId?: string;
  replaceFileReferenceId?: string;
  /** A previously persisted multipart session to continue after interruption. */
  resumeSessionId?: string;
  /** Called as soon as a resumable server session is known. */
  onSession?: (sessionId: string) => void;
  onProgress?: (progress: UploadProgress) => void;
}

export interface UploadedPart {
  partNumber: number;
  etag: string;
}

export interface UploadedFileRecord {
  id: string;
  versionId: string;
  displayName: string;
  mimeType: string;
  size: number;
  contentHash: string;
  status: "available";
  createdAt: number;
  objectKey?: string;
  downloadUrl?: string;
}

export type UploadFileResult =
  | {
      deduplicated: true;
      file: UploadedFileRecord;
    }
  | {
      deduplicated: false;
      sessionId: string;
      file: UploadedFileRecord;
    };

export interface DownloadFileOptions extends TransferClientOptions {
  /** Overrides /api/files/:id, for example with a server-provided download URL. */
  url?: string;
  /** Optional known hash; it must agree with both the response header and bytes. */
  expectedContentHash?: string;
  /**
   * First byte to request when continuing a partial download. Supplying this
   * uses `Range: bytes=<resumeOffset>-` and requires a matching Content-Range.
   */
  resumeOffset?: number;
  /**
   * Previously persisted contiguous bytes beginning at byte zero. Required
   * when resumeOffset is greater than zero and its size must equal the offset.
   */
  existingPrefix?: Blob;
}

export class TransferHttpError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "TransferHttpError";
    this.status = status;
    this.code = code;
  }
}

export class TransferProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransferProtocolError";
  }
}

export class TransferIntegrityError extends Error {
  readonly expectedHash?: string;
  readonly actualHash?: string;

  constructor(message: string, expectedHash?: string, actualHash?: string) {
    super(message);
    this.name = "TransferIntegrityError";
    this.expectedHash = expectedHash;
    this.actualHash = actualHash;
  }
}

type InitiateResult =
  | { deduplicated: true; file: UploadedFileRecord }
  | {
      deduplicated: false;
      session: {
        id: string;
        fileReferenceId: string;
        versionId: string;
        chunkSize: number;
        expiresAt: number;
      };
    };

type ResumableSession = {
  id: string;
  fileReferenceId: string;
  versionId: string;
  displayName: string;
  mimeType: string;
  size: number;
  contentHash: string;
  status: string;
  expiresAt: number;
  parts: Array<UploadedPart & { size: number }>;
};

/** Computes a lowercase SHA-256 digest using the browser Web Crypto API. */
export async function computeSha256Hex(
  blob: Blob,
  signal?: AbortSignal,
): Promise<string> {
  throwIfAborted(signal);
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new TransferProtocolError(
      "Web Crypto is unavailable; Scatterfield cannot verify this transfer.",
    );
  }

  const bytes = await blob.arrayBuffer();
  throwIfAborted(signal);
  const digest = await subtle.digest("SHA-256", bytes);
  throwIfAborted(signal);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

/**
 * Hashes and uploads a file through the Canvas multipart API.
 * Parts are deliberately sequential so each acknowledged ETag is durable before
 * the next request begins.
 */
export async function uploadFile(
  options: UploadFileOptions,
): Promise<UploadFileResult> {
  const { file, signal } = options;
  validateUploadInput(options);

  const displayName = resolveDisplayName(file, options.displayName);
  const mimeType =
    options.mimeType?.trim() || file.type.trim() || "application/octet-stream";
  const fetcher = resolveFetch(options.fetch);
  const partCount = Math.ceil(file.size / UPLOAD_CHUNK_SIZE_BYTES);
  let bytesUploaded = 0;

  reportProgress(options, {
    phase: "hashing",
    bytesUploaded,
    totalBytes: file.size,
    fraction: 0,
    partsCompleted: 0,
    partCount,
  });

  const contentHash = await computeSha256Hex(file, signal);
  reportProgress(options, {
    phase: "initiating",
    bytesUploaded,
    totalBytes: file.size,
    fraction: 0,
    partsCompleted: 0,
    partCount,
  });

  let session = options.resumeSessionId
    ? await loadResumableSession(fetcher, options.resumeSessionId, options)
    : null;
  if (
    session &&
    (session.displayName !== displayName ||
      session.mimeType !== mimeType ||
      session.size !== file.size ||
      session.contentHash.toLowerCase() !== contentHash)
  ) {
    session = null;
  }

  if (!session) {
    const initiateValue = await fetchJson(
      fetcher,
      requestUrl(options.baseUrl, "/api/uploads/initiate"),
      {
        method: "POST",
        headers: requestHeaders(options.headers, "application/json"),
        credentials: options.credentials ?? "same-origin",
        signal,
        body: JSON.stringify({
          workspaceId: options.workspaceId,
          displayName,
          mimeType,
          size: file.size,
          contentHash,
          deviceId: options.deviceId,
          replaceFileReferenceId: options.replaceFileReferenceId,
        }),
      },
      "initiate upload",
    );
    const initiated = parseInitiateResult(initiateValue);
    if (initiated.deduplicated) {
      reportProgress(options, {
        phase: "deduplicated",
        bytesUploaded: 0,
        totalBytes: file.size,
        fraction: 1,
        partsCompleted: 0,
        partCount,
      });
      return initiated;
    }
    if (initiated.session.chunkSize !== UPLOAD_CHUNK_SIZE_BYTES) {
      throw new TransferProtocolError(
        `The server requested an unsupported chunk size (${initiated.session.chunkSize} bytes).`,
      );
    }
    session = {
      id: initiated.session.id,
      fileReferenceId: initiated.session.fileReferenceId,
      versionId: initiated.session.versionId,
      displayName,
      mimeType,
      size: file.size,
      contentHash,
      status: "initiated",
      expiresAt: initiated.session.expiresAt,
      parts: [],
    };
  }

  reportSession(options, session.id);
  const parts = new Map<number, UploadedPart>();
  for (const part of session.parts) {
    const start = (part.partNumber - 1) * UPLOAD_CHUNK_SIZE_BYTES;
    const end = Math.min(start + UPLOAD_CHUNK_SIZE_BYTES, file.size);
    if (part.partNumber < 1 || part.partNumber > partCount || part.size !== end - start) {
      throw new TransferProtocolError("The saved upload session contains an invalid part.");
    }
    parts.set(part.partNumber, { partNumber: part.partNumber, etag: part.etag });
    bytesUploaded += part.size;
  }

  reportProgress(options, {
    phase: "uploading",
    bytesUploaded,
    totalBytes: file.size,
    fraction: bytesUploaded / file.size,
    partsCompleted: parts.size,
    partCount,
  });

  for (let index = 0; index < partCount; index += 1) {
    throwIfAborted(signal);
    const partNumber = index + 1;
    if (parts.has(partNumber)) continue;
    const start = index * UPLOAD_CHUNK_SIZE_BYTES;
    const end = Math.min(start + UPLOAD_CHUNK_SIZE_BYTES, file.size);
    const chunk = file.slice(start, end, "application/octet-stream");

    reportProgress(options, {
      phase: "uploading",
      bytesUploaded,
      totalBytes: file.size,
      fraction: bytesUploaded / file.size,
      partsCompleted: parts.size,
      partCount,
      partNumber,
    });

    const partValue = await fetchJson(
      fetcher,
      requestUrl(
        options.baseUrl,
        `/api/uploads/${encodeURIComponent(session.id)}/parts/${partNumber}`,
      ),
      {
        method: "PUT",
        headers: requestHeaders(options.headers, "application/octet-stream"),
        credentials: options.credentials ?? "same-origin",
        signal,
        body: chunk,
      },
      `upload part ${partNumber}`,
    );
    const part = parseUploadedPart(partValue);
    if (part.partNumber !== partNumber) {
      throw new TransferProtocolError(
        `The server acknowledged part ${part.partNumber} while part ${partNumber} was sent.`,
      );
    }
    parts.set(part.partNumber, part);
    bytesUploaded += end - start;
    reportProgress(options, {
      phase: "uploading",
      bytesUploaded,
      totalBytes: file.size,
      fraction: bytesUploaded / file.size,
      partsCompleted: parts.size,
      partCount,
      partNumber,
    });
  }

  throwIfAborted(signal);
    reportProgress(options, {
      phase: "completing",
      bytesUploaded,
      totalBytes: file.size,
      fraction: 1,
      partsCompleted: partCount,
      partCount,
    });

  const sortedParts = [...parts.values()].sort(
      (left, right) => left.partNumber - right.partNumber,
    );
    const completionValue = await fetchJson(
      fetcher,
      requestUrl(
        options.baseUrl,
        `/api/uploads/${encodeURIComponent(session.id)}/complete`,
      ),
      {
        method: "POST",
        headers: requestHeaders(options.headers, "application/json"),
        credentials: options.credentials ?? "same-origin",
        signal,
        body: JSON.stringify({ parts: sortedParts }),
      },
      "complete upload",
    );
    const fileRecord = parseCompletionResult(completionValue);
    if (fileRecord.contentHash !== contentHash || fileRecord.size !== file.size) {
      throw new TransferProtocolError(
        "The completed upload metadata does not match the source file.",
      );
    }

  throwIfAborted(signal);
  reportProgress(options, {
      phase: "completed",
      bytesUploaded: file.size,
      totalBytes: file.size,
      fraction: 1,
      partsCompleted: partCount,
      partCount,
    });
  return { deduplicated: false, sessionId: session.id, file: fileRecord };
}

/** Downloads or resumes a file and returns it only after full SHA-256 verification. */
export async function downloadVerifiedFile(
  fileReferenceId: string,
  options: DownloadFileOptions = {},
): Promise<Blob> {
  if (!fileReferenceId.trim() && !options.url) {
    throw new TransferProtocolError("A file reference id is required.");
  }
  throwIfAborted(options.signal);
  const fetcher = resolveFetch(options.fetch);
  const path = options.url ?? `/api/files/${encodeURIComponent(fileReferenceId)}`;
  const resume = resolveDownloadResume(options);
  const headers = requestHeaders(options.headers);
  headers.set("accept", "application/octet-stream");
  if (resume) {
    headers.set("range", `bytes=${resume.offset}-`);
  } else {
    // Callers cannot accidentally turn the verified full-download path into a
    // partial response through additional headers.
    headers.delete("range");
  }

  const response = await fetcher(requestUrl(options.baseUrl, path), {
    method: "GET",
    headers,
    credentials: options.credentials ?? "same-origin",
    signal: options.signal,
  });
  if (!response.ok) {
    throw await httpError(response, "download file", options.signal);
  }
  if (!resume && response.status !== 200) {
    throw new TransferIntegrityError(
      `A verified download requires a full response; received HTTP ${response.status}.`,
    );
  }
  if (resume && response.status !== 206) {
    throw new TransferIntegrityError(
      `A resumed download requires HTTP 206; received HTTP ${response.status}.`,
    );
  }

  const headerValue = response.headers.get(CONTENT_SHA256_HEADER);
  if (!headerValue || !SHA_256.test(headerValue)) {
    throw new TransferIntegrityError(
      `The response is missing a valid ${CONTENT_SHA256_HEADER} header.`,
    );
  }
  const headerHash = headerValue.toLowerCase();
  if (options.expectedContentHash) {
    const knownHash = normalizeExpectedHash(options.expectedContentHash);
    if (knownHash !== headerHash) {
      throw new TransferIntegrityError(
        "The server content hash does not match the requested file version.",
        knownHash,
        headerHash,
      );
    }
  }

  const responseBlob = await response.blob();
  throwIfAborted(options.signal);
  let blob = responseBlob;
  if (resume) {
    const range = parseContentRange(response.headers.get("content-range"));
    if (range.start !== resume.offset) {
      throw new TransferIntegrityError(
        `The resumed response began at byte ${range.start}, not the requested byte ${resume.offset}.`,
      );
    }
    if (range.end !== range.total - 1) {
      throw new TransferIntegrityError(
        "The resumed response did not include the complete remaining file range.",
      );
    }
    const expectedResponseSize = range.end - range.start + 1;
    if (responseBlob.size !== expectedResponseSize) {
      throw new TransferIntegrityError(
        `The resumed response contained ${responseBlob.size} bytes; Content-Range declared ${expectedResponseSize}.`,
      );
    }
    blob = resume.offset === 0
      ? responseBlob
      : new Blob([resume.prefix, responseBlob], {
          type: responseBlob.type || resume.prefix.type,
        });
    if (blob.size !== range.total) {
      throw new TransferIntegrityError(
        `The reconstructed download contains ${blob.size} bytes; Content-Range declared ${range.total}.`,
      );
    }
  }

  const actualHash = await computeSha256Hex(blob, options.signal);
  if (actualHash !== headerHash) {
    throw new TransferIntegrityError(
      "Downloaded bytes failed SHA-256 integrity verification.",
      headerHash,
      actualHash,
    );
  }
  return blob;
}

function resolveDownloadResume(
  options: DownloadFileOptions,
): { offset: number; prefix: Blob } | null {
  if (options.resumeOffset === undefined) {
    if (options.existingPrefix !== undefined) {
      throw new TransferProtocolError(
        "A resume offset is required when existing download bytes are supplied.",
      );
    }
    return null;
  }

  const offset = options.resumeOffset;
  if (!Number.isSafeInteger(offset) || offset < 0) {
    throw new TransferProtocolError(
      "The download resume offset must be a non-negative safe integer.",
    );
  }
  if (options.existingPrefix !== undefined && !(options.existingPrefix instanceof Blob)) {
    throw new TransferProtocolError(
      "Existing download bytes must be supplied as a Blob.",
    );
  }
  const prefix = options.existingPrefix ?? new Blob();
  if (offset > 0 && options.existingPrefix === undefined) {
    throw new TransferProtocolError(
      "Existing download bytes are required for a non-zero resume offset.",
    );
  }
  if (prefix.size !== offset) {
    throw new TransferProtocolError(
      `The existing download contains ${prefix.size} bytes, but the resume offset is ${offset}.`,
    );
  }
  return { offset, prefix };
}

function parseContentRange(value: string | null): {
  start: number;
  end: number;
  total: number;
} {
  const match = value && /^bytes\s+(\d+)-(\d+)\/(\d+)$/i.exec(value.trim());
  if (!match) {
    throw new TransferIntegrityError(
      "The resumed response is missing a valid Content-Range header.",
    );
  }
  const start = Number(match[1]);
  const end = Number(match[2]);
  const total = Number(match[3]);
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    !Number.isSafeInteger(total) ||
    start < 0 ||
    end < start ||
    total < 1 ||
    end >= total
  ) {
    throw new TransferIntegrityError(
      "The resumed response contains an invalid Content-Range boundary.",
    );
  }
  return { start, end, total };
}

function validateUploadInput(options: UploadFileOptions): void {
  if (!(options.file instanceof Blob)) {
    throw new TransferProtocolError("A browser Blob or File is required.");
  }
  if (!options.workspaceId.trim()) {
    throw new TransferProtocolError("A workspace id is required.");
  }
  if (!Number.isSafeInteger(options.file.size) || options.file.size < 1) {
    throw new TransferProtocolError("Scatterfield cannot upload an empty file.");
  }
  if (options.file.size > MAX_UPLOAD_SIZE_BYTES) {
    throw new TransferProtocolError(
      `The file exceeds the ${MAX_UPLOAD_SIZE_BYTES}-byte upload limit.`,
    );
  }
  if (
    options.replaceFileReferenceId !== undefined &&
    !options.replaceFileReferenceId.trim()
  ) {
    throw new TransferProtocolError(
      "A replacement file reference id cannot be empty.",
    );
  }
}

function resolveDisplayName(blob: Blob, explicitName?: string): string {
  const inferredName = (blob as Blob & { name?: unknown }).name;
  const value =
    explicitName?.trim() ||
    (typeof inferredName === "string" ? inferredName.trim() : "");
  if (!value) {
    throw new TransferProtocolError(
      "A display name is required when uploading a plain Blob.",
    );
  }
  return value;
}

function resolveFetch(fetcher?: TransferFetch): TransferFetch {
  const resolved = fetcher ?? globalThis.fetch?.bind(globalThis);
  if (!resolved) {
    throw new TransferProtocolError("Fetch is unavailable in this browser.");
  }
  return resolved;
}

async function loadResumableSession(
  fetcher: TransferFetch,
  sessionId: string,
  options: TransferClientOptions,
): Promise<ResumableSession | null> {
  const response = await fetcher(
    requestUrl(
      options.baseUrl,
      `/api/uploads/${encodeURIComponent(sessionId)}`,
    ),
    {
      method: "GET",
      headers: requestHeaders(options.headers),
      credentials: options.credentials ?? "same-origin",
      signal: options.signal,
    },
  );
  if ([404, 409, 410].includes(response.status)) return null;
  if (!response.ok) {
    throw await httpError(response, "resume upload", options.signal);
  }
  const value: unknown = await response.json();
  const session = parseResumableSession(value);
  if (["cancelled", "failed"].includes(session.status) || session.expiresAt < Date.now()) {
    return null;
  }
  return session;
}

function requestUrl(baseUrl: string | undefined, path: string): string {
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(path) || !baseUrl) return path;
  return `${baseUrl.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

function requestHeaders(
  supplied: HeadersInit | undefined,
  contentType?: string,
): Headers {
  const headers = new Headers(supplied);
  headers.set("accept", "application/json");
  if (contentType) headers.set("content-type", contentType);
  return headers;
}

async function fetchJson(
  fetcher: TransferFetch,
  url: string,
  init: RequestInit,
  operation: string,
): Promise<unknown> {
  throwIfAborted(init.signal ?? undefined);
  const response = await fetcher(url, init);
  throwIfAborted(init.signal ?? undefined);
  if (!response.ok) {
    throw await httpError(response, operation, init.signal ?? undefined);
  }
  try {
    const value: unknown = await response.json();
    throwIfAborted(init.signal ?? undefined);
    return value;
  } catch (error) {
    throwIfAborted(init.signal ?? undefined);
    throw new TransferProtocolError(
      `The server returned invalid JSON while trying to ${operation}: ${errorMessage(error)}`,
    );
  }
}

async function httpError(
  response: Response,
  operation: string,
  signal?: AbortSignal,
): Promise<TransferHttpError> {
  let code: string | undefined;
  let message: string | undefined;
  try {
    const value: unknown = await response.json();
    if (isRecord(value)) {
      if (typeof value.error === "string") code = value.error;
      if (typeof value.message === "string") message = value.message;
    }
  } catch {
    throwIfAborted(signal);
    // Status and statusText still provide a useful error for non-JSON failures.
  }
  return new TransferHttpError(
    message ||
      `Could not ${operation} (HTTP ${response.status}${
        response.statusText ? ` ${response.statusText}` : ""
      }).`,
    response.status,
    code,
  );
}

async function cancelUploadSession(
  fetcher: TransferFetch,
  sessionId: string,
  options: TransferClientOptions,
): Promise<void> {
  try {
    // Never reuse the caller signal: it is commonly already aborted here.
    await fetcher(
      requestUrl(
        options.baseUrl,
        `/api/uploads/${encodeURIComponent(sessionId)}`,
      ),
      {
        method: "DELETE",
        headers: requestHeaders(options.headers),
        credentials: options.credentials ?? "same-origin",
      },
    );
  } catch {
    // Cleanup is best-effort; preserve the original transfer/abort error.
  }
}

function parseInitiateResult(value: unknown): InitiateResult {
  if (!isRecord(value)) throw invalidResponse("upload initiation");
  if (value.deduplicated === true) {
    return { deduplicated: true, file: parseFileRecord(value.file) };
  }
  if (value.deduplicated !== false || !isRecord(value.session)) {
    throw invalidResponse("upload initiation");
  }
  const session = value.session;
  if (
    !isNonEmptyString(session.id) ||
    !isNonEmptyString(session.fileReferenceId) ||
    !isNonEmptyString(session.versionId) ||
    typeof session.chunkSize !== "number" ||
    !Number.isSafeInteger(session.chunkSize) ||
    typeof session.expiresAt !== "number" ||
    !Number.isSafeInteger(session.expiresAt)
  ) {
    throw invalidResponse("upload initiation");
  }
  return {
    deduplicated: false,
    session: {
      id: session.id,
      fileReferenceId: session.fileReferenceId,
      versionId: session.versionId,
      chunkSize: session.chunkSize,
      expiresAt: session.expiresAt,
    },
  };
}

function parseResumableSession(value: unknown): ResumableSession {
  if (!isRecord(value) || !isRecord(value.session)) {
    throw invalidResponse("upload resume");
  }
  const session = value.session;
  if (
    !isNonEmptyString(session.id) ||
    !isNonEmptyString(session.fileReferenceId) ||
    !isNonEmptyString(session.versionId) ||
    !isNonEmptyString(session.displayName) ||
    typeof session.mimeType !== "string" ||
    !Number.isSafeInteger(session.size) ||
    typeof session.size !== "number" ||
    session.size < 1 ||
    !isNonEmptyString(session.contentHash) ||
    !SHA_256.test(session.contentHash) ||
    typeof session.status !== "string" ||
    !Number.isSafeInteger(session.expiresAt) ||
    typeof session.expiresAt !== "number" ||
    !Array.isArray(session.parts)
  ) {
    throw invalidResponse("upload resume");
  }
  const parts = session.parts.map((value) => {
    if (
      !isRecord(value) ||
      !Number.isInteger(value.partNumber) ||
      typeof value.partNumber !== "number" ||
      value.partNumber < 1 ||
      !isNonEmptyString(value.etag) ||
      !Number.isSafeInteger(value.size) ||
      typeof value.size !== "number" ||
      value.size < 1
    ) {
      throw invalidResponse("upload resume parts");
    }
    return { partNumber: value.partNumber, etag: value.etag, size: value.size };
  });
  return {
    id: session.id,
    fileReferenceId: session.fileReferenceId,
    versionId: session.versionId,
    displayName: session.displayName,
    mimeType: session.mimeType,
    size: session.size,
    contentHash: session.contentHash.toLowerCase(),
    status: session.status,
    expiresAt: session.expiresAt,
    parts,
  };
}

function extractSessionId(value: unknown): string | undefined {
  if (!isRecord(value) || !isRecord(value.session)) return undefined;
  return isNonEmptyString(value.session.id) ? value.session.id : undefined;
}

function parseUploadedPart(value: unknown): UploadedPart {
  if (
    !isRecord(value) ||
    !Number.isInteger(value.partNumber) ||
    typeof value.partNumber !== "number" ||
    value.partNumber < 1 ||
    !isNonEmptyString(value.etag)
  ) {
    throw invalidResponse("part upload");
  }
  return { partNumber: value.partNumber, etag: value.etag };
}

function parseCompletionResult(value: unknown): UploadedFileRecord {
  if (!isRecord(value)) throw invalidResponse("upload completion");
  return parseFileRecord(value.file);
}

function parseFileRecord(value: unknown): UploadedFileRecord {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.id) ||
    !isNonEmptyString(value.versionId) ||
    !isNonEmptyString(value.displayName) ||
    typeof value.mimeType !== "string" ||
    !Number.isSafeInteger(value.size) ||
    typeof value.size !== "number" ||
    value.size < 0 ||
    !isNonEmptyString(value.contentHash) ||
    !SHA_256.test(value.contentHash) ||
    value.status !== "available" ||
    !Number.isSafeInteger(value.createdAt) ||
    typeof value.createdAt !== "number" ||
    (value.objectKey !== undefined && typeof value.objectKey !== "string") ||
    (value.downloadUrl !== undefined && typeof value.downloadUrl !== "string")
  ) {
    throw invalidResponse("file metadata");
  }
  return {
    id: value.id,
    versionId: value.versionId,
    displayName: value.displayName,
    mimeType: value.mimeType,
    size: value.size,
    contentHash: value.contentHash.toLowerCase(),
    status: "available",
    createdAt: value.createdAt,
    objectKey: value.objectKey,
    downloadUrl: value.downloadUrl,
  };
}

function normalizeExpectedHash(value: string): string {
  if (!SHA_256.test(value)) {
    throw new TransferIntegrityError("The expected SHA-256 hash is invalid.");
  }
  return value.toLowerCase();
}

function invalidResponse(operation: string): TransferProtocolError {
  return new TransferProtocolError(
    `The server returned an invalid response for ${operation}.`,
  );
}

function reportProgress(
  options: UploadFileOptions,
  progress: UploadProgress,
): void {
  if (!options.onProgress) return;
  try {
    options.onProgress(progress);
  } catch {
    // Progress observers are informational and must not strand a server upload.
  }
}

function reportSession(options: UploadFileOptions, sessionId: string): void {
  if (!options.onSession) return;
  try {
    options.onSession(sessionId);
  } catch {
    // Session observers are informational; upload durability remains server-side.
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  if (signal.reason instanceof Error) throw signal.reason;
  throw new DOMException("The transfer was aborted.", "AbortError");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

import type {
  CanvasObjectId,
  CanvasState,
  ISODateString,
  OperationDescription,
  OperationId,
  WorkspaceId,
} from "./model";

const DATABASE_NAME = "canvas-local-cache";
const DATABASE_VERSION = 3;
const SNAPSHOT_STORE = "snapshots";
const OPERATION_STORE = "pending-operations";
const STAGED_FILE_STORE = "staged-files";
const CURRENT_SNAPSHOT_KEY = "current";

interface SnapshotRecord {
  key: typeof CURRENT_SNAPSHOT_KEY;
  state: CanvasState;
  savedAt: string;
}

interface PendingOperationRecord {
  id: OperationId;
  operation: OperationDescription;
  enqueuedAt: number;
}

/** Metadata that remains queryable without materializing the staged bytes. */
export interface StagedFileMetadata {
  key: string;
  workspaceId: WorkspaceId;
  objectId: CanvasObjectId;
  name: string;
  mimeType: string;
  size: number;
  lastModified?: number;
  contentHash?: string;
  stagedAt: ISODateString;
  /** Updated whenever payload bytes are read; used for least-recently-used eviction. */
  lastAccessedAt: ISODateString;
  /** Pinned payloads are never quota-eviction candidates. */
  pinned: boolean;
  /** True only after the caller confirms the bytes are safely recoverable from cloud storage. */
  cloudSafe: boolean;
}

export interface StagedFilePayload {
  metadata: StagedFileMetadata;
  blob: Blob;
}

export interface StageFileInput {
  /** Supply the FileAsset.localBlobKey when replacing an existing staged payload. */
  key?: string;
  workspaceId: WorkspaceId;
  objectId: CanvasObjectId;
  blob: Blob;
  /** Inferred from File.name when omitted. */
  name?: string;
  /** Inferred from Blob.type, then application/octet-stream, when omitted. */
  mimeType?: string;
  /** Inferred from File.lastModified when omitted. */
  lastModified?: number;
  contentHash?: string;
  stagedAt?: ISODateString;
  lastAccessedAt?: ISODateString;
  /** Defaults to false. */
  pinned?: boolean;
  /** Defaults to false so newly-staged, unsynced bytes cannot be auto-evicted. */
  cloudSafe?: boolean;
}

export interface StagedFileFilter {
  workspaceId?: WorkspaceId;
  objectId?: CanvasObjectId;
}

export interface StagedFileRetentionPatch {
  pinned?: boolean;
  cloudSafe?: boolean;
}

export interface StagedFileRemovalResult {
  deletedKeys: string[];
  deletedCount: number;
  freedBytes: number;
}

export interface StagedFileEvictionOptions {
  /** Minimum number of bytes the caller needs to reclaim. */
  bytesToFree: number;
  /** Limits eviction candidates to a workspace and/or object. */
  filter?: StagedFileFilter;
  /** Additional transient protection, for example keys used by an active transfer. */
  protectedKeys?: readonly string[];
}

export interface StagedFileEvictionResult extends StagedFileRemovalResult {
  requestedBytes: number;
  shortfallBytes: number;
}

interface StagedFileRecord extends StagedFileMetadata {
  blob: Blob;
}

type PersistedStagedFileRecord = StagedFileMetadata &
  (
    | { blob: Blob; bytes?: never }
    | { blob?: never; bytes: ArrayBuffer }
  );

export type LocalStoreKind = "indexeddb" | "memory";

export interface CanvasLocalStore {
  /** IndexedDB when available; memory after an unavailable/failed IDB open. */
  readonly kind: LocalStoreKind;
  loadState(): Promise<CanvasState | null>;
  saveState(state: CanvasState): Promise<void>;
  /** Atomically commits the visible snapshot and its newly-created outbox entries. */
  saveStateAndEnqueue(
    state: CanvasState,
    operations: OperationDescription[],
  ): Promise<void>;
  clearState(): Promise<void>;
  enqueueOperation(operation: OperationDescription): Promise<void>;
  enqueueOperations(operations: OperationDescription[]): Promise<void>;
  listPendingOperations(limit?: number): Promise<OperationDescription[]>;
  pendingOperationCount(): Promise<number>;
  removeOperations(operationIds: OperationId[]): Promise<void>;
  /** Durably writes bytes before an upload is attempted and returns their local key. */
  stageFile(input: StageFileInput): Promise<StagedFileMetadata>;
  getStagedFile(key: string): Promise<StagedFilePayload | null>;
  listStagedFiles(filter?: StagedFileFilter): Promise<StagedFileMetadata[]>;
  updateStagedFileRetention(
    key: string,
    patch: StagedFileRetentionPatch,
  ): Promise<StagedFileMetadata | null>;
  deleteStagedFile(key: string): Promise<void>;
  deleteStagedFilesByObject(
    workspaceId: WorkspaceId,
    objectId: CanvasObjectId,
  ): Promise<StagedFileRemovalResult>;
  deleteStagedFilesByWorkspace(
    workspaceId: WorkspaceId,
  ): Promise<StagedFileRemovalResult>;
  stagedFileCount(filter?: StagedFileFilter): Promise<number>;
  totalStagedBytes(filter?: StagedFileFilter): Promise<number>;
  /** Explicit quota action; only cloud-safe, unpinned candidates are eligible. */
  evictStagedFiles(
    options: StagedFileEvictionOptions,
  ): Promise<StagedFileEvictionResult>;
  clearAll(): Promise<void>;
  close(): void;
}

interface StoreBackend extends Omit<CanvasLocalStore, "kind"> {
  readonly kind: LocalStoreKind;
}

function cloneSerializable<T>(value: T): T {
  if (typeof globalThis.structuredClone === "function") {
    return globalThis.structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function cloneBlob(blob: Blob): Blob {
  return blob.slice(0, blob.size, blob.type);
}

function structuredCloneSupportsBlob(blob: Blob): boolean {
  if (typeof globalThis.structuredClone !== "function") return true;
  try {
    const cloned = globalThis.structuredClone(blob) as Blob;
    return (
      typeof cloned?.slice === "function" &&
      cloned.size === blob.size &&
      cloned.type === blob.type
    );
  } catch {
    return false;
  }
}

function createStagedFileKey(): string {
  const randomUUID = globalThis.crypto?.randomUUID;
  return randomUUID
    ? `staged-file-${randomUUID.call(globalThis.crypto)}`
    : `staged-file-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function fileLikeMetadata(blob: Blob): { name?: string; lastModified?: number } {
  const candidate = blob as Blob & { name?: unknown; lastModified?: unknown };
  return {
    name: typeof candidate.name === "string" ? candidate.name : undefined,
    lastModified:
      typeof candidate.lastModified === "number"
        ? candidate.lastModified
        : undefined,
  };
}

function normalizeStagedFile(input: StageFileInput): StagedFileRecord {
  const fileMetadata = fileLikeMetadata(input.blob);
  const name = (input.name ?? fileMetadata.name ?? "untitled").trim();
  const key = (input.key ?? createStagedFileKey()).trim();
  if (!key) throw new TypeError("key is required");
  if (!input.workspaceId.trim()) throw new TypeError("workspaceId is required");
  if (!input.objectId.trim()) throw new TypeError("objectId is required");
  if (!name) throw new TypeError("name is required");

  const stagedAt = input.stagedAt ?? new Date().toISOString();
  return {
    key,
    workspaceId: input.workspaceId,
    objectId: input.objectId,
    name,
    mimeType: input.mimeType || input.blob.type || "application/octet-stream",
    size: input.blob.size,
    lastModified: input.lastModified ?? fileMetadata.lastModified,
    contentHash: input.contentHash,
    stagedAt,
    lastAccessedAt: input.lastAccessedAt ?? stagedAt,
    pinned: input.pinned ?? false,
    cloudSafe: input.cloudSafe ?? false,
    blob: cloneBlob(input.blob),
  };
}

function stagedFileMetadata(record: StagedFileMetadata): StagedFileMetadata {
  return cloneSerializable({
    key: record.key,
    workspaceId: record.workspaceId,
    objectId: record.objectId,
    name: record.name,
    mimeType: record.mimeType,
    size: record.size,
    lastModified: record.lastModified,
    contentHash: record.contentHash,
    stagedAt: record.stagedAt,
    lastAccessedAt: record.lastAccessedAt ?? record.stagedAt,
    pinned: record.pinned === true,
    cloudSafe: record.cloudSafe === true,
  });
}

function matchesStagedFileFilter(
  record: StagedFileMetadata,
  filter?: StagedFileFilter,
): boolean {
  return (
    (!filter?.workspaceId || record.workspaceId === filter.workspaceId) &&
    (!filter?.objectId || record.objectId === filter.objectId)
  );
}

function sortStagedFiles(
  left: StagedFileMetadata,
  right: StagedFileMetadata,
): number {
  return left.stagedAt.localeCompare(right.stagedAt) || left.key.localeCompare(right.key);
}

function removalResult(
  records: readonly StagedFileMetadata[],
): StagedFileRemovalResult {
  return {
    deletedKeys: records.map((record) => record.key),
    deletedCount: records.length,
    freedBytes: records.reduce((total, record) => total + record.size, 0),
  };
}

function evictionPlan(
  records: readonly StagedFileMetadata[],
  options: StagedFileEvictionOptions,
): StagedFileEvictionResult {
  if (!Number.isFinite(options.bytesToFree) || options.bytesToFree < 0) {
    throw new TypeError("bytesToFree must be a finite, non-negative number");
  }
  const requestedBytes = Math.ceil(options.bytesToFree);
  const protectedKeys = new Set(options.protectedKeys ?? []);
  const candidates = records
    .filter(
      (record) =>
        record.size > 0 &&
        record.cloudSafe &&
        !record.pinned &&
        !protectedKeys.has(record.key) &&
        matchesStagedFileFilter(record, options.filter),
    )
    .sort(
      (left, right) =>
        left.lastAccessedAt.localeCompare(right.lastAccessedAt) ||
        left.stagedAt.localeCompare(right.stagedAt) ||
        left.key.localeCompare(right.key),
    );

  const evicted: StagedFileMetadata[] = [];
  let freedBytes = 0;
  for (const candidate of candidates) {
    if (freedBytes >= requestedBytes) break;
    evicted.push(candidate);
    freedBytes += candidate.size;
  }

  return {
    ...removalResult(evicted),
    requestedBytes,
    shortfallBytes: Math.max(0, requestedBytes - freedBytes),
  };
}

class MemoryBackend implements StoreBackend {
  readonly kind = "memory" as const;
  private state: CanvasState | null = null;
  private operations = new Map<OperationId, PendingOperationRecord>();
  private stagedFiles = new Map<string, StagedFileRecord>();

  async loadState(): Promise<CanvasState | null> {
    return this.state ? cloneSerializable(this.state) : null;
  }

  async saveState(state: CanvasState): Promise<void> {
    this.state = cloneSerializable(state);
  }

  async saveStateAndEnqueue(
    state: CanvasState,
    operations: OperationDescription[],
  ): Promise<void> {
    this.state = cloneSerializable(state);
    const enqueuedAt = Date.now();
    for (const operation of operations) {
      this.operations.set(operation.id, {
        id: operation.id,
        operation: cloneSerializable(operation),
        enqueuedAt,
      });
    }
  }

  async clearState(): Promise<void> {
    this.state = null;
  }

  async enqueueOperation(operation: OperationDescription): Promise<void> {
    this.operations.set(operation.id, {
      id: operation.id,
      operation: cloneSerializable(operation),
      enqueuedAt: Date.now(),
    });
  }

  async enqueueOperations(operations: OperationDescription[]): Promise<void> {
    for (const operation of operations) await this.enqueueOperation(operation);
  }

  async listPendingOperations(limit = Number.POSITIVE_INFINITY) {
    return [...this.operations.values()]
      .sort(
        (left, right) =>
          left.operation.logicalTimestamp - right.operation.logicalTimestamp ||
          left.enqueuedAt - right.enqueuedAt,
      )
      .slice(0, Math.max(0, limit))
      .map((record) => cloneSerializable(record.operation));
  }

  async pendingOperationCount(): Promise<number> {
    return this.operations.size;
  }

  async removeOperations(operationIds: OperationId[]): Promise<void> {
    for (const operationId of operationIds) this.operations.delete(operationId);
  }

  async stageFile(input: StageFileInput): Promise<StagedFileMetadata> {
    const record = normalizeStagedFile(input);
    this.stagedFiles.set(record.key, record);
    return stagedFileMetadata(record);
  }

  async getStagedFile(key: string): Promise<StagedFilePayload | null> {
    const record = this.stagedFiles.get(key);
    if (!record) return null;
    record.lastAccessedAt = new Date().toISOString();
    return { metadata: stagedFileMetadata(record), blob: cloneBlob(record.blob) };
  }

  async listStagedFiles(filter?: StagedFileFilter): Promise<StagedFileMetadata[]> {
    return [...this.stagedFiles.values()]
      .map(stagedFileMetadata)
      .filter((record) => matchesStagedFileFilter(record, filter))
      .sort(sortStagedFiles);
  }

  async deleteStagedFile(key: string): Promise<void> {
    this.stagedFiles.delete(key);
  }

  async updateStagedFileRetention(
    key: string,
    patch: StagedFileRetentionPatch,
  ): Promise<StagedFileMetadata | null> {
    const record = this.stagedFiles.get(key);
    if (!record) return null;
    if (patch.pinned !== undefined) record.pinned = patch.pinned;
    if (patch.cloudSafe !== undefined) record.cloudSafe = patch.cloudSafe;
    return stagedFileMetadata(record);
  }

  private deleteStagedFilesMatching(
    predicate: (record: StagedFileMetadata) => boolean,
  ): StagedFileRemovalResult {
    const matches = [...this.stagedFiles.values()]
      .map(stagedFileMetadata)
      .filter(predicate)
      .sort(sortStagedFiles);
    for (const record of matches) this.stagedFiles.delete(record.key);
    return removalResult(matches);
  }

  async deleteStagedFilesByObject(
    workspaceId: WorkspaceId,
    objectId: CanvasObjectId,
  ): Promise<StagedFileRemovalResult> {
    return this.deleteStagedFilesMatching(
      (record) =>
        record.workspaceId === workspaceId && record.objectId === objectId,
    );
  }

  async deleteStagedFilesByWorkspace(
    workspaceId: WorkspaceId,
  ): Promise<StagedFileRemovalResult> {
    return this.deleteStagedFilesMatching(
      (record) => record.workspaceId === workspaceId,
    );
  }

  async stagedFileCount(filter?: StagedFileFilter): Promise<number> {
    if (!filter?.workspaceId && !filter?.objectId) return this.stagedFiles.size;
    return (await this.listStagedFiles(filter)).length;
  }

  async totalStagedBytes(filter?: StagedFileFilter): Promise<number> {
    return (await this.listStagedFiles(filter)).reduce(
      (total, record) => total + record.size,
      0,
    );
  }

  async evictStagedFiles(
    options: StagedFileEvictionOptions,
  ): Promise<StagedFileEvictionResult> {
    const plan = evictionPlan(
      [...this.stagedFiles.values()].map(stagedFileMetadata),
      options,
    );
    for (const key of plan.deletedKeys) this.stagedFiles.delete(key);
    return plan;
  }

  async clearAll(): Promise<void> {
    this.state = null;
    this.operations.clear();
    this.stagedFiles.clear();
  }

  close() {}
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () =>
      reject(transaction.error ?? new Error("IndexedDB transaction aborted"));
    transaction.onerror = () =>
      reject(transaction.error ?? new Error("IndexedDB transaction failed"));
  });
}

function openDatabase(
  factory: IDBFactory,
  databaseName: string,
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(databaseName, DATABASE_VERSION);
    request.onupgradeneeded = (event) => {
      const database = request.result;
      if (!database.objectStoreNames.contains(SNAPSHOT_STORE)) {
        database.createObjectStore(SNAPSHOT_STORE, { keyPath: "key" });
      }
      if (!database.objectStoreNames.contains(OPERATION_STORE)) {
        const operations = database.createObjectStore(OPERATION_STORE, {
          keyPath: "id",
        });
        operations.createIndex("logical-timestamp", "operation.logicalTimestamp");
      }
      const stagedFiles = database.objectStoreNames.contains(STAGED_FILE_STORE)
        ? request.transaction!.objectStore(STAGED_FILE_STORE)
        : database.createObjectStore(STAGED_FILE_STORE, {
          keyPath: "key",
        });
      if (!stagedFiles.indexNames.contains("workspace-id")) {
        stagedFiles.createIndex("workspace-id", "workspaceId");
      }
      if (!stagedFiles.indexNames.contains("object-id")) {
        stagedFiles.createIndex("object-id", "objectId");
      }
      if (!stagedFiles.indexNames.contains("staged-at")) {
        stagedFiles.createIndex("staged-at", "stagedAt");
      }
      if (!stagedFiles.indexNames.contains("last-accessed-at")) {
        stagedFiles.createIndex("last-accessed-at", "lastAccessedAt");
      }

      if (event.oldVersion < 3) {
        const migratedAt = new Date().toISOString();
        const cursorRequest = stagedFiles.openCursor();
        cursorRequest.onsuccess = () => {
          const cursor = cursorRequest.result;
          if (!cursor) return;
          const legacy = cursor.value as Partial<StagedFileMetadata> &
            Record<string, unknown>;
          const stagedAt =
            typeof legacy.stagedAt === "string" ? legacy.stagedAt : migratedAt;
          cursor.update({
            ...legacy,
            stagedAt,
            lastAccessedAt:
              typeof legacy.lastAccessedAt === "string"
                ? legacy.lastAccessedAt
                : stagedAt,
            pinned: legacy.pinned === true,
            cloudSafe: legacy.cloudSafe === true,
          });
          cursor.continue();
        };
      }
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () =>
      reject(request.error ?? new Error("IndexedDB could not be opened"));
    request.onblocked = () =>
      reject(new Error("IndexedDB upgrade was blocked by another tab"));
  });
}

class IndexedDbBackend implements StoreBackend {
  readonly kind = "indexeddb" as const;

  constructor(private readonly database: IDBDatabase) {}

  async loadState(): Promise<CanvasState | null> {
    const transaction = this.database.transaction(SNAPSHOT_STORE, "readonly");
    const record = await requestResult(
      transaction
        .objectStore(SNAPSHOT_STORE)
        .get(CURRENT_SNAPSHOT_KEY) as IDBRequest<SnapshotRecord | undefined>,
    );
    await transactionDone(transaction);
    return record?.state?.schemaVersion === 1
      ? cloneSerializable(record.state)
      : null;
  }

  async saveState(state: CanvasState): Promise<void> {
    const transaction = this.database.transaction(SNAPSHOT_STORE, "readwrite");
    transaction.objectStore(SNAPSHOT_STORE).put({
      key: CURRENT_SNAPSHOT_KEY,
      state: cloneSerializable(state),
      savedAt: new Date().toISOString(),
    } satisfies SnapshotRecord);
    await transactionDone(transaction);
  }

  async saveStateAndEnqueue(
    state: CanvasState,
    operations: OperationDescription[],
  ): Promise<void> {
    const transaction = this.database.transaction(
      [SNAPSHOT_STORE, OPERATION_STORE],
      "readwrite",
    );
    transaction.objectStore(SNAPSHOT_STORE).put({
      key: CURRENT_SNAPSHOT_KEY,
      state: cloneSerializable(state),
      savedAt: new Date().toISOString(),
    } satisfies SnapshotRecord);
    const operationStore = transaction.objectStore(OPERATION_STORE);
    const enqueuedAt = Date.now();
    for (const operation of operations) {
      operationStore.put({
        id: operation.id,
        operation: cloneSerializable(operation),
        enqueuedAt,
      } satisfies PendingOperationRecord);
    }
    await transactionDone(transaction);
  }

  async clearState(): Promise<void> {
    const transaction = this.database.transaction(SNAPSHOT_STORE, "readwrite");
    transaction.objectStore(SNAPSHOT_STORE).delete(CURRENT_SNAPSHOT_KEY);
    await transactionDone(transaction);
  }

  async enqueueOperation(operation: OperationDescription): Promise<void> {
    return this.enqueueOperations([operation]);
  }

  async enqueueOperations(operations: OperationDescription[]): Promise<void> {
    if (operations.length === 0) return;
    const transaction = this.database.transaction(OPERATION_STORE, "readwrite");
    const store = transaction.objectStore(OPERATION_STORE);
    const enqueuedAt = Date.now();
    for (const operation of operations) {
      store.put({
        id: operation.id,
        operation: cloneSerializable(operation),
        enqueuedAt,
      } satisfies PendingOperationRecord);
    }
    await transactionDone(transaction);
  }

  async listPendingOperations(limit = Number.POSITIVE_INFINITY) {
    const transaction = this.database.transaction(OPERATION_STORE, "readonly");
    const records = await requestResult(
      transaction.objectStore(OPERATION_STORE).getAll() as IDBRequest<
        PendingOperationRecord[]
      >,
    );
    await transactionDone(transaction);
    return records
      .sort(
        (left, right) =>
          left.operation.logicalTimestamp - right.operation.logicalTimestamp ||
          left.enqueuedAt - right.enqueuedAt,
      )
      .slice(0, Math.max(0, limit))
      .map((record) => cloneSerializable(record.operation));
  }

  async pendingOperationCount(): Promise<number> {
    const transaction = this.database.transaction(OPERATION_STORE, "readonly");
    const count = await requestResult(
      transaction.objectStore(OPERATION_STORE).count(),
    );
    await transactionDone(transaction);
    return count;
  }

  async removeOperations(operationIds: OperationId[]): Promise<void> {
    if (operationIds.length === 0) return;
    const transaction = this.database.transaction(OPERATION_STORE, "readwrite");
    const store = transaction.objectStore(OPERATION_STORE);
    for (const operationId of operationIds) store.delete(operationId);
    await transactionDone(transaction);
  }

  async stageFile(input: StageFileInput): Promise<StagedFileMetadata> {
    const record = normalizeStagedFile(input);
    const persistedRecord: PersistedStagedFileRecord = {
      ...stagedFileMetadata(record),
      ...(structuredCloneSupportsBlob(record.blob)
        ? { blob: record.blob }
        : { bytes: await record.blob.arrayBuffer() }),
    };
    const transaction = this.database.transaction(STAGED_FILE_STORE, "readwrite");
    transaction.objectStore(STAGED_FILE_STORE).put(persistedRecord);
    await transactionDone(transaction);
    return stagedFileMetadata(record);
  }

  async getStagedFile(key: string): Promise<StagedFilePayload | null> {
    const transaction = this.database.transaction(STAGED_FILE_STORE, "readwrite");
    const store = transaction.objectStore(STAGED_FILE_STORE);
    const record = await requestResult(
      store.get(key) as IDBRequest<
        PersistedStagedFileRecord | undefined
      >,
    );
    if (!record) {
      await transactionDone(transaction);
      return null;
    }
    const updatedRecord = {
      ...record,
      ...stagedFileMetadata(record),
      lastAccessedAt: new Date().toISOString(),
    } as PersistedStagedFileRecord;
    store.put(updatedRecord);
    await transactionDone(transaction);
    if (updatedRecord.blob && typeof updatedRecord.blob.slice === "function") {
      return {
        metadata: stagedFileMetadata(updatedRecord),
        blob: cloneBlob(updatedRecord.blob),
      };
    }
    if (updatedRecord.bytes) {
      return {
        metadata: stagedFileMetadata(updatedRecord),
        blob: new Blob([updatedRecord.bytes], { type: updatedRecord.mimeType }),
      };
    }
    throw new Error("Staged file bytes are unavailable");
  }

  async listStagedFiles(filter?: StagedFileFilter): Promise<StagedFileMetadata[]> {
    const transaction = this.database.transaction(STAGED_FILE_STORE, "readonly");
    const records = await requestResult(
      transaction.objectStore(STAGED_FILE_STORE).getAll() as IDBRequest<
        PersistedStagedFileRecord[]
      >,
    );
    await transactionDone(transaction);
    return records
      .map(stagedFileMetadata)
      .filter((record) => matchesStagedFileFilter(record, filter))
      .sort(sortStagedFiles);
  }

  async deleteStagedFile(key: string): Promise<void> {
    const transaction = this.database.transaction(STAGED_FILE_STORE, "readwrite");
    transaction.objectStore(STAGED_FILE_STORE).delete(key);
    await transactionDone(transaction);
  }

  async updateStagedFileRetention(
    key: string,
    patch: StagedFileRetentionPatch,
  ): Promise<StagedFileMetadata | null> {
    const transaction = this.database.transaction(STAGED_FILE_STORE, "readwrite");
    const store = transaction.objectStore(STAGED_FILE_STORE);
    const record = await requestResult(
      store.get(key) as IDBRequest<PersistedStagedFileRecord | undefined>,
    );
    if (!record) {
      await transactionDone(transaction);
      return null;
    }
    const updatedRecord = {
      ...record,
      ...stagedFileMetadata(record),
      pinned: patch.pinned ?? record.pinned ?? false,
      cloudSafe: patch.cloudSafe ?? record.cloudSafe ?? false,
    } as PersistedStagedFileRecord;
    store.put(updatedRecord);
    await transactionDone(transaction);
    return stagedFileMetadata(updatedRecord);
  }

  private async deleteStagedFilesMatching(
    predicate: (record: StagedFileMetadata) => boolean,
  ): Promise<StagedFileRemovalResult> {
    const transaction = this.database.transaction(STAGED_FILE_STORE, "readwrite");
    const store = transaction.objectStore(STAGED_FILE_STORE);
    const records = await requestResult(
      store.getAll() as IDBRequest<PersistedStagedFileRecord[]>,
    );
    const matches = records
      .map(stagedFileMetadata)
      .filter(predicate)
      .sort(sortStagedFiles);
    for (const record of matches) store.delete(record.key);
    await transactionDone(transaction);
    return removalResult(matches);
  }

  async deleteStagedFilesByObject(
    workspaceId: WorkspaceId,
    objectId: CanvasObjectId,
  ): Promise<StagedFileRemovalResult> {
    return this.deleteStagedFilesMatching(
      (record) =>
        record.workspaceId === workspaceId && record.objectId === objectId,
    );
  }

  async deleteStagedFilesByWorkspace(
    workspaceId: WorkspaceId,
  ): Promise<StagedFileRemovalResult> {
    return this.deleteStagedFilesMatching(
      (record) => record.workspaceId === workspaceId,
    );
  }

  async stagedFileCount(filter?: StagedFileFilter): Promise<number> {
    if (filter?.workspaceId || filter?.objectId) {
      return (await this.listStagedFiles(filter)).length;
    }
    const transaction = this.database.transaction(STAGED_FILE_STORE, "readonly");
    const count = await requestResult(
      transaction.objectStore(STAGED_FILE_STORE).count(),
    );
    await transactionDone(transaction);
    return count;
  }

  async totalStagedBytes(filter?: StagedFileFilter): Promise<number> {
    return (await this.listStagedFiles(filter)).reduce(
      (total, record) => total + record.size,
      0,
    );
  }

  async evictStagedFiles(
    options: StagedFileEvictionOptions,
  ): Promise<StagedFileEvictionResult> {
    const transaction = this.database.transaction(STAGED_FILE_STORE, "readwrite");
    const store = transaction.objectStore(STAGED_FILE_STORE);
    const records = await requestResult(
      store.getAll() as IDBRequest<PersistedStagedFileRecord[]>,
    );
    const plan = evictionPlan(records.map(stagedFileMetadata), options);
    for (const key of plan.deletedKeys) store.delete(key);
    await transactionDone(transaction);
    return plan;
  }

  async clearAll(): Promise<void> {
    const transaction = this.database.transaction(
      [SNAPSHOT_STORE, OPERATION_STORE, STAGED_FILE_STORE],
      "readwrite",
    );
    transaction.objectStore(SNAPSHOT_STORE).clear();
    transaction.objectStore(OPERATION_STORE).clear();
    transaction.objectStore(STAGED_FILE_STORE).clear();
    await transactionDone(transaction);
  }

  close() {
    this.database.close();
  }
}

class ResilientCanvasLocalStore implements CanvasLocalStore {
  private readonly memory = new MemoryBackend();
  private backend: StoreBackend = this.memory;
  private readonly ready: Promise<void>;

  constructor(databaseName: string) {
    const factory = globalThis.indexedDB;
    this.ready = factory
      ? openDatabase(factory, databaseName)
          .then((database) => {
            this.backend = new IndexedDbBackend(database);
          })
          .catch(() => undefined)
      : Promise.resolve();
  }

  get kind(): LocalStoreKind {
    return this.backend.kind;
  }

  private async run<T>(operation: (backend: StoreBackend) => Promise<T>) {
    await this.ready;
    try {
      return await operation(this.backend);
    } catch {
      if (this.backend.kind === "memory") throw new Error("Memory cache failed");
      this.backend.close();
      this.backend = this.memory;
      return operation(this.backend);
    }
  }

  loadState() {
    return this.run((backend) => backend.loadState());
  }

  saveState(state: CanvasState) {
    return this.run((backend) => backend.saveState(state));
  }

  saveStateAndEnqueue(state: CanvasState, operations: OperationDescription[]) {
    return this.run((backend) => backend.saveStateAndEnqueue(state, operations));
  }

  clearState() {
    return this.run((backend) => backend.clearState());
  }

  enqueueOperation(operation: OperationDescription) {
    return this.run((backend) => backend.enqueueOperation(operation));
  }

  enqueueOperations(operations: OperationDescription[]) {
    return this.run((backend) => backend.enqueueOperations(operations));
  }

  listPendingOperations(limit?: number) {
    return this.run((backend) => backend.listPendingOperations(limit));
  }

  pendingOperationCount() {
    return this.run((backend) => backend.pendingOperationCount());
  }

  removeOperations(operationIds: OperationId[]) {
    return this.run((backend) => backend.removeOperations(operationIds));
  }

  stageFile(input: StageFileInput) {
    const stableInput = {
      ...input,
      key: input.key ?? createStagedFileKey(),
      stagedAt: input.stagedAt ?? new Date().toISOString(),
    };
    return this.run((backend) => backend.stageFile(stableInput));
  }

  getStagedFile(key: string) {
    return this.run((backend) => backend.getStagedFile(key));
  }

  listStagedFiles(filter?: StagedFileFilter) {
    return this.run((backend) => backend.listStagedFiles(filter));
  }

  updateStagedFileRetention(key: string, patch: StagedFileRetentionPatch) {
    return this.run((backend) => backend.updateStagedFileRetention(key, patch));
  }

  deleteStagedFile(key: string) {
    return this.run((backend) => backend.deleteStagedFile(key));
  }

  deleteStagedFilesByObject(
    workspaceId: WorkspaceId,
    objectId: CanvasObjectId,
  ) {
    return this.run((backend) =>
      backend.deleteStagedFilesByObject(workspaceId, objectId),
    );
  }

  deleteStagedFilesByWorkspace(workspaceId: WorkspaceId) {
    return this.run((backend) =>
      backend.deleteStagedFilesByWorkspace(workspaceId),
    );
  }

  stagedFileCount(filter?: StagedFileFilter) {
    return this.run((backend) => backend.stagedFileCount(filter));
  }

  totalStagedBytes(filter?: StagedFileFilter) {
    return this.run((backend) => backend.totalStagedBytes(filter));
  }

  evictStagedFiles(options: StagedFileEvictionOptions) {
    return this.run((backend) => backend.evictStagedFiles(options));
  }

  clearAll() {
    return this.run((backend) => backend.clearAll());
  }

  close() {
    void this.ready.then(() => this.backend.close());
  }
}

/**
 * Creates an offline cache. In SSR, private browsing, or blocked storage
 * environments it degrades to an in-memory implementation with the same API.
 */
export function createCanvasLocalStore(
  databaseName = DATABASE_NAME,
): CanvasLocalStore {
  return new ResilientCanvasLocalStore(databaseName);
}

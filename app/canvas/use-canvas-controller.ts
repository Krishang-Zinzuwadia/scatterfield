"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  createCanvasLocalStore,
  type CanvasLocalStore,
  type LocalStoreKind,
  type StageFileInput,
  type StagedFileEvictionOptions,
  type StagedFileEvictionResult,
  type StagedFileFilter,
  type StagedFileMetadata,
  type StagedFilePayload,
  type StagedFileRemovalResult,
  type StagedFileRetentionPatch,
} from "./local-store";
import {
  createFreshCanvasState,
  createSeededCanvasState,
  type CanvasState,
  type CanvasObject,
  type Device,
  type OperationDescription,
} from "./model";
import {
  applyDomainPatch,
  canvasReducer,
  createActionMeta,
  type CanvasAction,
} from "./reducer";
import { CloudFilesClient, type DeviceFileRequest } from "./cloud-files";
import { downloadVerifiedFile } from "./transfers";

type ServerAccountState = {
  snapshot: unknown;
  version: number;
  createdAt: number;
  updatedAt: number;
};

type ControllerStatus = "hydrating" | "local" | "syncing" | "synced" | "offline" | "error";

export type CanvasController = {
  state: CanvasState;
  dispatch: React.Dispatch<CanvasAction>;
  hydrated: boolean;
  localStoreKind: LocalStoreKind;
  status: ControllerStatus;
  message: string;
  syncNow: () => Promise<void>;
  stageFile: (input: StageFileInput) => Promise<StagedFileMetadata>;
  getStagedFile: (key: string) => Promise<StagedFilePayload | null>;
  listStagedFiles: (filter?: StagedFileFilter) => Promise<StagedFileMetadata[]>;
  updateStagedFileRetention: (
    key: string,
    patch: StagedFileRetentionPatch,
  ) => Promise<StagedFileMetadata | null>;
  deleteStagedFile: (key: string) => Promise<void>;
  deleteStagedFilesByObject: (
    workspaceId: string,
    objectId: string,
  ) => Promise<StagedFileRemovalResult>;
  deleteStagedFilesByWorkspace: (
    workspaceId: string,
  ) => Promise<StagedFileRemovalResult>;
  totalStagedBytes: (filter?: StagedFileFilter) => Promise<number>;
  evictStagedFiles: (
    options: StagedFileEvictionOptions,
  ) => Promise<StagedFileEvictionResult>;
};

const SAVE_DELAY_MS = 700;
const POLL_INTERVAL_MS = 2_000;
const CACHE_PARTITION_KEY = "canvas-active-cache-partition";

export function useCanvasController(): CanvasController {
  const [state, dispatch] = useReducer(canvasReducer, undefined, createSeededCanvasState);
  const [hydrated, setHydrated] = useState(false);
  const [localStoreKind, setLocalStoreKind] = useState<LocalStoreKind>("memory");
  const [status, setStatus] = useState<ControllerStatus>("hydrating");
  const [message, setMessage] = useState("Opening your local workspace…");
  const localStoreRef = useRef<CanvasLocalStore | null>(null);
  const serverRef = useRef<{ version: number } | null>(null);
  const latestStateRef = useRef(state);
  const seenOperationIdsRef = useRef(new Set<string>());
  const savingRef = useRef<Promise<void> | null>(null);
  const cloudFilesClientRef = useRef<CloudFilesClient | null>(null);
  const deviceDownloadsRef = useRef(new Set<string>());

  cloudFilesClientRef.current ??= new CloudFilesClient();

  latestStateRef.current = state;

  useEffect(() => {
    let cancelled = false;
    let openedStore: CanvasLocalStore | null = null;

    void (async () => {
      const databaseName = await resolveCacheDatabaseName();
      if (cancelled) return;
      const localStore = createCanvasLocalStore(databaseName);
      openedStore = localStore;
      localStoreRef.current = localStore;
      const cached = await localStore.loadState();
      if (cancelled) return;
      const initial = cached && isCanvasState(cached)
        ? cached
        : createFreshCanvasState(crypto.randomUUID(), new Date().toISOString());
      dispatch({ type: "state/replace", state: initial });
      setLocalStoreKind(localStore.kind);

      const storedPending = await localStore.listPendingOperations();
      const pending = mergePendingOperations(storedPending, initial.operations);
      const storedIds = new Set(storedPending.map((operation) => operation.id));
      const recovered = pending.filter((operation) => !storedIds.has(operation.id));
      if (recovered.length) await localStore.enqueueOperations(recovered);
      for (const operation of pending) seenOperationIdsRef.current.add(operation.id);

      try {
        const response = await fetch("/api/state", { cache: "no-store" });
        if (response.status === 401) {
          setStatus("local");
          setMessage(`${localSafetyPrefix(localStore)} · Sign in to sync everywhere`);
        } else if (response.status === 204 || response.status === 404) {
          const created = await writeAccountState(initial, 0, pending[0]?.id);
          if (!created.state || !isCanvasState(created.state.snapshot)) {
            throw new Error("Cloud state could not be created");
          }
          serverRef.current = { version: created.state.version };
          if (pending.length) {
            await localStore.removeOperations(pending.map((operation) => operation.id));
            dispatch({
              type: "operation/mark",
              operationIds: pending.map((operation) => operation.id),
              status: "acknowledged",
              updatedAt: new Date().toISOString(),
            });
          }
          setStatus("synced");
          setMessage("Synced to cloud");
        } else if (!response.ok) {
          throw new Error("Cloud workspace is unavailable");
        } else {
          const payload = (await response.json()) as { state?: ServerAccountState };
          if (!payload.state || !isCanvasState(payload.state.snapshot)) {
            throw new Error("Cloud workspace is invalid");
          }
          serverRef.current = { version: payload.state.version };
          const adopted = adoptRemoteSnapshot(payload.state.snapshot, initial);
          const working = pending.length ? replayPending(adopted, pending) : adopted;
          dispatch({ type: "state/replace", state: working });
          await localStore.saveState(working);
          setStatus(pending.length ? "syncing" : "synced");
          setMessage(
            pending.length
              ? `${localSafetyPrefix(localStore)} · Replaying offline changes…`
              : "Synced to cloud",
          );
        }
      } catch {
        setStatus(navigator.onLine ? "error" : "offline");
        setMessage(
          navigator.onLine
            ? `${localSafetyPrefix(localStore)} · Cloud sync will retry`
            : offlineSafetyMessage(localStore),
        );
      } finally {
        if (!cancelled) setHydrated(true);
      }
    })();

    return () => {
      cancelled = true;
      openedStore?.close();
      localStoreRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const localStore = localStoreRef.current;
    if (!localStore) return;

    const unseen = state.operations.filter(
      (operation) => operation.status === "pending" && !seenOperationIdsRef.current.has(operation.id),
    );
    for (const operation of unseen) seenOperationIdsRef.current.add(operation.id);
    void localStore
      .saveStateAndEnqueue(state, unseen)
      .then(() => setLocalStoreKind(localStore.kind));
  }, [hydrated, state]);

  const syncNow = useCallback(async () => {
    if (!hydrated || savingRef.current) return savingRef.current ?? Promise.resolve();
    const task = synchronize(
      latestStateRef.current,
      localStoreRef.current,
      serverRef,
      dispatch,
      setStatus,
      setMessage,
    );
    savingRef.current = task;
    try {
      await task;
    } catch {
      setStatus(navigator.onLine ? "error" : "offline");
      setMessage(
        navigator.onLine
          ? `${localSafetyPrefix(localStoreRef.current)} · Cloud sync will retry`
          : offlineSafetyMessage(localStoreRef.current),
      );
    } finally {
      savingRef.current = null;
    }
  }, [hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => void syncNow(), SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [hydrated, state.revision, syncNow]);

  useEffect(() => {
    if (!hydrated) return;
    const onOnline = () => {
      setStatus("syncing");
      setMessage("Back online · Checking for changes…");
      void syncNow();
    };
    const onOffline = () => {
      setStatus("offline");
      setMessage(offlineSafetyMessage(localStoreRef.current));
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    const poll = window.setInterval(() => {
      if (navigator.onLine && document.visibilityState === "visible") void syncNow();
    }, POLL_INTERVAL_MS);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.clearInterval(poll);
    };
  }, [hydrated, syncNow]);

  useEffect(() => {
    if (!hydrated) return;
    const abort = new AbortController();
    let running = false;
    const processRequests = async () => {
      if (
        running ||
        abort.signal.aborted ||
        !navigator.onLine ||
        document.visibilityState === "hidden"
      ) {
        return;
      }
      const store = localStoreRef.current;
      const client = cloudFilesClientRef.current;
      if (!store || !client) return;
      running = true;
      try {
        await processDeviceFileRequests(
          latestStateRef,
          store,
          client,
          deviceDownloadsRef.current,
          dispatch,
          abort.signal,
        );
      } finally {
        running = false;
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void processRequests();
    };
    void processRequests();
    const timer = window.setInterval(() => void processRequests(), 4_000);
    window.addEventListener("online", processRequests);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      abort.abort();
      window.clearInterval(timer);
      window.removeEventListener("online", processRequests);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [hydrated, state.currentDeviceId]);

  const workspaceSignature = Object.values(state.workspaces)
    .map((workspace) => `${workspace.id}:${workspace.name}:${workspace.deletedAt ?? "active"}`)
    .sort()
    .join("|");

  const cloudFileSignature = Object.values(state.objects)
    .filter((object) => object.kind === "file" || object.kind === "image")
    .map((object) => {
      const referenceId = object.content.file.referenceId;
      return `${object.id}:${referenceId}:${object.deletedAt ?? "active"}:${object.content.file.versionId}`;
    })
    .sort()
    .join("|");

  useEffect(() => {
    if (!hydrated || !navigator.onLine || !serverRef.current) return;
    const controller = new AbortController();
    void reconcileCloudInventory(latestStateRef.current, controller.signal);
    return () => controller.abort();
  }, [cloudFileSignature, hydrated, workspaceSignature, state.currentDeviceId]);

  const stageFile = useCallback(async (input: StageFileInput) => {
    const store = localStoreRef.current;
    if (!store) throw new Error("Local file storage is still opening.");
    let metadata: StagedFileMetadata;
    try {
      metadata = await store.stageFile(input);
    } catch (error) {
      if (!isQuotaExceeded(error)) throw error;
      const eviction = await store.evictStagedFiles({
        bytesToFree: input.blob.size,
        protectedKeys: input.key ? [input.key] : [],
      });
      if (eviction.shortfallBytes > 0) {
        throw new Error(
          "This file is safe, but this device does not have enough removable local storage. Clear a cloud-safe offline copy and try again.",
          { cause: error },
        );
      }
      metadata = await store.stageFile(input);
    }
    setLocalStoreKind(store.kind);
    return metadata;
  }, []);

  const getStagedFile = useCallback(async (key: string) => {
    return localStoreRef.current?.getStagedFile(key) ?? null;
  }, []);

  const listStagedFiles = useCallback(async (filter?: StagedFileFilter) => {
    return localStoreRef.current?.listStagedFiles(filter) ?? [];
  }, []);

  const updateStagedFileRetention = useCallback(
    async (key: string, patch: StagedFileRetentionPatch) => {
      return localStoreRef.current?.updateStagedFileRetention(key, patch) ?? null;
    },
    [],
  );

  const deleteStagedFile = useCallback(async (key: string) => {
    await localStoreRef.current?.deleteStagedFile(key);
  }, []);

  const deleteStagedFilesByObject = useCallback(
    async (workspaceId: string, objectId: string) => {
      return (
        (await localStoreRef.current?.deleteStagedFilesByObject(workspaceId, objectId)) ?? {
          deletedKeys: [],
          deletedCount: 0,
          freedBytes: 0,
        }
      );
    },
    [],
  );

  const deleteStagedFilesByWorkspace = useCallback(async (workspaceId: string) => {
    return (
      (await localStoreRef.current?.deleteStagedFilesByWorkspace(workspaceId)) ?? {
        deletedKeys: [],
        deletedCount: 0,
        freedBytes: 0,
      }
    );
  }, []);

  const totalStagedBytes = useCallback(async (filter?: StagedFileFilter) => {
    return localStoreRef.current?.totalStagedBytes(filter) ?? 0;
  }, []);

  const evictStagedFiles = useCallback(async (options: StagedFileEvictionOptions) => {
    return (
      (await localStoreRef.current?.evictStagedFiles(options)) ?? {
        requestedBytes: options.bytesToFree,
        freedBytes: 0,
        shortfallBytes: options.bytesToFree,
        deletedKeys: [],
        deletedCount: 0,
      }
    );
  }, []);

  return useMemo(
    () => ({
      state,
      dispatch,
      hydrated,
      localStoreKind,
      status,
      message,
      syncNow,
      stageFile,
      getStagedFile,
      listStagedFiles,
      updateStagedFileRetention,
      deleteStagedFile,
      deleteStagedFilesByObject,
      deleteStagedFilesByWorkspace,
      totalStagedBytes,
      evictStagedFiles,
    }),
    [
      state,
      hydrated,
      localStoreKind,
      status,
      message,
      syncNow,
      stageFile,
      getStagedFile,
      listStagedFiles,
      updateStagedFileRetention,
      deleteStagedFile,
      deleteStagedFilesByObject,
      deleteStagedFilesByWorkspace,
      totalStagedBytes,
      evictStagedFiles,
    ],
  );
}

async function processDeviceFileRequests(
  latestState: { current: CanvasState },
  store: CanvasLocalStore,
  client: CloudFilesClient,
  inFlight: Set<string>,
  dispatch: React.Dispatch<CanvasAction>,
  signal: AbortSignal,
): Promise<void> {
  const state = latestState.current;
  const deviceId = state.currentDeviceId;
  let requests: DeviceFileRequest[];
  try {
    requests = await client.listDeviceFileRequests(deviceId, signal);
  } catch (error) {
    if (isAbortError(error)) return;
    return;
  }

  for (const request of requests) {
    if (signal.aborted) return;
    const object = Object.values(latestState.current.objects).find(
      (candidate) =>
        (candidate.kind === "file" || candidate.kind === "image") &&
        !candidate.deletedAt &&
        candidate.content.file.referenceId === request.fileReferenceId,
    );
    if (!object || (object.kind !== "file" && object.kind !== "image")) continue;
    const asset = object.content.file;
    const availabilityKey = `${object.id}:${deviceId}`;
    const availability = latestState.current.deviceAvailability[availabilityKey];
    const now = new Date().toISOString();

    if (!availability || availability.desired !== request.desiredState) {
      dispatch({
        type: "device-availability/request",
        objectId: object.id,
        deviceId,
        desired: request.desiredState,
        totalBytes: asset.size,
        meta: createActionMeta(deviceId, Date.now()),
      });
    }

    if (request.desiredState === "cloud-only") {
      if (asset.localBlobKey && asset.sync.cloud.state === "available") {
        await store.deleteStagedFile(asset.localBlobKey);
        const current = latestState.current.objects[object.id];
        if (current && (current.kind === "file" || current.kind === "image")) {
          dispatch({
            type: "object/update",
            object: replaceObjectFile(current, {
              ...current.content.file,
              localBlobKey: undefined,
            }),
            meta: createActionMeta(deviceId, Date.now()),
          });
        }
      }
      const nextActual = request.actualState === "cloud-only" ? "cloud-only" : "removed";
      if (availability?.actual !== nextActual || availability.bytesDownloaded !== 0) {
        dispatch({
          type: "device-availability/update-actual",
          objectId: object.id,
          deviceId,
          actual: nextActual,
          bytesDownloaded: 0,
          updatedAt: now,
        });
      }
      if (request.actualState !== "removed" && request.actualState !== "cloud-only") {
        await client.updateDeviceFilePolicy(
          deviceId,
          request.fileReferenceId,
          {
            desiredState: "cloud-only",
            actualState: "removed",
            actualVersionId: null,
            bytesDownloaded: 0,
          },
          signal,
        ).catch(() => undefined);
      }
      continue;
    }

    if (asset.localBlobKey && asset.versionId === request.currentVersionId) {
      await store.updateStagedFileRetention(asset.localBlobKey, {
        pinned: true,
        cloudSafe: asset.sync.cloud.state === "available",
      });
      if (availability?.actual !== "available" || availability.bytesDownloaded !== asset.size) {
        dispatch({
          type: "device-availability/update-actual",
          objectId: object.id,
          deviceId,
          actual: "available",
          bytesDownloaded: asset.size,
          updatedAt: now,
        });
      }
      if (
        request.actualState !== "available" ||
        request.actualVersionId !== request.currentVersionId
      ) {
        await client.updateDeviceFilePolicy(
          deviceId,
          request.fileReferenceId,
          {
            desiredState: "keep-local",
            actualState: "available",
            actualVersionId: request.currentVersionId,
            bytesDownloaded: asset.size,
          },
          signal,
        ).catch(() => undefined);
      }
      continue;
    }

    if (
      !request.file.currentVersionId ||
      !request.file.contentHash ||
      request.file.size === null ||
      !request.file.mimeType ||
      !request.file.downloadUrl
    ) {
      continue;
    }
    const transferKey = `${deviceId}:${request.fileReferenceId}:${request.file.currentVersionId}`;
    if (inFlight.has(transferKey)) continue;
    inFlight.add(transferKey);
    const transferId = `device-download:${transferKey}`;
    dispatch({
      type: "transfer/upsert",
      transfer: {
        id: transferId,
        workspaceId: object.workspaceId,
        objectId: object.id,
        deviceId,
        direction: "download",
        state: "running",
        bytesTransferred: Math.min(request.bytesDownloaded, request.file.size),
        totalBytes: request.file.size,
        createdAt: now,
        updatedAt: now,
      },
    });

    try {
      await client.updateDeviceFilePolicy(
        deviceId,
        request.fileReferenceId,
        {
          desiredState: "keep-local",
          actualState: "downloading",
          actualVersionId: request.file.currentVersionId,
          bytesDownloaded: 0,
        },
        signal,
      );
      const blob = await downloadVerifiedFile(request.fileReferenceId, {
        url: request.file.downloadUrl,
        expectedContentHash: request.file.contentHash,
        signal,
      });
      const staged = await store.stageFile({
        workspaceId: object.workspaceId,
        objectId: object.id,
        blob,
        name: request.file.displayName,
        mimeType: request.file.mimeType,
        contentHash: request.file.contentHash,
        pinned: true,
        cloudSafe: true,
      });
      const current = latestState.current.objects[object.id];
      if (
        !current ||
        (current.kind !== "file" && current.kind !== "image") ||
        current.content.file.versionId !== request.file.currentVersionId
      ) {
        await store.deleteStagedFile(staged.key);
        throw new Error("The file changed while it was downloading.");
      }
      const completedAt = new Date().toISOString();
      dispatch({
        type: "object/update",
        object: replaceObjectFile(current, {
          ...current.content.file,
          localBlobKey: staged.key,
          sync: {
            ...current.content.file.sync,
            local: { state: "saved", updatedAt: completedAt },
          },
        }),
        meta: createActionMeta(deviceId, Date.now()),
      });
      dispatch({
        type: "device-availability/update-actual",
        objectId: object.id,
        deviceId,
        actual: "available",
        bytesDownloaded: blob.size,
        updatedAt: completedAt,
      });
      dispatch({
        type: "transfer/update",
        transferId,
        changes: {
          state: "completed",
          bytesTransferred: blob.size,
          totalBytes: blob.size,
          updatedAt: completedAt,
        },
      });
      await client.updateDeviceFilePolicy(
        deviceId,
        request.fileReferenceId,
        {
          desiredState: "keep-local",
          actualState: "available",
          actualVersionId: request.file.currentVersionId,
          bytesDownloaded: blob.size,
        },
        signal,
      );
    } catch (error) {
      if (isAbortError(error)) return;
      const failedAt = new Date().toISOString();
      const message = error instanceof Error ? error.message : "Download failed";
      dispatch({
        type: "device-availability/update-actual",
        objectId: object.id,
        deviceId,
        actual: "failed",
        bytesDownloaded: 0,
        updatedAt: failedAt,
        error: message,
      });
      dispatch({
        type: "transfer/update",
        transferId,
        changes: { state: "failed", updatedAt: failedAt, error: message },
      });
      await client.updateDeviceFilePolicy(
        deviceId,
        request.fileReferenceId,
        {
          desiredState: "keep-local",
          actualState: "failed",
          actualVersionId: request.file.currentVersionId,
          bytesDownloaded: 0,
        },
        signal,
      ).catch(() => undefined);
    } finally {
      inFlight.delete(transferKey);
    }
  }
}

function replaceObjectFile(
  object: Extract<CanvasObject, { kind: "file" | "image" }>,
  file: Extract<CanvasObject, { kind: "file" | "image" }>["content"]["file"],
): CanvasObject {
  return object.kind === "image"
    ? { ...object, content: { ...object.content, file } }
    : { ...object, content: { file } };
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    error.name === "AbortError"
  );
}

async function synchronize(
  state: CanvasState,
  localStore: CanvasLocalStore | null,
  serverRef: React.MutableRefObject<{ version: number } | null>,
  dispatch: React.Dispatch<CanvasAction>,
  setStatus: React.Dispatch<React.SetStateAction<ControllerStatus>>,
  setMessage: React.Dispatch<React.SetStateAction<string>>,
): Promise<void> {
  if (!navigator.onLine) {
    setStatus("offline");
    setMessage(offlineSafetyMessage(localStore));
    return;
  }
  if (!serverRef.current) {
    setStatus("local");
    setMessage(`${localSafetyPrefix(localStore)} · Sign in to sync everywhere`);
    return;
  }

  const pending = localStore ? await localStore.listPendingOperations() : pendingOperations(state.operations);
  if (!pending.length) {
    await pullLatest(state, serverRef, localStore, dispatch, setStatus, setMessage);
    return;
  }

  setStatus("syncing");
  setMessage(`${localSafetyPrefix(localStore)} · Syncing metadata…`);
  let workingState = state;
  let expectedVersion = serverRef.current.version;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const result = await writeAccountState(
      workingState,
      expectedVersion,
      pending[0]?.id,
    );
    if (result.unauthorized) {
      serverRef.current = null;
      setStatus("local");
      setMessage(`${localSafetyPrefix(localStore)} · Sign in to sync everywhere`);
      return;
    }
    if (result.conflict && result.state && isCanvasState(result.state.snapshot)) {
      expectedVersion = result.state.version;
      workingState = replayPending(adoptRemoteSnapshot(result.state.snapshot, state), pending);
      continue;
    }
    if (!result.state) throw new Error(result.error ?? "Workspace sync failed");

    serverRef.current.version = result.state.version;
    const operationIds = pending.map((operation) => operation.id);
    if (localStore) {
      await localStore.removeOperations(operationIds);
      await localStore.saveState(workingState);
    }
    dispatch({
      type: "operation/mark",
      operationIds,
      status: "acknowledged",
      updatedAt: new Date().toISOString(),
    });
    setStatus("synced");
    setMessage("Synced to cloud");
    return;
  }
  throw new Error("Workspace changed repeatedly while synchronizing");
}

async function pullLatest(
  localState: CanvasState,
  serverRef: React.MutableRefObject<{ version: number } | null>,
  localStore: CanvasLocalStore | null,
  dispatch: React.Dispatch<CanvasAction>,
  setStatus: React.Dispatch<React.SetStateAction<ControllerStatus>>,
  setMessage: React.Dispatch<React.SetStateAction<string>>,
) {
  if (!serverRef.current) return;
  try {
    const response = await fetch("/api/state", { cache: "no-store" });
    if (response.status === 401) {
      serverRef.current = null;
      setStatus("local");
      setMessage(`${localSafetyPrefix(localStore)} · Sign in to sync everywhere`);
      return;
    }
    if (!response.ok) throw new Error("Cloud state is unavailable");
    const payload = (await response.json()) as { state?: ServerAccountState };
    if (
      payload.state &&
      payload.state.version > serverRef.current.version &&
      isCanvasState(payload.state.snapshot)
    ) {
      serverRef.current.version = payload.state.version;
      const adopted = adoptRemoteSnapshot(payload.state.snapshot, localState);
      dispatch({ type: "state/replace", state: adopted });
      await localStore?.saveState(adopted);
    }
    setStatus("synced");
    setMessage("Synced to cloud");
  } catch {
    setStatus(navigator.onLine ? "error" : "offline");
    setMessage(
      navigator.onLine
        ? `${localSafetyPrefix(localStore)} · Cloud sync will retry`
        : offlineSafetyMessage(localStore),
    );
  }
}

async function writeAccountState(
  state: CanvasState,
  expectedVersion: number,
  operationId = crypto.randomUUID(),
): Promise<{
  state?: ServerAccountState;
  conflict?: boolean;
  unauthorized?: boolean;
  error?: string;
}> {
  const response = await fetch("/api/state", {
    method: "PUT",
    headers: {
      "content-type": "application/json",
      "x-canvas-operation-id": operationId,
      "x-canvas-device-id": state.currentDeviceId,
    },
    body: JSON.stringify({
      snapshot: serverSafeSnapshot(state),
      expectedVersion,
    }),
  });
  if (response.status === 401) return { unauthorized: true };
  const payload = (await response.json()) as {
    state?: ServerAccountState;
    error?: string;
  };
  if (response.status === 409) return { ...payload, conflict: true };
  if (!response.ok) return { error: payload.error ?? "Workspace sync failed" };
  return payload;
}

async function reconcileCloudInventory(state: CanvasState, signal: AbortSignal): Promise<void> {
  try {
    const [workspaceResponse, activeFilesResponse, trashedFilesResponse] = await Promise.all([
      fetch("/api/workspaces", { cache: "no-store", signal }),
      fetch("/api/files", { cache: "no-store", signal }),
      fetch("/api/files?trash=true", { cache: "no-store", signal }),
      registerCurrentDevice(state, signal),
    ]);
    if (workspaceResponse.ok) {
      const payload = (await workspaceResponse.json()) as {
        workspaces?: Array<{ id: string }>;
      };
      const existing = new Set((payload.workspaces ?? []).map((workspace) => workspace.id));
      for (const workspace of Object.values(state.workspaces)) {
        if (workspace.deletedAt || existing.has(workspace.id)) continue;
        const response = await fetch("/api/workspaces", {
          method: "POST",
          headers: { "content-type": "application/json" },
          signal,
          body: JSON.stringify({
            id: workspace.id,
            name: workspace.name,
            snapshot: { schemaVersion: 1, workspaceId: workspace.id },
          }),
        });
        if (response.ok) existing.add(workspace.id);
      }
    }

    if (activeFilesResponse.ok && trashedFilesResponse.ok) {
      const activePayload = (await activeFilesResponse.json()) as {
        files?: Array<{ id: string }>;
      };
      const trashPayload = (await trashedFilesResponse.json()) as {
        files?: Array<{ id: string }>;
      };
      const active = new Set((activePayload.files ?? []).map((file) => file.id));
      const trashed = new Set((trashPayload.files ?? []).map((file) => file.id));
      for (const object of Object.values(state.objects)) {
        const referenceId = cloudReferenceFor(object);
        if (!referenceId) continue;
        if (object.deletedAt && active.has(referenceId)) {
          await fetch(`/api/files/${encodeURIComponent(referenceId)}`, {
            method: "DELETE",
            signal,
          });
        } else if (!object.deletedAt && trashed.has(referenceId)) {
          await fetch(`/api/files/${encodeURIComponent(referenceId)}/restore`, {
            method: "POST",
            signal,
          });
        }
      }
    }
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "AbortError")) {
      // Metadata sync remains authoritative; inventory reconciliation retries
      // on the next workspace change or reload.
    }
  }
}

function cloudReferenceFor(object: CanvasObject): string | null {
  if (object.kind !== "file" && object.kind !== "image") return null;
  const referenceId = object.content.file.referenceId;
  return referenceId.startsWith("local-") ? null : referenceId;
}

async function registerCurrentDevice(state: CanvasState, signal: AbortSignal): Promise<void> {
  const device = state.devices[state.currentDeviceId];
  if (!device) return;
  await fetch("/api/devices", {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal,
    body: JSON.stringify({
      id: device.id,
      name: device.name,
      platform: device.platform,
      status: navigator.onLine ? "online" : "offline",
      localStorageLimit: device.localStorageLimit,
    }),
  });
}

function mergePendingOperations(
  stored: OperationDescription[],
  snapshotOperations: OperationDescription[],
): OperationDescription[] {
  const operations = new Map(stored.map((operation) => [operation.id, operation]));
  for (const operation of snapshotOperations) {
    if (operation.status === "pending" && !operations.has(operation.id)) {
      operations.set(operation.id, operation);
    }
  }
  return [...operations.values()].sort(
    (left, right) => left.logicalTimestamp - right.logicalTimestamp,
  );
}

function pendingOperations(operations: OperationDescription[]): OperationDescription[] {
  return operations.filter((operation) => operation.status === "pending");
}

function replayPending(state: CanvasState, operations: OperationDescription[]): CanvasState {
  return operations.reduce(
    (current, operation) => applyDomainPatch(current, operation.forward),
    state,
  );
}

function adoptRemoteSnapshot(remote: CanvasState, local: CanvasState): CanvasState {
  const currentDevice = local.devices[local.currentDeviceId];
  const devices = Object.fromEntries(
    Object.entries({
      ...remote.devices,
      ...(currentDevice ? { [currentDevice.id]: currentDevice } : {}),
    }).map(([id, device]) => [id, { ...device, current: id === local.currentDeviceId }]),
  ) as Record<string, Device>;
  const localViewports = Object.fromEntries(
    Object.entries(local.viewports).filter(([, viewport]) => viewport.deviceId === local.currentDeviceId),
  );
  const activeWorkspaceId = remote.workspaces[local.activeWorkspaceId] && !remote.workspaces[local.activeWorkspaceId].deletedAt
    ? local.activeWorkspaceId
    : remote.activeWorkspaceId;
  const objects = Object.fromEntries(
    Object.entries(remote.objects).map(([id, object]) => {
      const localObject = local.objects[id];
      if (
        (object.kind !== "file" && object.kind !== "image") ||
        !localObject ||
        (localObject.kind !== "file" && localObject.kind !== "image")
      ) {
        return [id, object];
      }
      const localAsset = localObject.content.file;
      if (!localAsset.localBlobKey && !localAsset.previewUrl?.startsWith("blob:")) {
        return [id, object];
      }
      const file = {
        ...object.content.file,
        localBlobKey: localAsset.localBlobKey,
        uploadSessionId: localAsset.uploadSessionId,
        previewUrl: localAsset.previewUrl?.startsWith("blob:")
          ? localAsset.previewUrl
          : object.content.file.previewUrl,
        sync: {
          ...object.content.file.sync,
          local: localAsset.sync.local,
        },
      };
      return object.kind === "image"
        ? [id, { ...object, content: { ...object.content, file } }]
        : [id, { ...object, content: { file } }];
    }),
  ) as CanvasState["objects"];
  return {
    ...remote,
    currentDeviceId: local.currentDeviceId,
    activeWorkspaceId,
    devices,
    objects,
    viewports: { ...remote.viewports, ...localViewports },
    selection: {
      workspaceId: activeWorkspaceId,
      objectIds: [],
      regionIds: [],
      connectionIds: [],
    },
    operations: [],
    history: { undo: [], redo: [] },
  };
}

function serverSafeSnapshot(state: CanvasState): CanvasState {
  const objects = Object.fromEntries(
    Object.entries(state.objects).map(([id, object]) => {
      if (object.kind !== "file" && object.kind !== "image") return [id, object];
      const {
        localBlobKey: _localBlobKey,
        uploadSessionId: _uploadSessionId,
        ...portableFile
      } = object.content.file;
      const file = portableFile.previewUrl?.startsWith("blob:")
        ? { ...portableFile, previewUrl: undefined }
        : portableFile;
      return object.kind === "image"
        ? [id, { ...object, content: { ...object.content, file } }]
        : [id, { ...object, content: { file } }];
    }),
  ) as CanvasState["objects"];
  return {
    ...state,
    objects,
    selection: {
      workspaceId: state.activeWorkspaceId,
      objectIds: [],
      regionIds: [],
      connectionIds: [],
    },
    operations: [],
    history: { undo: [], redo: [] },
  };
}

function isCanvasState(value: unknown): value is CanvasState {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<CanvasState>;
  return (
    candidate.schemaVersion === 1 &&
    typeof candidate.activeWorkspaceId === "string" &&
    typeof candidate.currentDeviceId === "string" &&
    !!candidate.workspaces &&
    !!candidate.objects &&
    !!candidate.viewports
  );
}

function localSafetyPrefix(store: CanvasLocalStore | null): string {
  return store?.kind === "indexeddb" ? "Saved on this device" : "Kept for this session";
}

function offlineSafetyMessage(store: CanvasLocalStore | null): string {
  return store?.kind === "indexeddb"
    ? "Offline · Changes are safe on this device"
    : "Offline · Keep this tab open until persistent storage is available";
}

function isQuotaExceeded(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    (error.name === "QuotaExceededError" || error.code === DOMException.QUOTA_EXCEEDED_ERR)
  );
}

async function resolveCacheDatabaseName(): Promise<string> {
  let remembered: string | null = null;
  try {
    remembered = window.localStorage.getItem(CACHE_PARTITION_KEY);
  } catch {
    // Restricted contexts still receive an isolated in-memory/random partition.
  }

  if (navigator.onLine) {
    try {
      const response = await fetch("/api/session", { cache: "no-store" });
      if (response.ok) {
        const payload = (await response.json()) as { user?: { id?: unknown } };
        if (typeof payload.user?.id === "string" && payload.user.id) {
          const partition = await identityPartition(payload.user.id);
          try {
            window.localStorage.setItem(CACHE_PARTITION_KEY, partition);
          } catch {
            // The database name is still partitioned for this session.
          }
          return `canvas-local-cache-${partition}`;
        }
      } else if (response.status === 401) {
        return "canvas-local-cache-signed-out";
      }
    } catch {
      // Treat a failed identity check as an offline start and use the last
      // verified partition rather than mixing it with a guest cache.
    }
  }

  if (remembered) return `canvas-local-cache-${remembered}`;
  const anonymous = `anonymous-${crypto.randomUUID()}`;
  try {
    window.localStorage.setItem(CACHE_PARTITION_KEY, anonymous);
  } catch {
    // A random partition still prevents accidental reuse during this load.
  }
  return `canvas-local-cache-${anonymous}`;
}

async function identityPartition(identity: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity));
  return Array.from(new Uint8Array(digest).slice(0, 16), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import * as Crypto from "expo-crypto";
import type { DocumentPickerAsset } from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";
import { createContext, useCallback, useEffect, useMemo, useRef } from "react";
import { use } from "react";

import { ApiError, CanvasApi } from "@/api/client";
import type { FileAsset, FileMetadata, UploadedFile } from "@/api/types";
import { useAuth } from "@/auth/auth-provider";
import { useNetworkStatus } from "@/hooks/use-network-status";
import { type PendingCapture } from "@/state/canvas-mutations";
import { useCanvasData } from "@/state/canvas-data-provider";
import { transferStore, useTransfers, type TransferEntry } from "@/state/transfer-store";
import { safeFileName } from "@/utils/format";

const HASH_CHUNK_SIZE = 4 * 1024 * 1024;
const DEFAULT_UPLOAD_CHUNK_SIZE = 8 * 1024 * 1024;

type TransferContextValue = {
  transfers: TransferEntry[];
  stageUpload: (asset: DocumentPickerAsset, workspaceId: string) => Promise<string>;
  stageDownload: (file: FileMetadata) => Promise<string>;
  retry: (id: string) => Promise<void>;
  cancel: (id: string) => Promise<void>;
  remove: (id: string) => void;
};

const TransferContext = createContext<TransferContextValue | null>(null);

export function TransferProvider({ children }: { children: React.ReactNode }) {
  const { config } = useAuth();
  const { enqueueCapture } = useCanvasData();
  const network = useNetworkStatus();
  const transfers = useTransfers();
  const controllers = useRef(new Map<string, AbortController>());
  const resuming = useRef(false);
  const api = useMemo(() => (config ? new CanvasApi(config) : null), [config]);

  const finishUploadedFile = useCallback(
    async (entry: TransferEntry, uploaded: UploadedFile) => {
      const now = new Date().toISOString();
      const file: FileAsset = {
        referenceId: uploaded.id,
        versionId: uploaded.versionId,
        name: uploaded.displayName,
        mimeType: uploaded.mimeType,
        category: categoryForFile(uploaded.displayName, uploaded.mimeType),
        size: uploaded.size,
        contentHash: uploaded.contentHash,
        sync: {
          local: { state: "saved", updatedAt: now },
          metadata: { state: "pending", updatedAt: now },
          cloud: { state: "available", updatedAt: now },
        },
      };
      const capture: PendingCapture = {
        id: `object-${Crypto.randomUUID()}`,
        kind: "file",
        workspaceId: entry.workspaceId,
        title: entry.displayName,
        file,
        createdAt: now,
      };
      await enqueueCapture(capture);
      transferStore.update(entry.id, {
        state: "completed",
        bytesTransferred: entry.totalBytes,
        fileReferenceId: uploaded.id,
        versionId: uploaded.versionId,
        contentHash: uploaded.contentHash,
        error: undefined,
      });
    },
    [enqueueCapture],
  );

  const runUpload = useCallback(
    async (id: string) => {
      const entry = transferStore.get(id);
      if (!entry || entry.direction !== "upload" || !entry.localUri || !api || !config) return;
      if (!network.isOnline) {
        transferStore.update(id, { state: "queued", error: "Waiting for an internet connection." });
        return;
      }
      const controller = new AbortController();
      controllers.current.set(id, controller);
      try {
        const file = new File(entry.localUri);
        if (!file.exists) {
          throw new ApiError("The staged file is no longer available on this device.", 0, "LOCAL_FILE_MISSING");
        }
        const totalBytes = file.size;
        transferStore.update(id, { state: "hashing", totalBytes, error: undefined });
        const contentHash = entry.contentHash ?? (await hashFile(file, controller.signal));
        transferStore.update(id, { contentHash, state: "running", bytesTransferred: 0 });

        let sessionId = entry.sessionId;
        let chunkSize = entry.chunkSize ?? DEFAULT_UPLOAD_CHUNK_SIZE;
        let fileReferenceId = entry.fileReferenceId;
        let versionId = entry.versionId;
        let confirmedParts: Array<{ partNumber: number; etag: string; size: number }> = [];

        if (sessionId) {
          const resumed = await api.getUploadSession(sessionId, controller.signal);
          fileReferenceId = resumed.fileReferenceId;
          versionId = resumed.versionId;
          confirmedParts = resumed.parts;
        } else {
          const initiated = await api.initiateUpload(
            {
              workspaceId: entry.workspaceId,
              displayName: entry.displayName,
              mimeType: entry.mimeType,
              size: totalBytes,
              contentHash,
              deviceId: config.deviceId,
            },
            controller.signal,
          );
          if (initiated.deduplicated && initiated.file) {
            await finishUploadedFile(entry, initiated.file);
            return;
          }
          if (!initiated.session) {
            throw new ApiError("The server did not create an upload session.", 502, "UPLOAD_NOT_STARTED");
          }
          sessionId = initiated.session.id;
          chunkSize = initiated.session.chunkSize;
          fileReferenceId = initiated.session.fileReferenceId;
          versionId = initiated.session.versionId;
          transferStore.update(id, { sessionId, chunkSize, fileReferenceId, versionId });
        }

        const uploadedByPart = new Map(confirmedParts.map((part) => [part.partNumber, part]));
        let uploadedBytes = confirmedParts.reduce((sum, part) => sum + part.size, 0);
        transferStore.update(id, { bytesTransferred: uploadedBytes });
        const partCount = Math.ceil(totalBytes / chunkSize);
        for (let partNumber = 1; partNumber <= partCount; partNumber += 1) {
          if (controller.signal.aborted) throw abortError();
          if (uploadedByPart.has(partNumber)) continue;
          const start = (partNumber - 1) * chunkSize;
          const end = Math.min(totalBytes, start + chunkSize);
          const blob = file.slice(start, end, entry.mimeType);
          const uploaded = await api.putUploadPart(sessionId, partNumber, blob, controller.signal);
          uploadedByPart.set(partNumber, { ...uploaded, size: end - start });
          uploadedBytes += end - start;
          transferStore.update(id, { bytesTransferred: uploadedBytes });
        }
        const parts = [...uploadedByPart.values()]
          .sort((left, right) => left.partNumber - right.partNumber)
          .map(({ partNumber, etag }) => ({ partNumber, etag }));
        const uploaded = await api.completeUpload(sessionId, parts, controller.signal);
        await finishUploadedFile(
          { ...entry, fileReferenceId, versionId, contentHash, sessionId, chunkSize },
          uploaded,
        );
      } catch (error) {
        const aborted = controller.signal.aborted || (error instanceof Error && error.name === "AbortError");
        const offline = error instanceof ApiError && error.code === "NETWORK_ERROR";
        transferStore.update(id, {
          state: aborted ? "paused" : offline ? "queued" : "failed",
          error: aborted
            ? "Paused on this device."
            : error instanceof Error
              ? error.message
              : "The upload could not continue. The local file is still safe.",
        });
      } finally {
        controllers.current.delete(id);
      }
    },
    [api, config, finishUploadedFile, network.isOnline],
  );

  const runDownload = useCallback(
    async (id: string) => {
      const entry = transferStore.get(id);
      if (!entry || entry.direction !== "download" || !entry.fileReferenceId || !api || !config) return;
      if (!network.isOnline) {
        transferStore.update(id, { state: "queued", error: "Waiting for an internet connection." });
        return;
      }
      const controller = new AbortController();
      controllers.current.set(id, controller);
      let destination: File | null = null;
      try {
        const directory = new Directory(Paths.document, "Scatterfield downloads");
        if (!directory.exists) directory.create({ idempotent: true, intermediates: true });
        destination = new File(directory, `${entry.fileReferenceId}-${safeFileName(entry.displayName)}`);
        let offset = destination.exists ? destination.size : 0;
        let hash = sha256.create();
        if (offset > 0) await updateHashFromFile(destination, hash, controller.signal);

        await api.updateAvailability(
          config.deviceId,
          entry.fileReferenceId,
          {
            desiredState: "keep_local",
            actualState: "downloading",
            actualVersionId: entry.versionId ?? null,
            bytesDownloaded: offset,
          },
          controller.signal,
        );
        transferStore.update(id, {
          state: "running",
          bytesTransferred: offset,
          localUri: destination.uri,
          error: undefined,
        });

        let response = await api.openFileDownload(entry.fileReferenceId, offset, controller.signal);
        if (offset > 0 && response.status !== 206) {
          destination.create({ overwrite: true });
          offset = 0;
          hash = sha256.create();
          response = await api.openFileDownload(entry.fileReferenceId, 0, controller.signal);
        } else if (!destination.exists) {
          destination.create({ overwrite: true });
        }
        const handle = destination.open();
        handle.offset = offset;
        try {
          const reader = response.body?.getReader();
          if (!reader) throw new ApiError("The download body was empty.", 502, "EMPTY_DOWNLOAD");
          while (true) {
            if (controller.signal.aborted) throw abortError();
            const { done, value } = await reader.read();
            if (done) break;
            handle.writeBytes(value);
            hash.update(value);
            offset += value.byteLength;
            transferStore.update(id, { bytesTransferred: offset });
          }
          reader.releaseLock();
        } finally {
          handle.close();
        }

        const expectedHash = entry.contentHash ?? response.headers.get("x-canvas-content-sha256");
        const actualHash = bytesToHex(hash.digest());
        if (expectedHash && actualHash.toLowerCase() !== expectedHash.toLowerCase()) {
          destination.delete();
          throw new ApiError(
            "The downloaded file failed integrity verification and was removed.",
            422,
            "HASH_MISMATCH",
          );
        }
        await api.updateAvailability(
          config.deviceId,
          entry.fileReferenceId,
          {
            desiredState: "keep_local",
            actualState: "available",
            actualVersionId: entry.versionId ?? null,
            bytesDownloaded: offset,
          },
          controller.signal,
        );
        transferStore.update(id, {
          state: "completed",
          totalBytes: offset,
          bytesTransferred: offset,
          localUri: destination.uri,
          contentHash: actualHash,
          error: undefined,
        });
      } catch (error) {
        const aborted = controller.signal.aborted || (error instanceof Error && error.name === "AbortError");
        const offline = error instanceof ApiError && error.code === "NETWORK_ERROR";
        const bytes = destination?.exists ? destination.size : entry.bytesTransferred;
        transferStore.update(id, {
          state: aborted ? "paused" : offline ? "queued" : "failed",
          bytesTransferred: bytes,
          localUri: destination?.uri ?? entry.localUri,
          error: aborted
            ? "Paused. The partial download will resume later."
            : error instanceof Error
              ? error.message
              : "The download could not continue.",
        });
        if (api && config && entry.fileReferenceId && network.isOnline) {
          void api
            .updateAvailability(config.deviceId, entry.fileReferenceId, {
              desiredState: "keep_local",
              actualState: aborted ? "paused" : "failed",
              actualVersionId: entry.versionId ?? null,
              bytesDownloaded: bytes,
            })
            .catch(() => undefined);
        }
      } finally {
        controllers.current.delete(id);
      }
    },
    [api, config, network.isOnline],
  );

  const retry = useCallback(
    async (id: string) => {
      const entry = transferStore.get(id);
      if (!entry || entry.state === "running" || entry.state === "hashing") return;
      if (entry.direction === "upload") await runUpload(id);
      else await runDownload(id);
    },
    [runDownload, runUpload],
  );

  const stageUpload = useCallback(
    async (asset: DocumentPickerAsset, workspaceId: string) => {
      const id = `transfer-${Crypto.randomUUID()}`;
      const now = Date.now();
      const entry: TransferEntry = {
        id,
        direction: "upload",
        state: "queued",
        displayName: asset.name || "Untitled file",
        mimeType: asset.mimeType || "application/octet-stream",
        workspaceId,
        totalBytes: asset.size ?? 0,
        bytesTransferred: 0,
        localUri: asset.uri,
        createdAt: now,
        updatedAt: now,
      };
      transferStore.add(entry);
      if (network.isOnline) void runUpload(id);
      return id;
    },
    [network.isOnline, runUpload],
  );

  const stageDownload = useCallback(
    async (file: FileMetadata) => {
      const existing = transferStore
        .list()
        .find(
          (entry) =>
            entry.direction === "download" &&
            entry.fileReferenceId === file.id &&
            entry.versionId === file.currentVersionId &&
            entry.state !== "cancelled",
        );
      if (existing) {
        if (existing.state !== "completed") void runDownload(existing.id);
        return existing.id;
      }
      const id = `transfer-${Crypto.randomUUID()}`;
      const now = Date.now();
      transferStore.add({
        id,
        direction: "download",
        state: "queued",
        displayName: file.displayName,
        mimeType: file.mimeType || "application/octet-stream",
        workspaceId: file.workspaceId,
        totalBytes: file.size ?? 0,
        bytesTransferred: 0,
        fileReferenceId: file.id,
        versionId: file.currentVersionId ?? undefined,
        contentHash: file.contentHash ?? undefined,
        createdAt: now,
        updatedAt: now,
      });
      if (network.isOnline) void runDownload(id);
      return id;
    },
    [network.isOnline, runDownload],
  );

  const cancel = useCallback(
    async (id: string) => {
      controllers.current.get(id)?.abort("user");
      const entry = transferStore.get(id);
      if (!entry) return;
      if (entry.direction === "upload" && entry.sessionId && api) {
        await api.cancelUpload(entry.sessionId).catch(() => undefined);
      }
      transferStore.update(id, { state: "cancelled", error: "Cancelled on this device." });
    },
    [api],
  );

  const remove = useCallback((id: string) => {
    const entry = transferStore.get(id);
    if (entry && entry.state !== "running" && entry.state !== "hashing") transferStore.remove(id);
  }, []);

  useEffect(() => {
    if (!network.isOnline || resuming.current) return;
    const queued = transferStore
      .list()
      .filter((entry) => entry.state === "queued")
      .slice(0, 2);
    if (queued.length === 0) return;
    resuming.current = true;
    Promise.allSettled(queued.map((entry) => retry(entry.id))).finally(() => {
      resuming.current = false;
    });
  }, [network.isOnline, retry, transfers]);

  const value = useMemo(
    () => ({ transfers, stageUpload, stageDownload, retry, cancel, remove }),
    [cancel, remove, retry, stageDownload, stageUpload, transfers],
  );
  return <TransferContext value={value}>{children}</TransferContext>;
}

export function useTransferManager(): TransferContextValue {
  const value = use(TransferContext);
  if (!value) throw new Error("useTransferManager must be used inside TransferProvider");
  return value;
}

async function hashFile(file: File, signal: AbortSignal): Promise<string> {
  const hash = sha256.create();
  const handle = file.open();
  try {
    while (handle.offset !== null && handle.size !== null && handle.offset < handle.size) {
      if (signal.aborted) throw abortError();
      hash.update(handle.readBytes(Math.min(HASH_CHUNK_SIZE, handle.size - handle.offset)));
      await Promise.resolve();
    }
  } finally {
    handle.close();
  }
  return bytesToHex(hash.digest());
}

async function updateHashFromFile(
  file: File,
  hash: ReturnType<typeof sha256.create>,
  signal: AbortSignal,
): Promise<void> {
  const handle = file.open();
  try {
    while (handle.offset !== null && handle.size !== null && handle.offset < handle.size) {
      if (signal.aborted) throw abortError();
      hash.update(handle.readBytes(Math.min(HASH_CHUNK_SIZE, handle.size - handle.offset)));
      await Promise.resolve();
    }
  } finally {
    handle.close();
  }
}

function abortError(): Error {
  const error = new Error("The transfer was paused.");
  error.name = "AbortError";
  return error;
}

function categoryForFile(name: string, mimeType: string): string {
  const lowerName = name.toLowerCase();
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType === "application/pdf" || lowerName.endsWith(".pdf")) return "pdf";
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType.startsWith("audio/")) return "audio";
  if (/\.(zip|rar|7z|tar|gz)$/.test(lowerName)) return "archive";
  if (/\.(js|jsx|ts|tsx|py|rs|go|java|kt|swift|c|cpp|h|css|html|json|yaml|yml)$/.test(lowerName)) {
    return "code";
  }
  if (mimeType.startsWith("text/")) return "text";
  if (/\.(doc|docx|odt)$/.test(lowerName)) return "document";
  if (/\.(xls|xlsx|csv)$/.test(lowerName)) return "spreadsheet";
  if (/\.(ppt|pptx)$/.test(lowerName)) return "presentation";
  return "binary";
}

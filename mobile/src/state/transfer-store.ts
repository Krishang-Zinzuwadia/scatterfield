import { useSyncExternalStore } from "react";

import { mobileStorage } from "@/state/storage";

export type TransferState =
  | "queued"
  | "hashing"
  | "running"
  | "paused"
  | "completed"
  | "cancelled"
  | "failed";

export type TransferEntry = {
  id: string;
  direction: "upload" | "download";
  state: TransferState;
  displayName: string;
  mimeType: string;
  workspaceId: string;
  totalBytes: number;
  bytesTransferred: number;
  localUri?: string;
  fileReferenceId?: string;
  versionId?: string;
  contentHash?: string;
  sessionId?: string;
  chunkSize?: number;
  error?: string;
  createdAt: number;
  updatedAt: number;
};

type Listener = () => void;
const listeners = new Set<Listener>();
let entries = mobileStorage.readTransfers<TransferEntry>().map((entry) =>
  entry.state === "running" || entry.state === "hashing"
    ? { ...entry, state: "queued" as const, error: undefined }
    : entry,
);
mobileStorage.writeTransfers(entries);

export const transferStore = {
  list(): TransferEntry[] {
    return entries;
  },

  get(id: string): TransferEntry | undefined {
    return entries.find((entry) => entry.id === id);
  },

  add(entry: TransferEntry): void {
    entries = [entry, ...entries.filter((item) => item.id !== entry.id)];
    commit();
  },

  update(id: string, patch: Partial<TransferEntry>): void {
    entries = entries.map((entry) =>
      entry.id === id ? { ...entry, ...patch, id, updatedAt: Date.now() } : entry,
    );
    commit();
  },

  remove(id: string): void {
    entries = entries.filter((entry) => entry.id !== id);
    commit();
  },

  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export function useTransfers(): TransferEntry[] {
  return useSyncExternalStore(transferStore.subscribe, transferStore.list, transferStore.list);
}

function commit(): void {
  entries = [...entries].sort((left, right) => right.updatedAt - left.updatedAt);
  mobileStorage.writeTransfers(entries);
  listeners.forEach((listener) => listener());
}


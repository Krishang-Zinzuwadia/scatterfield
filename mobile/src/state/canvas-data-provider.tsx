import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Crypto from "expo-crypto";
import { createContext, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { use } from "react";

import { ApiError, CanvasApi } from "@/api/client";
import type { AccountEnvelope } from "@/api/types";
import { useAuth } from "@/auth/auth-provider";
import { useNetworkStatus } from "@/hooks/use-network-status";
import { applyCaptures, type PendingCapture } from "@/state/canvas-mutations";
import { mobileStorage } from "@/state/storage";

type CanvasDataContextValue = {
  envelope: AccountEnvelope | null;
  isLoading: boolean;
  isRefreshing: boolean;
  isOnline: boolean;
  pendingCaptureCount: number;
  error: Error | null;
  syncError: string | null;
  enqueueCapture: (capture: PendingCapture) => Promise<void>;
  flushPending: () => Promise<void>;
  refresh: () => Promise<void>;
};

const CanvasDataContext = createContext<CanvasDataContextValue | null>(null);

export function CanvasDataProvider({ children }: { children: React.ReactNode }) {
  const { config } = useAuth();
  const network = useNetworkStatus();
  const queryClient = useQueryClient();
  const [pendingCount, setPendingCount] = useState(0);
  const [syncError, setSyncError] = useState<string | null>(null);
  const flushing = useRef(false);
  const api = useMemo(() => (config ? new CanvasApi(config) : null), [config]);
  const queryKey = useMemo(
    () => ["account-state", config?.baseUrl ?? "none", config?.user.id ?? "none"] as const,
    [config?.baseUrl, config?.user.id],
  );

  const query = useQuery({
    queryKey,
    enabled: Boolean(api && network.isOnline),
    queryFn: ({ signal }) => api!.getAccountState(signal),
  });

  useEffect(() => {
    if (!config) {
      setPendingCount(0);
      return;
    }
    const cached = mobileStorage.readEnvelope(config);
    if (cached && queryClient.getQueryData(queryKey) === undefined) {
      queryClient.setQueryData(queryKey, cached);
    }
    setPendingCount(mobileStorage.readCaptures(config).length);
  }, [config, queryClient, queryKey]);

  useEffect(() => {
    if (config && query.data) mobileStorage.writeEnvelope(config, query.data);
  }, [config, query.data]);

  const flushPending = useCallback(async () => {
    if (!config || !api || !network.isOnline || flushing.current) return;
    const queued = mobileStorage.readCaptures(config);
    if (queued.length === 0) {
      setPendingCount(0);
      return;
    }

    flushing.current = true;
    setSyncError(null);
    try {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const latest = await api.getAccountState();
        if (!latest) throw new ApiError("Create a workspace on web or desktop first.", 409, "NO_WORKSPACE");
        const snapshot = applyCaptures(latest.snapshot, queued);
        try {
          const saved = await api.putAccountState(
            { snapshot, version: latest.version },
            `mobile-capture-${Crypto.randomUUID()}`,
            config.deviceId,
          );
          const completedIds = new Set(queued.map((capture) => capture.id));
          const remaining = mobileStorage
            .readCaptures(config)
            .filter((capture) => !completedIds.has(capture.id));
          mobileStorage.writeCaptures(config, remaining);
          mobileStorage.writeEnvelope(config, saved);
          queryClient.setQueryData(queryKey, saved);
          setPendingCount(remaining.length);
          return;
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 409 || attempt === 2) throw error;
        }
      }
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : "Pending captures could not be synchronized.");
    } finally {
      flushing.current = false;
    }
  }, [api, config, network.isOnline, queryClient, queryKey]);

  useEffect(() => {
    if (network.isOnline) void flushPending();
  }, [network.isOnline, flushPending]);

  const enqueueCapture = useCallback(
    async (capture: PendingCapture) => {
      if (!config) throw new ApiError("Connect this device first.", 401, "AUTH_REQUIRED");
      const current =
        queryClient.getQueryData<AccountEnvelope | null>(queryKey) ??
        mobileStorage.readEnvelope(config);
      if (!current?.snapshot.workspaces[capture.workspaceId]) {
        throw new ApiError("That workspace is not available on this device.", 404, "WORKSPACE_NOT_FOUND");
      }
      const queued = mobileStorage.readCaptures(config);
      if (!queued.some((item) => item.id === capture.id)) queued.push(capture);
      mobileStorage.writeCaptures(config, queued);
      const optimistic: AccountEnvelope = {
        ...current,
        snapshot: applyCaptures(current.snapshot, [capture]),
        updatedAt: Date.now(),
      };
      mobileStorage.writeEnvelope(config, optimistic);
      queryClient.setQueryData(queryKey, optimistic);
      setPendingCount(queued.length);
      if (network.isOnline) await flushPending();
    },
    [config, flushPending, network.isOnline, queryClient, queryKey],
  );

  const refresh = useCallback(async () => {
    await query.refetch();
    await flushPending();
  }, [flushPending, query]);

  const value = useMemo<CanvasDataContextValue>(
    () => ({
      envelope: query.data ?? null,
      isLoading: query.isLoading && query.data === undefined,
      isRefreshing: query.isFetching,
      isOnline: network.isOnline,
      pendingCaptureCount: pendingCount,
      error: query.error instanceof Error ? query.error : null,
      syncError,
      enqueueCapture,
      flushPending,
      refresh,
    }),
    [
      enqueueCapture,
      flushPending,
      network.isOnline,
      pendingCount,
      query.data,
      query.error,
      query.isFetching,
      query.isLoading,
      refresh,
      syncError,
    ],
  );

  return <CanvasDataContext value={value}>{children}</CanvasDataContext>;
}

export function useCanvasData(): CanvasDataContextValue {
  const value = use(CanvasDataContext);
  if (!value) throw new Error("useCanvasData must be used inside CanvasDataProvider");
  return value;
}


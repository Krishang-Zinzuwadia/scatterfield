import * as Crypto from "expo-crypto";
import * as Device from "expo-device";
import { createContext, useCallback, useEffect, useMemo, useState } from "react";
import { use } from "react";

import { CanvasApi, normalizeBaseUrl } from "@/api/client";
import type { AuthConfig, DeviceRecord } from "@/api/types";
import { clearSecureConfig, readSecureConfig, writeSecureConfig } from "@/auth/secure-config";

type ConnectInput = {
  baseUrl: string;
  accessToken: string;
};

type AuthContextValue = {
  ready: boolean;
  config: AuthConfig | null;
  connect: (input: ConnectInput, signal?: AbortSignal) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [config, setConfig] = useState<AuthConfig | null>(null);

  useEffect(() => {
    let active = true;
    readSecureConfig()
      .then((stored) => {
        if (active) setConfig(stored);
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const connect = useCallback(async (input: ConnectInput, signal?: AbortSignal) => {
    const baseUrl = normalizeBaseUrl(input.baseUrl);
    const accessToken = input.accessToken.trim();
    const api = new CanvasApi({ baseUrl, accessToken });
    const user = await api.getSession(signal);
    const deviceId = config?.deviceId ?? `mobile-${Crypto.randomUUID()}`;
    const platform = process.env.EXPO_OS === "ios" ? "ios" : process.env.EXPO_OS === "android" ? "android" : "web";
    const deviceName = Device.deviceName || Device.modelName || "Mobile device";
    await api.registerDevice(
      {
        id: deviceId,
        name: deviceName.slice(0, 80),
        platform,
        status: "online",
      } satisfies Pick<DeviceRecord, "id" | "name" | "platform" | "status">,
      signal,
    );
    const next: AuthConfig = { baseUrl, accessToken, user, deviceId };
    await writeSecureConfig(next);
    setConfig(next);
  }, [config?.deviceId]);

  const signOut = useCallback(async () => {
    await clearSecureConfig();
    setConfig(null);
  }, []);

  const value = useMemo(() => ({ ready, config, connect, signOut }), [ready, config, connect, signOut]);
  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthContextValue {
  const value = use(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}


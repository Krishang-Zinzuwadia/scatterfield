import * as SecureStore from "expo-secure-store";

import type { AuthConfig } from "@/api/types";

const AUTH_KEY = "canvas.mobile.auth.v1";

export async function readSecureConfig(): Promise<AuthConfig | null> {
  const raw = await SecureStore.getItemAsync(AUTH_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthConfig;
  } catch {
    await SecureStore.deleteItemAsync(AUTH_KEY);
    return null;
  }
}

export async function writeSecureConfig(config: AuthConfig): Promise<void> {
  await SecureStore.setItemAsync(AUTH_KEY, JSON.stringify(config), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function clearSecureConfig(): Promise<void> {
  await SecureStore.deleteItemAsync(AUTH_KEY);
}


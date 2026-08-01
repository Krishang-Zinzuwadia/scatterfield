import type { AuthConfig } from "@/api/types";

const AUTH_KEY = "canvas.mobile.auth.v1";

export async function readSecureConfig(): Promise<AuthConfig | null> {
  const raw = globalThis.localStorage?.getItem(AUTH_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthConfig;
  } catch {
    globalThis.localStorage?.removeItem(AUTH_KEY);
    return null;
  }
}

export async function writeSecureConfig(config: AuthConfig): Promise<void> {
  globalThis.localStorage?.setItem(AUTH_KEY, JSON.stringify(config));
}

export async function clearSecureConfig(): Promise<void> {
  globalThis.localStorage?.removeItem(AUTH_KEY);
}


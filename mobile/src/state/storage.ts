import "expo-sqlite/localStorage/install";

import type { AccountEnvelope, AuthConfig } from "@/api/types";
import type { PendingCapture } from "@/state/canvas-mutations";

export type MobilePreferences = {
  wifiOnlyTransfers: boolean;
  backgroundSync: boolean;
  reducedMotion: boolean;
};

export const defaultPreferences: MobilePreferences = {
  wifiOnlyTransfers: false,
  backgroundSync: true,
  reducedMotion: false,
};

export function storageScope(config: AuthConfig): string {
  return `${encodeURIComponent(config.baseUrl)}:${encodeURIComponent(config.user.id)}`;
}

export const mobileStorage = {
  readEnvelope(config: AuthConfig): AccountEnvelope | null {
    return readJson<AccountEnvelope | null>(`canvas.envelope:${storageScope(config)}`, null);
  },

  writeEnvelope(config: AuthConfig, envelope: AccountEnvelope): void {
    writeJson(`canvas.envelope:${storageScope(config)}`, envelope);
  },

  readCaptures(config: AuthConfig): PendingCapture[] {
    const value = readJson<unknown>(`canvas.captures:${storageScope(config)}`, []);
    return Array.isArray(value) ? (value as PendingCapture[]) : [];
  },

  writeCaptures(config: AuthConfig, captures: PendingCapture[]): void {
    writeJson(`canvas.captures:${storageScope(config)}`, captures);
  },

  readPreferences(): MobilePreferences {
    return {
      ...defaultPreferences,
      ...readJson<Partial<MobilePreferences>>("canvas.preferences.v1", {}),
    };
  },

  writePreferences(preferences: MobilePreferences): void {
    writeJson("canvas.preferences.v1", preferences);
  },

  readTransfers<T>(): T[] {
    const value = readJson<unknown>("canvas.transfers.v1", []);
    return Array.isArray(value) ? (value as T[]) : [];
  },

  writeTransfers<T>(transfers: T[]): void {
    writeJson("canvas.transfers.v1", transfers);
  },
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = globalThis.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  // Expo Router statically renders web routes in a Node environment where the
  // native SQLite-backed localStorage shim is intentionally unavailable.
  globalThis.localStorage?.setItem(key, JSON.stringify(value));
}

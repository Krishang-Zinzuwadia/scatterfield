type CanvasDesktopEventMap = {
  "file-enter": { paths: string[]; position: { x: number; y: number } };
  "file-over": { paths: []; position: { x: number; y: number } };
  "file-drop": { paths: string[]; position: { x: number; y: number } };
  "file-leave": { paths: []; position: null };
  "deep-link": { url: string };
};

interface CanvasDesktopApi {
  readonly version: 1;
  readonly isDesktop: true;
  readonly events: {
    on<K extends keyof CanvasDesktopEventMap>(
      type: K,
      subscriber: (detail: CanvasDesktopEventMap[K]) => void,
    ): () => void;
  };
  pickFiles(options?: Record<string, unknown>): Promise<string[] | string | null>;
  pickDirectory(options?: Record<string, unknown>): Promise<string | null>;
  chooseSavePath(options?: Record<string, unknown>): Promise<string | null>;
  readFile(path: string): Promise<Uint8Array>;
  writeFile(path: string, contents: Uint8Array): Promise<void>;
  openExternal(url: string): Promise<void>;
  openPath(path: string): Promise<void>;
  revealPath(path: string): Promise<void>;
  notificationPermission(): Promise<boolean>;
  requestNotificationPermission(): Promise<"granted" | "denied" | "default">;
  notify(options: string | { title: string; body?: string }): void;
  checkForUpdates(): Promise<unknown>;
}

declare global {
  interface Window {
    readonly canvasDesktop?: CanvasDesktopApi;
  }
}

export {};


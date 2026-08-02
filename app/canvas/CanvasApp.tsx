"use client";

import {
  Archive,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Bell,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Cloud,
  CloudOff,
  Code2,
  Command,
  Copy,
  Download,
  DraftingCompass,
  ExternalLink,
  File,
  FileArchive,
  FileCode2,
  FileImage,
  FileText,
  Folder,
  Frame,
  Group,
  HardDrive,
  Home,
  Image as ImageIcon,
  Info,
  Laptop,
  Layers3,
  Link2,
  List,
  LoaderCircle,
  Lock,
  Maximize2,
  Menu,
  MessageSquareText,
  Minus,
  Monitor,
  Moon,
  MoreHorizontal,
  MousePointer2,
  Network,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  Search,
  SendToBack,
  Settings,
  Share2,
  Shapes,
  ShieldCheck,
  Smartphone,
  Star,
  StickyNote,
  Sun,
  Tablet,
  Tags,
  Trash2,
  Undo2,
  Ungroup,
  Unlink,
  UploadCloud,
  Waypoints,
  Wifi,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import {
  deviceAvailabilityKey,
  workspaceViewportKey,
  type ActualAvailability,
  type CanvasGroup,
  type CanvasObject,
  type Connection,
  type FileAsset,
  type FileCategory,
  type FileObject,
  type ImageObject,
  type NoteObject,
  type Point,
  type Rect,
  type Region,
  type Transfer,
  type Viewport,
  type Workspace,
} from "./model";
import {
  CloudFilesClient,
  type CloudFileVersion,
} from "./cloud-files";
import { createActionMeta } from "./reducer";
import { downloadVerifiedFile, uploadFile, type UploadProgress } from "./transfers";
import { useCanvasController } from "./use-canvas-controller";
import "./canvas.css";

type AppView =
  | "home"
  | "canvas"
  | "recent"
  | "starred"
  | "offline"
  | "transfers"
  | "devices"
  | "trash"
  | "settings";

type CanvasTool = "select" | "hand" | "note" | "file" | "link" | "region" | "connector";

type DragSession = {
  pointerId: number;
  startClient: Point;
  startPositions: Record<string, Point>;
  lastPositions: Record<string, Point>;
};

type ResizeSession = {
  pointerId: number;
  objectId: string;
  startClient: Point;
  startRect: Rect;
  lastRect: Rect;
};

type PanSession = {
  pointerId: number;
  startClient: Point;
  startCenter: Point;
};

const MIN_ZOOM = 0.24;
const MAX_ZOOM = 2.2;

export function CanvasApp() {
  const controller = useCanvasController();
  const cloudFiles = useMemo(() => new CloudFilesClient(), []);
  const { state, dispatch } = controller;
  const latestStateRef = useRef(state);
  latestStateRef.current = state;
  const [view, setView] = useState<AppView>("canvas");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [transientPositions, setTransientPositions] = useState<Record<string, Point>>({});
  const [transientRect, setTransientRect] = useState<Rect | null>(null);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [activeTool, setActiveTool] = useState<CanvasTool>("select");
  const [toast, setToast] = useState<string | null>(null);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [onboardingVisible, setOnboardingVisible] = useState(true);
  const [dropActive, setDropActive] = useState(false);
  const [localPreviewUrls, setLocalPreviewUrls] = useState<Record<string, string>>({});
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  const resizeRef = useRef<ResizeSession | null>(null);
  const panRef = useRef<PanSession | null>(null);
  const uploadingFileKeysRef = useRef(new Set<string>());
  const localPreviewUrlsRef = useRef<Record<string, string>>({});
  const logicalClockRef = useRef(Date.now());

  localPreviewUrlsRef.current = localPreviewUrls;

  const workspace = state.workspaces[state.activeWorkspaceId];
  const viewportKey = workspaceViewportKey(state.activeWorkspaceId, state.currentDeviceId);
  const storedViewport = state.viewports[viewportKey]?.viewport ?? {
    center: { x: 250, y: 0 },
    zoom: 0.82,
  };
  const [viewport, setViewport] = useState<Viewport>(storedViewport);

  useEffect(() => {
    setViewport(storedViewport);
  }, [state.activeWorkspaceId, state.currentDeviceId]);

  useEffect(() => {
    const value = window.localStorage.getItem("canvas-onboarding-complete");
    if (value === "true") setOnboardingVisible(false);
    const savedTheme = window.localStorage.getItem("canvas-theme");
    if (savedTheme === "dark") setTheme("dark");
  }, []);

  useEffect(() => {
    document.documentElement.dataset.canvasTheme = theme;
    window.localStorage.setItem("canvas-theme", theme);
  }, [theme]);

  useEffect(() => {
    return () => {
      for (const url of Object.values(localPreviewUrlsRef.current)) URL.revokeObjectURL(url);
    };
  }, []);

  const localPreviewKeySignature = Object.values(state.objects)
    .flatMap((object) =>
      (object.kind === "file" || object.kind === "image") &&
      !object.deletedAt &&
      object.content.file.localBlobKey
        ? [`${object.id}:${object.content.file.localBlobKey}`]
        : [],
    )
    .sort()
    .join("|");

  useEffect(() => {
    if (!controller.hydrated || !localPreviewKeySignature) return;
    let cancelled = false;
    void (async () => {
      const additions: Record<string, string> = {};
      for (const object of Object.values(latestStateRef.current.objects)) {
        if (
          (object.kind !== "file" && object.kind !== "image") ||
          object.deletedAt ||
          !object.content.file.localBlobKey ||
          localPreviewUrlsRef.current[object.id]
        ) {
          continue;
        }
        const staged = await controller.getStagedFile(object.content.file.localBlobKey);
        if (!staged || cancelled) continue;
        additions[object.id] = URL.createObjectURL(staged.blob);
      }
      if (!cancelled && Object.keys(additions).length) {
        setLocalPreviewUrls((current) => ({ ...current, ...additions }));
      } else if (cancelled) {
        for (const url of Object.values(additions)) URL.revokeObjectURL(url);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [controller.getStagedFile, controller.hydrated, localPreviewKeySignature]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const actionMeta = useCallback(() => {
    logicalClockRef.current = Math.max(logicalClockRef.current + 1, Date.now());
    return createActionMeta(state.currentDeviceId, logicalClockRef.current);
  }, [state.currentDeviceId]);

  const objects = useMemo(
    () =>
      Object.values(state.objects)
        .filter((object) => object.workspaceId === state.activeWorkspaceId && !object.deletedAt)
        .sort((left, right) => left.zIndex - right.zIndex),
    [state.activeWorkspaceId, state.objects],
  );
  const regions = useMemo(
    () =>
      Object.values(state.regions)
        .filter((region) => region.workspaceId === state.activeWorkspaceId && !region.deletedAt)
        .sort((left, right) => left.zIndex - right.zIndex),
    [state.activeWorkspaceId, state.regions],
  );
  const connections = useMemo(
    () =>
      Object.values(state.connections).filter(
        (connection) => connection.workspaceId === state.activeWorkspaceId && !connection.hidden,
      ),
    [state.activeWorkspaceId, state.connections],
  );
  const selectedObjects = state.selection.objectIds
    .map((id) => state.objects[id])
    .filter((object): object is CanvasObject => Boolean(object && !object.deletedAt));
  const primarySelection = selectedObjects[0] ?? null;

  useEffect(() => {
    setInspectorOpen(Boolean(primarySelection));
  }, [primarySelection?.id]);

  const updateViewport = useCallback(
    (next: Viewport, commit = false) => {
      const clamped = { ...next, zoom: clamp(next.zoom, MIN_ZOOM, MAX_ZOOM) };
      setViewport(clamped);
      if (commit) {
        dispatch({
          type: "viewport/set",
          workspaceId: state.activeWorkspaceId,
          deviceId: state.currentDeviceId,
          viewport: clamped,
          updatedAt: new Date().toISOString(),
        });
      }
    },
    [dispatch, state.activeWorkspaceId, state.currentDeviceId],
  );

  const worldPoint = useCallback(
    (clientX: number, clientY: number): Point => {
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect) return viewport.center;
      return {
        x: viewport.center.x + (clientX - rect.left - rect.width / 2) / viewport.zoom,
        y: viewport.center.y + (clientY - rect.top - rect.height / 2) / viewport.zoom,
      };
    },
    [viewport],
  );

  const centerOfStage = useCallback(() => viewport.center, [viewport.center]);

  const createNote = useCallback(
    (position = centerOfStage(), initialText = "Start writing…") => {
      const now = new Date().toISOString();
      const id = crypto.randomUUID();
      const note: NoteObject = {
        id,
        workspaceId: state.activeWorkspaceId,
        kind: "note",
        title: initialText === "Start writing…" ? "Untitled note" : initialText.split(/\r?\n/, 1)[0].slice(0, 64) || "Untitled note",
        position: { x: position.x - 120, y: position.y - 80 },
        size: { width: 250, height: 176 },
        rotation: 0,
        zIndex: nextZIndex(objects),
        tags: [],
        locked: false,
        content: { format: "markdown", text: initialText },
        createdAt: now,
        updatedAt: now,
      };
      dispatch({ type: "object/create", object: note, meta: actionMeta() });
      dispatch({
        type: "selection/set",
        selection: {
          workspaceId: state.activeWorkspaceId,
          objectIds: [id],
          regionIds: [],
          connectionIds: [],
        },
      });
      setEditingId(id);
      setAddOpen(false);
    },
    [actionMeta, centerOfStage, dispatch, objects, state.activeWorkspaceId],
  );

  const createRegion = useCallback(
    (position = centerOfStage()) => {
      const now = new Date().toISOString();
      const region: Region = {
        id: crypto.randomUUID(),
        workspaceId: state.activeWorkspaceId,
        name: "New region",
        rect: { x: position.x - 260, y: position.y - 170, width: 520, height: 340 },
        color: "#e5e9df",
        zIndex: Math.min(0, ...regions.map((item) => item.zIndex)) - 1,
        locked: false,
        collapsed: false,
        createdAt: now,
        updatedAt: now,
      };
      dispatch({ type: "region/create", region, meta: actionMeta() });
      dispatch({
        type: "selection/set",
        selection: {
          workspaceId: state.activeWorkspaceId,
          objectIds: [],
          regionIds: [region.id],
          connectionIds: [],
        },
      });
      setAddOpen(false);
    },
    [actionMeta, centerOfStage, dispatch, regions, state.activeWorkspaceId],
  );

  const createLink = useCallback(
    (rawUrl?: string, position = centerOfStage()) => {
      const value = rawUrl ?? window.prompt("Paste a link");
      if (!value) return;
      const url = normalizeUrl(value);
      if (!url) {
        setToast("That link is not a valid web address.");
        return;
      }
      const now = new Date().toISOString();
      const object: CanvasObject = {
        id: crypto.randomUUID(),
        workspaceId: state.activeWorkspaceId,
        kind: "link",
        title: friendlyHost(url),
        position: { x: position.x - 115, y: position.y - 64 },
        size: { width: 238, height: 132 },
        rotation: 0,
        zIndex: nextZIndex(objects),
        tags: [],
        locked: false,
        content: { url, description: "Web reference" },
        createdAt: now,
        updatedAt: now,
      };
      dispatch({ type: "object/create", object, meta: actionMeta() });
      setAddOpen(false);
    },
    [actionMeta, centerOfStage, dispatch, objects, state.activeWorkspaceId],
  );

  const createDeviceInbox = useCallback(
    (position = centerOfStage()) => {
      const device = Object.values(state.devices).find((item) => !item.current) ??
        Object.values(state.devices)[0];
      if (!device) return;
      const now = new Date().toISOString();
      const object: CanvasObject = {
        id: crypto.randomUUID(),
        workspaceId: state.activeWorkspaceId,
        kind: "device-inbox",
        title: device.name,
        position: { x: position.x - 115, y: position.y - 70 },
        size: { width: 230, height: 144 },
        rotation: 0,
        zIndex: nextZIndex(objects),
        tags: ["device"],
        locked: false,
        content: { deviceId: device.id },
        createdAt: now,
        updatedAt: now,
      };
      dispatch({ type: "object/create", object, meta: actionMeta() });
      setAddOpen(false);
    },
    [actionMeta, centerOfStage, dispatch, objects, state.activeWorkspaceId, state.devices],
  );

  const startStagedUpload = useCallback(
    async (
      initialObject: FileObject | ImageObject,
      blob: Blob,
      initialAsset: FileAsset,
      requestedTransferId?: string,
      replaceFileReferenceId?: string,
    ) => {
      const localKey = initialAsset.localBlobKey ?? `volatile-${initialObject.id}`;
      if (uploadingFileKeysRef.current.has(localKey)) return;
      uploadingFileKeysRef.current.add(localKey);

      const currentState = latestStateRef.current;
      const existingTransfer = Object.values(currentState.transfers).find(
        (transfer) =>
          transfer.objectId === initialObject.id &&
          transfer.direction === "upload" &&
          transfer.state !== "completed" &&
          transfer.state !== "cancelled",
      );
      const transferId = requestedTransferId ?? existingTransfer?.id ?? crypto.randomUUID();
      let activeSessionId = initialAsset.uploadSessionId;
      const startedAt = new Date().toISOString();
      dispatch({
        type: "transfer/upsert",
        transfer: {
          id: transferId,
          workspaceId: initialObject.workspaceId,
          objectId: initialObject.id,
          deviceId: currentState.currentDeviceId,
          direction: "upload",
          state: "running",
          bytesTransferred: existingTransfer?.bytesTransferred ?? 0,
          totalBytes: blob.size,
          createdAt: existingTransfer?.createdAt ?? startedAt,
          updatedAt: startedAt,
        },
      });

      try {
        const result = await uploadFile({
          workspaceId: initialObject.workspaceId,
          file: blob,
          displayName: initialAsset.name,
          mimeType: initialAsset.mimeType,
          deviceId: currentState.currentDeviceId,
          replaceFileReferenceId:
            replaceFileReferenceId ??
            (!initialAsset.referenceId.startsWith("local-")
              ? initialAsset.referenceId
              : undefined),
          resumeSessionId: initialAsset.uploadSessionId,
          onSession: (sessionId) => {
            activeSessionId = sessionId;
            const currentObject = latestStateRef.current.objects[initialObject.id];
            if (
              !currentObject ||
              (currentObject.kind !== "file" && currentObject.kind !== "image") ||
              currentObject.content.file.uploadSessionId === sessionId
            ) {
              return;
            }
            const file = { ...currentObject.content.file, uploadSessionId: sessionId };
            const updated: CanvasObject = currentObject.kind === "image"
              ? { ...currentObject, content: { ...currentObject.content, file } }
              : { ...currentObject, content: { file } };
            dispatch({ type: "object/update", object: updated, meta: actionMeta() });
          },
          onProgress: (progress: UploadProgress) => {
            dispatch({
              type: "transfer/update",
              transferId,
              changes: {
                state:
                  progress.phase === "completed" || progress.phase === "deduplicated"
                    ? "completed"
                    : "running",
                bytesTransferred:
                  progress.phase === "deduplicated" ? blob.size : progress.bytesUploaded,
                totalBytes: blob.size,
                updatedAt: new Date().toISOString(),
              },
            });
          },
        });

        const uploaded = result.file;
        const updatedAt = new Date().toISOString();
        if (initialAsset.localBlobKey) {
          await controller.updateStagedFileRetention(initialAsset.localBlobKey, {
            cloudSafe: true,
            pinned: true,
          });
        }
        const currentObject = latestStateRef.current.objects[initialObject.id];
        if (currentObject && (currentObject.kind === "file" || currentObject.kind === "image")) {
          const currentAsset = currentObject.content.file;
          const nextAsset: FileAsset = {
            ...currentAsset,
            referenceId: uploaded.id,
            versionId: uploaded.versionId,
            contentHash: uploaded.contentHash,
            localBlobKey: initialAsset.localBlobKey,
            uploadSessionId: undefined,
            sync: {
              local: {
                state: controller.localStoreKind === "indexeddb" ? "saved" : "failed",
                updatedAt,
                error:
                  controller.localStoreKind === "indexeddb"
                    ? undefined
                    : "Persistent browser storage is unavailable.",
              },
              metadata: { state: "pending", updatedAt },
              cloud: { state: "available", updatedAt },
            },
          };
          const updated: CanvasObject = currentObject.kind === "image"
            ? { ...currentObject, content: { ...currentObject.content, file: nextAsset } }
            : { ...currentObject, content: { file: nextAsset } };
          dispatch({ type: "object/update", object: updated, meta: actionMeta() });
          if (controller.localStoreKind === "indexeddb") {
            dispatch({
              type: "device-availability/request",
              objectId: updated.id,
              deviceId: latestStateRef.current.currentDeviceId,
              desired: "keep-local",
              totalBytes: blob.size,
              meta: actionMeta(),
            });
            dispatch({
              type: "device-availability/update-actual",
              objectId: updated.id,
              deviceId: latestStateRef.current.currentDeviceId,
              actual: "available",
              bytesDownloaded: blob.size,
              updatedAt,
            });
          }
        }
        dispatch({
          type: "transfer/update",
          transferId,
          changes: {
            state: "completed",
            bytesTransferred: blob.size,
            totalBytes: blob.size,
            updatedAt,
          },
        });
        setToast(`${initialAsset.name} is uploaded and ready on your other devices.`);
      } catch (error: unknown) {
        const updatedAt = new Date().toISOString();
        const currentObject = latestStateRef.current.objects[initialObject.id];
        if (currentObject && (currentObject.kind === "file" || currentObject.kind === "image")) {
          const currentAsset = currentObject.content.file;
          const failedAsset: FileAsset = {
            ...currentAsset,
            localBlobKey: initialAsset.localBlobKey,
            uploadSessionId: activeSessionId,
            sync: {
              ...currentAsset.sync,
              local: {
                state: controller.localStoreKind === "indexeddb" ? "saved" : "failed",
                updatedAt,
                error:
                  controller.localStoreKind === "indexeddb"
                    ? undefined
                    : "Persistent browser storage is unavailable.",
              },
              cloud: {
                state: navigator.onLine ? "failed" : "waiting-for-internet",
                updatedAt,
                error: error instanceof Error ? error.message : "Upload failed",
              },
            },
          };
          const failed: CanvasObject = currentObject.kind === "image"
            ? { ...currentObject, content: { ...currentObject.content, file: failedAsset } }
            : { ...currentObject, content: { file: failedAsset } };
          dispatch({ type: "object/update", object: failed, meta: actionMeta() });
        }
        dispatch({
          type: "transfer/update",
          transferId,
          changes: {
            state: "failed",
            updatedAt,
            error:
              controller.localStoreKind === "indexeddb"
                ? "The file is safe on this device. Scatterfield will retry automatically."
                : "Keep this tab open or choose the file again after reconnecting.",
          },
        });
        setToast(
          controller.localStoreKind === "indexeddb"
            ? `${initialAsset.name} is safe locally. Cloud upload will retry.`
            : `${initialAsset.name} is only kept for this tab. Reconnect or choose it again.`,
        );
      } finally {
        uploadingFileKeysRef.current.delete(localKey);
      }
    },
    [
      actionMeta,
      controller.localStoreKind,
      controller.updateStagedFileRetention,
      dispatch,
    ],
  );

  const importFiles = useCallback(
    async (files: File[], position = centerOfStage()) => {
      if (!files.length) return;
      setAddOpen(false);
      for (const [index, file] of files.entries()) {
        const now = new Date().toISOString();
        const objectId = crypto.randomUUID();
        const transferId = crypto.randomUUID();
        const category = categoryForFile(file);
        const durableLocal = controller.localStoreKind === "indexeddb";
        let staged;
        try {
          staged = await controller.stageFile({
            workspaceId: state.activeWorkspaceId,
            objectId,
            blob: file,
            name: file.name,
            mimeType: file.type || "application/octet-stream",
            lastModified: file.lastModified,
            stagedAt: now,
          });
        } catch {
          setToast(`${file.name} could not be saved locally. Choose it again to retry.`);
          continue;
        }
        const fileAsset: FileAsset = {
          referenceId: `local-${crypto.randomUUID()}`,
          versionId: `local-${crypto.randomUUID()}`,
          name: file.name,
          mimeType: file.type || "application/octet-stream",
          category,
          size: file.size,
          localBlobKey: staged.key,
          sync: {
            local: {
              state: durableLocal ? "saved" : "failed",
              updatedAt: now,
              error: durableLocal ? undefined : "Persistent browser storage is unavailable.",
            },
            metadata: { state: "pending", updatedAt: now },
            cloud: {
              state: navigator.onLine ? "uploading" : "waiting-for-internet",
              updatedAt: now,
            },
          },
        };
        const base = {
          id: objectId,
          workspaceId: state.activeWorkspaceId,
          title: file.name,
          position: { x: position.x - 125 + index * 28, y: position.y - 82 + index * 28 },
          size: { width: category === "image" ? 280 : 264, height: category === "image" ? 210 : 168 },
          rotation: 0,
          zIndex: nextZIndex(objects) + index,
          tags: [],
          locked: false,
          createdAt: now,
          updatedAt: now,
        };
        const object: FileObject | ImageObject = category === "image"
          ? { ...base, kind: "image", content: { file: fileAsset, alt: file.name } }
          : { ...base, kind: "file", content: { file: fileAsset } };
        if (supportsInlinePreview(category)) {
          const previewUrl = URL.createObjectURL(file);
          setLocalPreviewUrls((current) => {
            const previous = current[objectId];
            if (previous) URL.revokeObjectURL(previous);
            return { ...current, [objectId]: previewUrl };
          });
        }
        dispatch({ type: "object/create", object, meta: actionMeta() });
        const transfer: Transfer = {
          id: transferId,
          workspaceId: state.activeWorkspaceId,
          objectId,
          deviceId: state.currentDeviceId,
          direction: "upload",
          state: navigator.onLine ? "running" : "queued",
          bytesTransferred: 0,
          totalBytes: file.size,
          createdAt: now,
          updatedAt: now,
        };
        dispatch({ type: "transfer/upsert", transfer });

        if (!navigator.onLine) {
          setToast(
            durableLocal
              ? `${file.name} is safe locally and will upload when you reconnect.`
              : `${file.name} is only kept while this tab stays open. Reconnect to upload it.`,
          );
          continue;
        }
        void startStagedUpload(object, file, fileAsset, transferId);
      }
    },
    [
      actionMeta,
      centerOfStage,
      controller.stageFile,
      dispatch,
      objects,
      startStagedUpload,
      state.activeWorkspaceId,
      state.currentDeviceId,
    ],
  );

  const replaceFile = useCallback(async (targetId: string, file: File) => {
    const target = latestStateRef.current.objects[targetId];
    if (!target || (target.kind !== "file" && target.kind !== "image")) return;
    const previousAsset = target.content.file;
    if (previousAsset.referenceId.startsWith("local-")) {
      setToast("Let the first upload finish before creating a new version.");
      return;
    }

    const now = new Date().toISOString();
    const category = categoryForFile(file);
    let staged;
    try {
      staged = await controller.stageFile({
        key: previousAsset.localBlobKey,
        workspaceId: target.workspaceId,
        objectId: target.id,
        blob: file,
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        lastModified: file.lastModified,
        stagedAt: now,
        pinned: true,
        cloudSafe: false,
      });
    } catch (error) {
      setToast(error instanceof Error ? error.message : `${file.name} could not be saved locally.`);
      return;
    }

    const nextAsset: FileAsset = {
      ...previousAsset,
      name: file.name,
      mimeType: file.type || "application/octet-stream",
      category,
      size: file.size,
      contentHash: undefined,
      localBlobKey: staged.key,
      uploadSessionId: undefined,
      previewUrl: undefined,
      sync: {
        local: { state: "saved", updatedAt: now },
        metadata: { state: "pending", updatedAt: now },
        cloud: {
          state: navigator.onLine ? "uploading" : "waiting-for-internet",
          updatedAt: now,
        },
      },
    };
    const shared = {
      ...target,
      title: file.name,
      updatedAt: now,
    };
    const updated: FileObject | ImageObject = category === "image"
      ? {
          ...shared,
          kind: "image",
          content: { file: nextAsset, alt: file.name },
        }
      : {
          ...shared,
          kind: "file",
          content: { file: nextAsset },
        };
    dispatch({ type: "object/update", object: updated, meta: actionMeta() });

    const previousPreview = localPreviewUrlsRef.current[target.id];
    if (previousPreview) URL.revokeObjectURL(previousPreview);
    setLocalPreviewUrls((current) => {
      const next = { ...current };
      if (supportsInlinePreview(category)) next[target.id] = URL.createObjectURL(file);
      else delete next[target.id];
      return next;
    });

    const transferId = crypto.randomUUID();
    dispatch({
      type: "transfer/upsert",
      transfer: {
        id: transferId,
        workspaceId: target.workspaceId,
        objectId: target.id,
        deviceId: latestStateRef.current.currentDeviceId,
        direction: "upload",
        state: navigator.onLine ? "running" : "queued",
        bytesTransferred: 0,
        totalBytes: file.size,
        createdAt: now,
        updatedAt: now,
      },
    });
    setToast(
      navigator.onLine
        ? `Creating a new version of ${file.name}…`
        : `${file.name} is safe locally and will become the new version when you reconnect.`,
    );
    if (navigator.onLine) {
      void startStagedUpload(
        updated,
        file,
        nextAsset,
        transferId,
        previousAsset.referenceId,
      );
    }
  }, [actionMeta, controller.stageFile, dispatch, startStagedUpload]);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (view !== "canvas") return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.matches("input, textarea, [contenteditable='true']")) return;
      const files = Array.from(event.clipboardData?.files ?? []);
      if (files.length) {
        event.preventDefault();
        void importFiles(files);
        return;
      }
      const text = event.clipboardData?.getData("text/plain").trim();
      if (!text) return;
      event.preventDefault();
      if (looksLikeUrl(text)) createLink(text);
      else createNote(centerOfStage(), text);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [centerOfStage, createLink, createNote, importFiles, view]);

  const resumeStagedUploads = useCallback(async () => {
    if (!controller.hydrated || !navigator.onLine || document.visibilityState === "hidden") return;
    const current = latestStateRef.current;
    for (const object of Object.values(current.objects)) {
      if (
        object.deletedAt ||
        (object.kind !== "file" && object.kind !== "image") ||
        object.content.file.sync.cloud.state === "available" ||
        !object.content.file.localBlobKey
      ) {
        continue;
      }
      const staged = await controller.getStagedFile(object.content.file.localBlobKey);
      if (!staged) continue;
      void startStagedUpload(object, staged.blob, object.content.file);
    }
  }, [controller.getStagedFile, controller.hydrated, startStagedUpload]);

  useEffect(() => {
    if (!controller.hydrated) return;
    const resume = () => void resumeStagedUploads();
    resume();
    window.addEventListener("online", resume);
    const interval = window.setInterval(resume, 30_000);
    return () => {
      window.removeEventListener("online", resume);
      window.clearInterval(interval);
    };
  }, [controller.hydrated, resumeStagedUploads]);

  const createConnection = useCallback(
    (sourceId: string, targetId: string) => {
      if (sourceId === targetId) return;
      const exists = connections.some(
        (item) => item.sourceObjectId === sourceId && item.targetObjectId === targetId,
      );
      if (exists) {
        setToast("Those objects are already connected.");
        return;
      }
      const now = new Date().toISOString();
      const connection: Connection = {
        id: crypto.randomUUID(),
        workspaceId: state.activeWorkspaceId,
        sourceObjectId: sourceId,
        targetObjectId: targetId,
        direction: "forward",
        label: "related to",
        hidden: false,
        createdAt: now,
        updatedAt: now,
      };
      dispatch({ type: "connection/create", connection, meta: actionMeta() });
      setConnectFrom(null);
      setToast("Connection created.");
    },
    [actionMeta, connections, dispatch, state.activeWorkspaceId],
  );

  const beginObjectDrag = useCallback(
    (event: ReactPointerEvent<HTMLElement>, object: CanvasObject) => {
      if (object.locked || event.button !== 0) return;
      event.stopPropagation();
      if (activeTool === "connector") {
        if (connectFrom) {
          createConnection(connectFrom, object.id);
          setActiveTool("select");
        } else {
          setConnectFrom(object.id);
          dispatch({
            type: "selection/set",
            selection: {
              workspaceId: object.workspaceId,
              objectIds: [object.id],
              regionIds: [],
              connectionIds: [],
            },
          });
          setToast("Choose another object to finish the connection.");
        }
        return;
      }
      if (connectFrom) {
        createConnection(connectFrom, object.id);
        return;
      }
      const alreadySelected = state.selection.objectIds.includes(object.id);
      if (!alreadySelected || event.shiftKey) {
        dispatch({
          type: "selection/toggle-object",
          objectId: object.id,
          additive: event.shiftKey,
        });
      }
      const ids = alreadySelected && !event.shiftKey ? state.selection.objectIds : [object.id];
      const startPositions: Record<string, Point> = {};
      for (const id of ids) {
        const target = state.objects[id];
        if (target && !target.deletedAt) startPositions[id] = target.position;
      }
      dragRef.current = {
        pointerId: event.pointerId,
        startClient: { x: event.clientX, y: event.clientY },
        startPositions,
        lastPositions: startPositions,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [activeTool, connectFrom, createConnection, dispatch, state.objects, state.selection.objectIds],
  );

  const moveObjectDrag = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const session = dragRef.current;
      if (!session || session.pointerId !== event.pointerId) return;
      const dx = (event.clientX - session.startClient.x) / viewport.zoom;
      const dy = (event.clientY - session.startClient.y) / viewport.zoom;
      const positions = Object.fromEntries(
        Object.entries(session.startPositions).map(([id, point]) => [
          id,
          { x: snap(point.x + dx), y: snap(point.y + dy) },
        ]),
      );
      session.lastPositions = positions;
      setTransientPositions(positions);
    },
    [viewport.zoom],
  );

  const endObjectDrag = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const session = dragRef.current;
      if (!session || session.pointerId !== event.pointerId) return;
      dragRef.current = null;
      setTransientPositions({});
      if (distance(session.startClient, { x: event.clientX, y: event.clientY }) > 3) {
        dispatch({ type: "object/move", positions: session.lastPositions, meta: actionMeta() });
        const inboxElement = [...document.querySelectorAll<HTMLElement>("[data-device-inbox-id]")].find(
          (element) => {
            const bounds = element.getBoundingClientRect();
            return (
              event.clientX >= bounds.left &&
              event.clientX <= bounds.right &&
              event.clientY >= bounds.top &&
              event.clientY <= bounds.bottom
            );
          },
        );
        const draggedFile = Object.keys(session.lastPositions)
          .map((id) => state.objects[id])
          .find((item) => item?.kind === "file" || item?.kind === "image");
        if (inboxElement && draggedFile) {
          const deviceId = inboxElement.dataset.deviceInboxId;
          const asset = fileAssetFor(draggedFile);
          if (deviceId && asset) {
            dispatch({
              type: "device-availability/request",
              objectId: draggedFile.id,
              deviceId,
              desired: "keep-local",
              totalBytes: asset.size,
              meta: actionMeta(),
            });
            setToast(`Requested download to ${state.devices[deviceId]?.name ?? "device"}.`);
          }
        }
      }
    },
    [actionMeta, dispatch, state.devices, state.objects],
  );

  const beginResize = useCallback((event: ReactPointerEvent<HTMLButtonElement>, object: CanvasObject) => {
    event.preventDefault();
    event.stopPropagation();
    const position = transientPositions[object.id] ?? object.position;
    const rect = { ...position, ...object.size };
    resizeRef.current = {
      pointerId: event.pointerId,
      objectId: object.id,
      startClient: { x: event.clientX, y: event.clientY },
      startRect: rect,
      lastRect: rect,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }, [transientPositions]);

  const moveResize = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    const session = resizeRef.current;
    if (!session || session.pointerId !== event.pointerId) return;
    const width = Math.max(180, session.startRect.width + (event.clientX - session.startClient.x) / viewport.zoom);
    const height = Math.max(112, session.startRect.height + (event.clientY - session.startClient.y) / viewport.zoom);
    const rect = { ...session.startRect, width: snap(width), height: snap(height) };
    session.lastRect = rect;
    setTransientRect(rect);
  }, [viewport.zoom]);

  const endResize = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    const session = resizeRef.current;
    if (!session || session.pointerId !== event.pointerId) return;
    resizeRef.current = null;
    setTransientRect(null);
    dispatch({
      type: "object/resize",
      objectId: session.objectId,
      rect: session.lastRect,
      meta: actionMeta(),
    });
  }, [actionMeta, dispatch]);

  const beginPan = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const blankCanvas = event.target === event.currentTarget;
    if (event.button === 0 && blankCanvas && !spaceHeld) {
      const position = worldPoint(event.clientX, event.clientY);
      if (activeTool === "note") {
        createNote(position);
        setActiveTool("select");
        return;
      }
      if (activeTool === "link") {
        createLink(undefined, position);
        setActiveTool("select");
        return;
      }
      if (activeTool === "region") {
        createRegion(position);
        setActiveTool("select");
        return;
      }
      if (activeTool === "select" || activeTool === "connector") {
        dispatch({ type: "selection/clear" });
        if (activeTool === "connector") setConnectFrom(null);
        return;
      }
    }
    if (event.button !== 1 && !(event.button === 0 && (spaceHeld || activeTool === "hand") && blankCanvas)) return;
    panRef.current = {
      pointerId: event.pointerId,
      startClient: { x: event.clientX, y: event.clientY },
      startCenter: viewport.center,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }, [activeTool, createLink, createNote, createRegion, dispatch, spaceHeld, viewport.center, worldPoint]);

  const movePan = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const session = panRef.current;
    if (!session || session.pointerId !== event.pointerId) return;
    updateViewport({
      center: {
        x: session.startCenter.x - (event.clientX - session.startClient.x) / viewport.zoom,
        y: session.startCenter.y - (event.clientY - session.startClient.y) / viewport.zoom,
      },
      zoom: viewport.zoom,
    });
  }, [updateViewport, viewport.zoom]);

  const endPan = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const session = panRef.current;
    if (!session || session.pointerId !== event.pointerId) return;
    panRef.current = null;
    updateViewport(viewport, true);
  }, [updateViewport, viewport]);

  const handleWheel = useCallback((event: ReactWheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (Math.abs(event.deltaY) < Math.abs(event.deltaX) && !event.ctrlKey) {
      updateViewport({
        center: {
          x: viewport.center.x + event.deltaX / viewport.zoom,
          y: viewport.center.y + event.deltaY / viewport.zoom,
        },
        zoom: viewport.zoom,
      });
      return;
    }
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cursor = worldPoint(event.clientX, event.clientY);
    const nextZoom = clamp(viewport.zoom * Math.exp(-event.deltaY * 0.0015), MIN_ZOOM, MAX_ZOOM);
    const screenX = event.clientX - rect.left - rect.width / 2;
    const screenY = event.clientY - rect.top - rect.height / 2;
    updateViewport({
      center: {
        x: cursor.x - screenX / nextZoom,
        y: cursor.y - screenY / nextZoom,
      },
      zoom: nextZoom,
    });
  }, [updateViewport, viewport, worldPoint]);

  const zoomBy = useCallback((factor: number) => {
    updateViewport({ ...viewport, zoom: viewport.zoom * factor }, true);
  }, [updateViewport, viewport]);

  const fitContent = useCallback(() => {
    const bounds = contentBounds(objects, regions);
    const rect = stageRef.current?.getBoundingClientRect();
    if (!bounds || !rect) return;
    const zoom = clamp(
      Math.min((rect.width - 180) / bounds.width, (rect.height - 160) / bounds.height),
      MIN_ZOOM,
      1.15,
    );
    updateViewport({
      center: { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
      zoom,
    }, true);
  }, [objects, regions, updateViewport]);

  const deleteSelection = useCallback(() => {
    if (!state.selection.objectIds.length) return;
    const cloudReferences = state.selection.objectIds
      .map((objectId) => state.objects[objectId])
      .map(fileAssetFor)
      .filter(
        (asset): asset is FileAsset =>
          asset !== null && !asset.referenceId.startsWith("local-"),
      );
    dispatch({ type: "object/delete", objectIds: state.selection.objectIds, meta: actionMeta() });
    dispatch({ type: "selection/clear" });
    setToast("Moved to trash. You can restore it anytime.");
    if (cloudReferences.length) {
      void Promise.allSettled(
        cloudReferences.map((asset) => cloudFiles.softDeleteFile(asset.referenceId)),
      ).then((results) => {
        if (results.some((result) => result.status === "rejected")) {
          setToast(
            "Moved to local trash. The cloud copy is still safe and will need another sync attempt.",
          );
        }
      });
    }
  }, [actionMeta, cloudFiles, dispatch, state.objects, state.selection.objectIds]);

  const restoreTrashEntry = useCallback((entryId: string) => {
    const entry = state.trash[entryId];
    if (!entry) return;
    if (entry.entityKind === "object") {
      const object = state.objects[entry.entityId];
      const asset = object ? fileAssetFor(object) : null;
      dispatch({ type: "object/restore", objectIds: [entry.entityId], meta: actionMeta() });
      if (asset && !asset.referenceId.startsWith("local-")) {
        void cloudFiles.restoreFile(asset.referenceId).catch((error: unknown) => {
          setToast(
            error instanceof Error
              ? `Restored locally. ${error.message}`
              : "Restored locally. Cloud recovery will need another sync attempt.",
          );
        });
      }
    } else if (entry.entityKind === "region") {
      dispatch({ type: "region/restore", regionId: entry.entityId, meta: actionMeta() });
    } else {
      dispatch({ type: "workspace/restore", workspaceId: entry.entityId, meta: actionMeta() });
    }
  }, [actionMeta, cloudFiles, dispatch, state.objects, state.trash]);

  const changeFileAvailability = useCallback(async (
    object: FileObject | ImageObject,
    deviceId: string,
    desired: "cloud-only" | "keep-local",
  ) => {
    const asset = object.content.file;
    const device = latestStateRef.current.devices[deviceId];
    if (!device) return;
    if (desired === "cloud-only" && asset.sync.cloud.state !== "available") {
      setToast("This is the only safe copy right now. Let the upload finish before removing it.");
      return;
    }

    dispatch({
      type: "device-availability/request",
      objectId: object.id,
      deviceId,
      desired,
      totalBytes: asset.size,
      meta: actionMeta(),
    });

    try {
      if (device.current && desired === "keep-local" && !asset.localBlobKey) {
        if (asset.referenceId.startsWith("local-")) {
          throw new Error("The file is still waiting to upload, so it cannot be downloaded yet.");
        }
        const blob = await downloadVerifiedFile(asset.referenceId, {
          expectedContentHash: asset.contentHash,
        });
        const staged = await controller.stageFile({
          workspaceId: object.workspaceId,
          objectId: object.id,
          blob,
          name: asset.name,
          mimeType: asset.mimeType,
          contentHash: asset.contentHash,
          pinned: true,
          cloudSafe: true,
        });
        const current = latestStateRef.current.objects[object.id];
        if (current && (current.kind === "file" || current.kind === "image")) {
          const updatedAt = new Date().toISOString();
          const file = {
            ...current.content.file,
            localBlobKey: staged.key,
            sync: {
              ...current.content.file.sync,
              local: { state: "saved" as const, updatedAt },
            },
          };
          const updated: CanvasObject = current.kind === "image"
            ? { ...current, content: { ...current.content, file } }
            : { ...current, content: { file } };
          dispatch({ type: "object/update", object: updated, meta: actionMeta() });
        }
      } else if (device.current && asset.localBlobKey) {
        if (desired === "keep-local") {
          await controller.updateStagedFileRetention(asset.localBlobKey, {
            pinned: true,
            cloudSafe: asset.sync.cloud.state === "available",
          });
        } else {
          await controller.deleteStagedFile(asset.localBlobKey);
          const current = latestStateRef.current.objects[object.id];
          if (current && (current.kind === "file" || current.kind === "image")) {
            const file = { ...current.content.file, localBlobKey: undefined };
            const updated: CanvasObject = current.kind === "image"
              ? { ...current, content: { ...current.content, file } }
              : { ...current, content: { file } };
            dispatch({ type: "object/update", object: updated, meta: actionMeta() });
          }
          const previewUrl = localPreviewUrlsRef.current[object.id];
          if (previewUrl) {
            URL.revokeObjectURL(previewUrl);
            setLocalPreviewUrls((current) => {
              const next = { ...current };
              delete next[object.id];
              return next;
            });
          }
        }
      }

      let actual: ActualAvailability =
        desired === "cloud-only" ? "removed" : device.current ? "available" : "waiting";
      let bytesDownloaded = actual === "available" ? asset.size : 0;

      if (!asset.referenceId.startsWith("local-")) {
        const policy = await cloudFiles.updateDeviceFilePolicy(
          deviceId,
          asset.referenceId,
          {
            desiredState: desired,
            ...(device.current
              ? {
                  actualState: actual,
                  actualVersionId: actual === "available" ? asset.versionId : null,
                  bytesDownloaded,
                }
              : {}),
          },
        );
        actual = policy.actualState;
        bytesDownloaded = policy.bytesDownloaded;
      }

      dispatch({
        type: "device-availability/update-actual",
        objectId: object.id,
        deviceId,
        actual,
        bytesDownloaded,
        updatedAt: new Date().toISOString(),
      });
      setToast(
        desired === "keep-local"
          ? device.current
            ? `${asset.name} is available offline on this device.`
            : `${asset.name} is queued for ${device.name}.`
          : `${asset.name} is now cloud only on ${device.name}.`,
      );
    } catch (error) {
      dispatch({
        type: "device-availability/update-actual",
        objectId: object.id,
        deviceId,
        actual: "failed",
        bytesDownloaded: 0,
        updatedAt: new Date().toISOString(),
        error: error instanceof Error ? error.message : "Availability update failed",
      });
      setToast(error instanceof Error ? error.message : "The availability change could not be completed.");
    }
  }, [actionMeta, cloudFiles, controller, dispatch]);

  const loadFileVersions = useCallback(
    (fileId: string, signal?: AbortSignal) => cloudFiles.listFileVersions(fileId, signal),
    [cloudFiles],
  );

  const restoreFileVersion = useCallback(async (
    object: FileObject | ImageObject,
    version: CloudFileVersion,
  ) => {
    const asset = object.content.file;
    if (asset.referenceId.startsWith("local-") || version.current) return;
    try {
      await cloudFiles.restoreFileVersion(asset.referenceId, version.id);
      if (asset.localBlobKey) await controller.deleteStagedFile(asset.localBlobKey);
      const updatedAt = new Date().toISOString();
      const file: FileAsset = {
        ...asset,
        versionId: version.id,
        contentHash: version.contentHash,
        size: version.size,
        mimeType: version.mimeType,
        localBlobKey: undefined,
        previewUrl: undefined,
        sync: {
          ...asset.sync,
          local: { state: "saved", updatedAt },
          metadata: { state: "pending", updatedAt },
          cloud: { state: "available", updatedAt },
        },
      };
      const updated: CanvasObject = object.kind === "image"
        ? { ...object, content: { ...object.content, file }, updatedAt }
        : { ...object, content: { file }, updatedAt };
      dispatch({ type: "object/update", object: updated, meta: actionMeta() });

      for (const availability of Object.values(latestStateRef.current.deviceAvailability)) {
        if (availability.objectId !== object.id) continue;
        dispatch({
          type: "device-availability/update-actual",
          objectId: object.id,
          deviceId: availability.deviceId,
          actual: availability.desired === "keep-local" ? "waiting" : "removed",
          bytesDownloaded: 0,
          updatedAt,
        });
      }

      const previewUrl = localPreviewUrlsRef.current[object.id];
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setLocalPreviewUrls((current) => {
          const next = { ...current };
          delete next[object.id];
          return next;
        });
      }
      setToast(`Restored the ${formatRelativeTime(new Date(version.createdAt).toISOString())} version of ${asset.name}.`);
    } catch (error) {
      setToast(error instanceof Error ? error.message : "That file version could not be restored.");
      throw error;
    }
  }, [actionMeta, cloudFiles, controller.deleteStagedFile, dispatch]);

  const duplicateSelection = useCallback(() => {
    if (!selectedObjects.length) return;
    const now = new Date().toISOString();
    const copies = selectedObjects.map((object, index) => ({
      ...object,
      id: crypto.randomUUID(),
      title: `${object.title} copy`,
      position: { x: object.position.x + 32 + index * 8, y: object.position.y + 32 + index * 8 },
      zIndex: nextZIndex(objects) + index,
      createdAt: now,
      updatedAt: now,
      deletedAt: undefined,
    })) as CanvasObject[];
    dispatch({ type: "object/duplicate", copies, meta: actionMeta() });
    dispatch({
      type: "selection/set",
      selection: {
        workspaceId: state.activeWorkspaceId,
        objectIds: copies.map((object) => object.id),
        regionIds: [],
        connectionIds: [],
      },
    });
  }, [actionMeta, dispatch, objects, selectedObjects, state.activeWorkspaceId]);

  const groupSelection = useCallback(() => {
    if (selectedObjects.length < 2) return;
    const now = new Date().toISOString();
    const group: CanvasGroup = {
      id: crypto.randomUUID(),
      workspaceId: state.activeWorkspaceId,
      name: "New group",
      objectIds: selectedObjects.map((object) => object.id),
      collapsed: false,
      createdAt: now,
      updatedAt: now,
    };
    dispatch({
      type: "group/create",
      group,
      objectIds: group.objectIds,
      meta: actionMeta(),
    });
    setToast(`${selectedObjects.length} objects grouped.`);
  }, [actionMeta, dispatch, selectedObjects, state.activeWorkspaceId]);

  const updateObject = useCallback((object: CanvasObject) => {
    dispatch({ type: "object/update", object, meta: actionMeta() });
  }, [actionMeta, dispatch]);

  const openObject = useCallback(async (object: CanvasObject) => {
    if (object.kind === "link") {
      const url = normalizeUrl(object.content.url);
      if (url) window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    if (object.kind === "note") {
      setEditingId(object.id);
      setInspectorOpen(true);
      return;
    }
    const asset = fileAssetFor(object);
    if (!asset) return;
    if (asset.localBlobKey) {
      const staged = await controller.getStagedFile(asset.localBlobKey);
      if (staged) {
        saveBlob(staged.blob, asset.name);
        setToast(`${asset.name} opened from this device's offline copy.`);
        return;
      }
    }
    if (asset.referenceId.startsWith("local-") || asset.referenceId.startsWith("file-reference-release")) {
      setToast("The local bytes are unavailable. Add the file again to retry safely.");
      return;
    }
    try {
      const blob = await downloadVerifiedFile(asset.referenceId, {
        expectedContentHash: asset.contentHash,
      });
      saveBlob(blob, asset.name);
      setToast(`${asset.name} passed integrity verification.`);
    } catch (error) {
      setToast(error instanceof Error ? error.message : "The file could not be downloaded.");
    }
  }, [controller.getStagedFile]);

  const focusObject = useCallback((object: CanvasObject) => {
    setView("canvas");
    setSidebarOpen(false);
    setSearchOpen(false);
    if (object.workspaceId !== state.activeWorkspaceId) {
      dispatch({ type: "workspace/switch", workspaceId: object.workspaceId });
    }
    dispatch({
      type: "selection/set",
      selection: {
        workspaceId: object.workspaceId,
        objectIds: [object.id],
        regionIds: [],
        connectionIds: [],
      },
    });
    const nextViewport = {
      center: {
        x: object.position.x + object.size.width / 2,
        y: object.position.y + object.size.height / 2,
      },
      zoom: Math.max(viewport.zoom, 0.92),
    };
    setViewport(nextViewport);
    dispatch({
      type: "viewport/set",
      workspaceId: object.workspaceId,
      deviceId: state.currentDeviceId,
      viewport: nextViewport,
      updatedAt: new Date().toISOString(),
    });
  }, [dispatch, state.activeWorkspaceId, state.currentDeviceId, viewport.zoom]);

  const switchWorkspace = useCallback((workspaceId: string) => {
    dispatch({ type: "workspace/switch", workspaceId });
    setView("canvas");
    setSidebarOpen(false);
    setMobileNavOpen(false);
  }, [dispatch]);

  const createWorkspace = useCallback(() => {
    const name = window.prompt("Workspace name", "New workspace")?.trim();
    if (!name) return;
    const now = new Date().toISOString();
    const workspace: Workspace = {
      id: `workspace-${crypto.randomUUID()}`,
      name,
      ownerId: state.ownerId,
      createdAt: now,
      updatedAt: now,
    };
    dispatch({
      type: "workspace/create",
      workspace,
      initialViewport: { center: { x: 0, y: 0 }, zoom: 1 },
      meta: actionMeta(),
    });
    dispatch({ type: "workspace/switch", workspaceId: workspace.id });
    setView("canvas");
    setSidebarOpen(false);
  }, [actionMeta, dispatch, state.ownerId]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.matches("input, textarea, [contenteditable='true']");
      if (event.code === "Space" && !typing) setSpaceHeld(event.type === "keydown");
      if (event.type !== "keydown") return;
      const modifier = event.ctrlKey || event.metaKey;
      if (modifier && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      } else if (modifier && event.key.toLowerCase() === "f") {
        event.preventDefault();
        setSearchOpen(true);
      } else if (modifier && event.key.toLowerCase() === "z" && !typing) {
        event.preventDefault();
        dispatch({
          type: event.shiftKey ? "history/redo" : "history/undo",
          meta: actionMeta(),
        });
      } else if (modifier && event.key.toLowerCase() === "d" && !typing) {
        event.preventDefault();
        duplicateSelection();
      } else if ((event.key === "Delete" || event.key === "Backspace") && !typing) {
        event.preventDefault();
        deleteSelection();
      } else if (event.key.toLowerCase() === "n" && !typing) {
        event.preventDefault();
        createNote();
      } else if (event.key.toLowerCase() === "u" && !typing) {
        event.preventDefault();
        fileInputRef.current?.click();
      } else if (event.key === "0" && !typing) {
        event.preventDefault();
        fitContent();
      } else if (event.key === "Escape") {
        setSearchOpen(false);
        setAddOpen(false);
        setConnectFrom(null);
        setEditingId(null);
        setActiveTool("select");
        dispatch({ type: "selection/clear" });
      } else if (event.key.toLowerCase() === "v" && !typing) {
        setActiveTool("select");
        setConnectFrom(null);
      } else if (event.key.toLowerCase() === "h" && !typing) {
        setActiveTool("hand");
        setConnectFrom(null);
      } else if ((event.key === "+" || event.key === "=") && !typing) {
        zoomBy(1.15);
      } else if (event.key === "-" && !typing) {
        zoomBy(1 / 1.15);
      }
    };
    window.addEventListener("keydown", handler);
    window.addEventListener("keyup", handler);
    return () => {
      window.removeEventListener("keydown", handler);
      window.removeEventListener("keyup", handler);
    };
  }, [actionMeta, createNote, deleteSelection, dispatch, duplicateSelection, fitContent, zoomBy]);

  const searchResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const candidates = Object.values(state.objects).filter((object) => !object.deletedAt);
    if (!query) return candidates.slice(0, 7);
    return candidates
      .map((object) => ({ object, score: searchScore(object, query) }))
      .filter((entry) => entry.score > 0)
      .sort((left, right) => right.score - left.score)
      .map((entry) => entry.object)
      .slice(0, 12);
  }, [searchQuery, state.objects]);

  const worldStyle = {
    transform: `scale(${viewport.zoom}) translate(${-viewport.center.x}px, ${-viewport.center.y}px)`,
  } satisfies CSSProperties;

  return (
    <main className={`canvas-app theme-${theme} ${view === "canvas" ? "is-canvas-view" : "is-library-view"}`} data-testid="canvas-app">
      <input
        ref={fileInputRef}
        className="visually-hidden"
        type="file"
        multiple
        aria-label="Upload files"
        onChange={(event) => {
          void importFiles(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />
      <input
        ref={replaceInputRef}
        className="visually-hidden"
        type="file"
        aria-label="Choose replacement file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          const targetId = replaceTargetId;
          event.target.value = "";
          setReplaceTargetId(null);
          if (file && targetId) void replaceFile(targetId, file);
        }}
      />

      <WorkspaceBar
        workspace={workspace}
        controller={controller}
        sidebarOpen={sidebarOpen}
        inspectorOpen={inspectorOpen}
        onToggleSidebar={() => setSidebarOpen((value) => !value)}
        onToggleInspector={() => setInspectorOpen((value) => !value)}
        onSearch={() => setSearchOpen(true)}
        onSync={() => setSyncOpen((value) => !value)}
        onMenu={() => setMobileNavOpen((value) => !value)}
      />

      <div className="canvas-app-body">
        <Sidebar
          open={sidebarOpen || mobileNavOpen}
          activeView={view}
          state={state}
          onView={(next) => {
            setView(next);
            setMobileNavOpen(false);
            setSidebarOpen(false);
          }}
          onSwitchWorkspace={switchWorkspace}
          onCreateWorkspace={createWorkspace}
          onCloseMobile={() => setMobileNavOpen(false)}
        />

        <section className="canvas-main">
          {view === "canvas" ? (
            <div
              ref={stageRef}
              className={`canvas-stage tool-${activeTool} ${spaceHeld || panRef.current ? "is-panning" : ""} ${dropActive ? "is-drop-target" : ""}`}
              role="region"
              aria-label={`${workspace?.name ?? "Workspace"} infinite canvas`}
              tabIndex={0}
              onPointerDown={beginPan}
              onPointerMove={movePan}
              onPointerUp={endPan}
              onPointerCancel={endPan}
              onWheel={handleWheel}
              onDoubleClick={(event) => {
                if (activeTool === "select" && event.target === event.currentTarget) createNote(worldPoint(event.clientX, event.clientY));
              }}
              onDragEnter={(event) => {
                event.preventDefault();
                setDropActive(true);
              }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropActive(false);
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDropActive(false);
                void importFiles(Array.from(event.dataTransfer.files), worldPoint(event.clientX, event.clientY));
              }}
            >
              <div className="canvas-world" style={worldStyle} aria-hidden={view !== "canvas"}>
                <svg className="connection-layer" aria-label="Object connections">
                  <defs>
                    <marker id="canvas-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                      <path d="M 0 0 L 10 5 L 0 10 z" />
                    </marker>
                  </defs>
                  {connections.map((connection) => {
                    const source = state.objects[connection.sourceObjectId];
                    const target = state.objects[connection.targetObjectId];
                    if (!source || !target || source.deletedAt || target.deletedAt) return null;
                    const sourcePosition = transientPositions[source.id] ?? source.position;
                    const targetPosition = transientPositions[target.id] ?? target.position;
                    const start = {
                      x: sourcePosition.x + source.size.width,
                      y: sourcePosition.y + source.size.height / 2,
                    };
                    const end = {
                      x: targetPosition.x,
                      y: targetPosition.y + target.size.height / 2,
                    };
                    const bend = Math.max(70, Math.abs(end.x - start.x) * 0.42);
                    const path = `M ${start.x} ${start.y} C ${start.x + bend} ${start.y}, ${end.x - bend} ${end.y}, ${end.x} ${end.y}`;
                    return (
                      <g key={connection.id} className="connection-group">
                        <path className="connection-hit" d={path} />
                        <path className="connection-line" d={path} markerEnd={connection.direction === "none" ? undefined : "url(#canvas-arrow)"} />
                        {connection.label ? (
                          <text className="connection-label" x={(start.x + end.x) / 2} y={(start.y + end.y) / 2 - 10}>
                            {connection.label}
                          </text>
                        ) : null}
                      </g>
                    );
                  })}
                </svg>

                {regions.map((region) => (
                  <RegionFrame
                    key={region.id}
                    region={region}
                    selected={state.selection.regionIds.includes(region.id)}
                    onSelect={() =>
                      dispatch({
                        type: "selection/set",
                        selection: {
                          workspaceId: state.activeWorkspaceId,
                          objectIds: [],
                          regionIds: [region.id],
                          connectionIds: [],
                        },
                      })
                    }
                    onFocus={() =>
                      updateViewport(
                        {
                          center: {
                            x: region.rect.x + region.rect.width / 2,
                            y: region.rect.y + region.rect.height / 2,
                          },
                          zoom: clamp(Math.min(1.15, 620 / region.rect.width), MIN_ZOOM, MAX_ZOOM),
                        },
                        true,
                      )
                    }
                    onToggleCollapse={() =>
                      dispatch({
                        type: "region/update",
                        region: { ...region, collapsed: !region.collapsed },
                        meta: actionMeta(),
                      })
                    }
                  />
                ))}

                {objects.map((object) => {
                  const position = transientPositions[object.id] ?? object.position;
                  const rect = transientRect && resizeRef.current?.objectId === object.id ? transientRect : null;
                  const selected = state.selection.objectIds.includes(object.id);
                  return (
                    <ObjectCard
                      key={object.id}
                      object={object}
                      position={rect ? { x: rect.x, y: rect.y } : position}
                      size={rect ? { width: rect.width, height: rect.height } : object.size}
                      selected={selected}
                      connecting={connectFrom === object.id}
                      editing={editingId === object.id}
                      zoom={viewport.zoom}
                      localPreviewUrl={localPreviewUrls[object.id]}
                      device={object.kind === "device-inbox" ? state.devices[object.content.deviceId] : undefined}
                      availability={
                        object.kind === "file" || object.kind === "image"
                          ? state.deviceAvailability[
                              deviceAvailabilityKey(object.id, state.currentDeviceId)
                            ]
                          : undefined
                      }
                      onPointerDown={(event) => beginObjectDrag(event, object)}
                      onPointerMove={moveObjectDrag}
                      onPointerUp={endObjectDrag}
                      onPointerCancel={endObjectDrag}
                      onResizeStart={(event) => beginResize(event, object)}
                      onResizeMove={moveResize}
                      onResizeEnd={endResize}
                      onOpen={() => void openObject(object)}
                      onEdit={() => setEditingId(object.id)}
                      onStopEdit={() => setEditingId(null)}
                      onUpdate={updateObject}
                      onConnect={() => setConnectFrom(connectFrom === object.id ? null : object.id)}
                      onDelete={deleteSelection}
                    />
                  );
                })}
              </div>

              {!objects.length ? (
                <EmptyCanvas onNote={() => createNote()} onUpload={() => fileInputRef.current?.click()} />
              ) : null}

              {dropActive ? (
                <div className="drop-overlay">
                  <UploadCloud size={30} />
                  <strong>Drop to add to {workspace?.name}</strong>
                  <span>Files are staged locally first, then uploaded in the background.</span>
                </div>
              ) : null}

              {selectedObjects.length ? (
                <SelectionToolbar
                  count={selectedObjects.length}
                  connectActive={Boolean(connectFrom)}
                  onOpen={() => primarySelection && void openObject(primarySelection)}
                  onConnect={() => primarySelection && setConnectFrom(connectFrom ? null : primarySelection.id)}
                  onDuplicate={duplicateSelection}
                  onGroup={groupSelection}
                  onDelete={deleteSelection}
                />
              ) : null}

              <CanvasUtilityBar
                activeTool={activeTool}
                zoom={viewport.zoom}
                onTool={(tool) => {
                  setActiveTool(tool);
                  if (tool !== "connector") setConnectFrom(null);
                  if (tool === "file") {
                    fileInputRef.current?.click();
                    setActiveTool("select");
                  }
                }}
                onZoomIn={() => zoomBy(1.15)}
                onZoomOut={() => zoomBy(1 / 1.15)}
                onFit={fitContent}
                onAdd={() => setAddOpen((value) => !value)}
                onUndo={() => dispatch({ type: "history/undo", meta: actionMeta() })}
                onRedo={() => dispatch({ type: "history/redo", meta: actionMeta() })}
                canUndo={state.history.undo.length > 0}
                canRedo={state.history.redo.length > 0}
              />

              {addOpen ? (
                <QuickAddMenu
                  onClose={() => setAddOpen(false)}
                  onNote={() => createNote()}
                  onUpload={() => fileInputRef.current?.click()}
                  onLink={() => createLink()}
                  onRegion={() => createRegion()}
                  onDevice={() => createDeviceInbox()}
                />
              ) : null}

              {onboardingVisible ? (
                <OnboardingCard
                  onDismiss={() => {
                    setOnboardingVisible(false);
                    window.localStorage.setItem("canvas-onboarding-complete", "true");
                  }}
                  onUpload={() => fileInputRef.current?.click()}
                />
              ) : null}
            </div>
          ) : (
            <CollectionView
              view={view}
              state={state}
              objects={objects}
              onOpenObject={focusObject}
              onSwitchWorkspace={switchWorkspace}
              onCreateWorkspace={createWorkspace}
              onRestore={restoreTrashEntry}
              onSetView={setView}
              onTheme={setTheme}
              theme={theme}
            />
          )}
        </section>

        {inspectorOpen && primarySelection ? (
          <Inspector
            object={primarySelection}
            state={state}
            onClose={() => setInspectorOpen(false)}
            onUpdate={updateObject}
            onOpen={() => void openObject(primarySelection)}
            onDelete={deleteSelection}
            onReplace={() => {
              if (primarySelection.kind !== "file" && primarySelection.kind !== "image") return;
              setReplaceTargetId(primarySelection.id);
              window.requestAnimationFrame(() => replaceInputRef.current?.click());
            }}
            onLoadVersions={loadFileVersions}
            onRestoreVersion={(version) => {
              if (primarySelection.kind !== "file" && primarySelection.kind !== "image") {
                return Promise.resolve();
              }
              return restoreFileVersion(primarySelection, version);
            }}
            onAvailability={(deviceId, desired) => {
              if (primarySelection.kind !== "file" && primarySelection.kind !== "image") return;
              void changeFileAvailability(primarySelection, deviceId, desired);
            }}
          />
        ) : null}
      </div>

      <MobileBottomNav active={view} onView={setView} onAdd={() => setAddOpen(true)} />

      {searchOpen ? (
        <SearchPalette
          query={searchQuery}
          results={searchResults}
          state={state}
          onQuery={setSearchQuery}
          onClose={() => setSearchOpen(false)}
          onSelect={focusObject}
        />
      ) : null}

      {syncOpen ? (
        <SyncPopover
          controller={controller}
          transfers={Object.values(state.transfers)}
          onClose={() => setSyncOpen(false)}
          onDetails={() => {
            setSyncOpen(false);
            setView("transfers");
          }}
        />
      ) : null}

      {connectFrom ? (
        <div className="connection-hint" role="status">
          <Network size={15} /> Select another object to connect
          <button onClick={() => setConnectFrom(null)} aria-label="Cancel connection"><X size={14} /></button>
        </div>
      ) : null}

      {toast ? <div className="canvas-toast" role="status">{toast}</div> : null}
    </main>
  );
}

function WorkspaceBar({
  workspace,
  controller,
  sidebarOpen,
  inspectorOpen,
  onToggleSidebar,
  onToggleInspector,
  onSearch,
  onSync,
  onMenu,
}: {
  workspace?: Workspace;
  controller: ReturnType<typeof useCanvasController>;
  sidebarOpen: boolean;
  inspectorOpen: boolean;
  onToggleSidebar: () => void;
  onToggleInspector: () => void;
  onSearch: () => void;
  onSync: () => void;
  onMenu: () => void;
}) {
  const statusIcon = controller.status === "offline" ? <CloudOff size={14} />
    : controller.status === "syncing" || controller.status === "hydrating" ? <LoaderCircle size={14} className="spin" />
      : <Check size={14} />;
  return (
    <header className="workspace-bar">
      <div className="workspace-bar-start">
        <button className="icon-button mobile-only" onClick={onMenu} aria-label="Open navigation"><Menu size={19} /></button>
        <div className="brand-mark" aria-label="Scatterfield"><ScatterfieldMark /></div>
        <button className="icon-button desktop-only" onClick={onToggleSidebar} aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}>
          {sidebarOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
        </button>
        <button className="workspace-title-button" onClick={onToggleSidebar} aria-label="Open workspace menu">
          <span>{workspace?.name ?? "Scatterfield"}</span>
          <ChevronDown size={15} />
        </button>
      </div>
      <button className="global-search" onClick={onSearch} aria-label="Search everything">
        <Search size={16} />
        <span>Search this canvas…</span>
        <kbd>⌘ K</kbd>
      </button>
      <div className="workspace-bar-actions">
        <button className={`sync-summary sync-${controller.status}`} onClick={onSync} aria-label={`Open sync status: ${controller.status}`}>
          {statusIcon}
          <span>{controller.status === "offline" ? "Offline" : controller.status === "syncing" ? "Syncing" : "Saved"}</span>
        </button>
        <button className="icon-button desktop-only" aria-label="Notifications"><Bell size={17} /></button>
        <button className="icon-button" onClick={onToggleInspector} aria-label={inspectorOpen ? "Close inspector" : "Open inspector"}>
          {inspectorOpen ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
        </button>
        <button className="avatar-button" aria-label="Account menu">K</button>
      </div>
    </header>
  );
}

function Sidebar({
  open,
  activeView,
  state,
  onView,
  onSwitchWorkspace,
  onCreateWorkspace,
  onCloseMobile,
}: {
  open: boolean;
  activeView: AppView;
  state: ReturnType<typeof useCanvasController>["state"];
  onView: (view: AppView) => void;
  onSwitchWorkspace: (id: string) => void;
  onCreateWorkspace: () => void;
  onCloseMobile: () => void;
}) {
  const items: Array<{ id: AppView; label: string; icon: typeof Home; count?: number }> = [
    { id: "home", label: "Home", icon: Home },
    { id: "canvas", label: "Canvas", icon: Layers3 },
    { id: "recent", label: "Recent", icon: RotateCcw },
    { id: "starred", label: "Starred", icon: Star },
    { id: "offline", label: "Offline", icon: HardDrive },
    { id: "transfers", label: "Transfers", icon: ArrowDownToLine, count: Object.values(state.transfers).filter((item) => item.state === "running").length },
    { id: "devices", label: "Devices", icon: Monitor },
    { id: "trash", label: "Trash", icon: Trash2, count: Object.keys(state.trash).length },
  ];
  const workspaces = Object.values(state.workspaces).filter((workspace) => !workspace.deletedAt);
  return (
    <aside className={`workspace-sidebar ${open ? "is-open" : ""}`} aria-label="Workspace navigation">
      <button className="mobile-close mobile-only" onClick={onCloseMobile} aria-label="Close navigation"><X size={18} /></button>
      <nav className="sidebar-nav">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button key={item.id} className={activeView === item.id ? "active" : ""} onClick={() => onView(item.id)}>
              <Icon size={17} />
              <span>{item.label}</span>
              {item.count ? <em>{item.count}</em> : null}
            </button>
          );
        })}
      </nav>
      <div className="sidebar-section-heading">
        <span>Workspaces</span>
        <button onClick={onCreateWorkspace} aria-label="Create workspace"><Plus size={15} /></button>
      </div>
      <div className="workspace-list">
        {workspaces.map((workspace, index) => (
          <button key={workspace.id} className={workspace.id === state.activeWorkspaceId ? "active" : ""} onClick={() => onSwitchWorkspace(workspace.id)}>
            <span className={`workspace-dot dot-${index % 4}`} />
            <span>{workspace.name}</span>
            {workspace.id === state.activeWorkspaceId ? <ChevronRight size={14} /> : null}
          </button>
        ))}
      </div>
      <div className="sidebar-device-card">
        <div className="device-card-icon"><Laptop size={17} /></div>
        <div><strong>Studio laptop</strong><span><i /> Online now</span></div>
        <MoreHorizontal size={16} />
      </div>
      <button className="sidebar-settings" onClick={() => onView("settings")}>
        <Settings size={17} /> Settings
      </button>
    </aside>
  );
}

function ObjectCard({
  object,
  position,
  size,
  selected,
  connecting,
  editing,
  zoom,
  localPreviewUrl,
  device,
  availability,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onResizeStart,
  onResizeMove,
  onResizeEnd,
  onOpen,
  onEdit,
  onStopEdit,
  onUpdate,
  onConnect,
  onDelete,
}: {
  object: CanvasObject;
  position: Point;
  size: { width: number; height: number };
  selected: boolean;
  connecting: boolean;
  editing: boolean;
  zoom: number;
  localPreviewUrl?: string;
  device?: ReturnType<typeof useCanvasController>["state"]["devices"][string];
  availability?: ReturnType<typeof useCanvasController>["state"]["deviceAvailability"][string];
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => void;
  onResizeStart: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onResizeMove: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onResizeEnd: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onOpen: () => void;
  onEdit: () => void;
  onStopEdit: () => void;
  onUpdate: (object: CanvasObject) => void;
  onConnect: () => void;
  onDelete: () => void;
}) {
  const asset = fileAssetFor(object);
  // A staged local file is hydrated asynchronously from IndexedDB. Avoid briefly
  // falling through to its cloud endpoint while that local blob is loading.
  const previewUrl = localPreviewUrl ?? (asset?.localBlobKey ? undefined : asset?.previewUrl ?? cloudPreviewUrl(asset));
  const inlinePreview = asset && previewUrl ? fileInlinePreview(asset, previewUrl) : null;
  const style = {
    left: position.x,
    top: position.y,
    width: size.width,
    height: size.height,
    zIndex: object.zIndex + 10,
  } satisfies CSSProperties;
  const compact = zoom < 0.58;
  return (
    <article
      className={`canvas-object object-${object.kind} ${selected ? "is-selected" : ""} ${connecting ? "is-connecting" : ""} ${object.locked ? "is-locked" : ""} ${compact ? "is-compact" : ""}`}
      style={style}
      tabIndex={0}
      role="button"
      aria-label={`${object.kind}: ${object.title}`}
      data-device-inbox-id={object.kind === "device-inbox" ? object.content.deviceId : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onDoubleClick={(event) => {
        event.stopPropagation();
        if (object.kind === "note") onEdit();
        else onOpen();
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") onOpen();
      }}
    >
      {object.kind === "note" ? (
        <>
          <div className="note-pin"><StickyNote size={15} /></div>
          {editing ? (
            <textarea
              autoFocus
              className="inline-note-editor"
              value={object.content.text}
              aria-label="Edit note"
              onPointerDown={(event) => event.stopPropagation()}
              onChange={(event) => onUpdate({ ...object, content: { ...object.content, text: event.target.value } })}
              onBlur={onStopEdit}
            />
          ) : (
            <div className="note-content">
              <strong>{object.title}</strong>
              <p>{cleanNoteText(object.content.text)}</p>
            </div>
          )}
          <div className="note-footer"><MessageSquareText size={12} /> Note</div>
        </>
      ) : object.kind === "link" ? (
        <>
          <div className="link-preview"><Link2 size={25} /></div>
          <div className="object-body"><strong>{object.title}</strong><span>{friendlyHost(object.content.url)}</span></div>
          <ExternalLink className="object-corner-icon" size={14} />
        </>
      ) : object.kind === "device-inbox" ? (
        <>
          <div className="device-inbox-visual">{device?.kind === "phone" ? <Smartphone size={28} /> : <Laptop size={28} />}</div>
          <div className="object-body"><strong>{object.title}</strong><span className="device-online"><i /> {device?.online ? "Online" : "Waiting for device"}</span></div>
          <div className="device-drop-label">Drop files here to keep locally</div>
        </>
      ) : object.kind === "image" ? (
        <>
          <div className="image-preview" style={previewUrl ? { backgroundImage: `url(${previewUrl})` } : undefined}>
            {!previewUrl ? <FileImage size={28} /> : null}
          </div>
          <div className="file-card-meta"><strong>{object.title}</strong><span>{formatBytes(asset?.size ?? 0)} · {cloudLabel(asset)}</span></div>
        </>
      ) : inlinePreview ? (
        <>
          <div className={`file-rich-preview preview-${asset?.category ?? "binary"}`}>{inlinePreview}</div>
          <div className="file-card-meta">
            <strong>{object.title}</strong>
            <span>{formatBytes(asset?.size ?? 0)} · {cloudLabel(asset)}</span>
            {asset?.sync.cloud.state === "uploading" ? <div className="mini-progress"><i style={{ width: "62%" }} /></div> : null}
          </div>
        </>
      ) : (
        <>
          <div className={`file-preview file-${asset?.category ?? "binary"}`}>
            {fileCategoryIcon(asset?.category)}
            <span>{extensionOf(asset?.name ?? object.title)}</span>
          </div>
          <div className="file-card-meta">
            <strong>{object.title}</strong>
            <span>{formatBytes(asset?.size ?? 0)} · {cloudLabel(asset)}</span>
            {asset?.sync.cloud.state === "uploading" ? <div className="mini-progress"><i style={{ width: "62%" }} /></div> : null}
          </div>
        </>
      )}

      {availability?.actual === "available" ? <span className="availability-badge"><Check size={11} /> Local</span> : null}
      {object.locked ? <span className="locked-badge"><Lock size={11} /></span> : null}
      {selected ? (
        <>
          <button className="connection-handle handle-right" aria-label="Connect object" onPointerDown={(event) => { event.stopPropagation(); onConnect(); }} />
          <button className="resize-handle" aria-label="Resize object" onPointerDown={onResizeStart} onPointerMove={onResizeMove} onPointerUp={onResizeEnd} onPointerCancel={onResizeEnd} />
        </>
      ) : null}
    </article>
  );
}

function RegionFrame({ region, selected, onSelect, onFocus, onToggleCollapse }: { region: Region; selected: boolean; onSelect: () => void; onFocus: () => void; onToggleCollapse: () => void }) {
  return (
    <section
      className={`canvas-region ${selected ? "is-selected" : ""} ${region.collapsed ? "is-collapsed" : ""}`}
      style={{ left: region.rect.x, top: region.rect.y, width: region.rect.width, height: region.collapsed ? 48 : region.rect.height, backgroundColor: region.color, zIndex: region.zIndex }}
      onPointerDown={(event) => { event.stopPropagation(); onSelect(); }}
      onDoubleClick={(event) => { event.stopPropagation(); onFocus(); }}
    >
      <header>
        <Frame size={15} />
        <strong>{region.name}</strong>
        <span>{region.collapsed ? "Collapsed" : "Region"}</span>
        <button onClick={(event) => { event.stopPropagation(); onToggleCollapse(); }} aria-label={region.collapsed ? "Expand region" : "Collapse region"}>
          <ChevronDown size={14} className={region.collapsed ? "rotated" : ""} />
        </button>
      </header>
    </section>
  );
}

function SelectionToolbar({ count, connectActive, onOpen, onConnect, onDuplicate, onGroup, onDelete }: { count: number; connectActive: boolean; onOpen: () => void; onConnect: () => void; onDuplicate: () => void; onGroup: () => void; onDelete: () => void }) {
  return (
    <div className="selection-toolbar" role="toolbar" aria-label="Selection actions">
      <span>{count > 1 ? `${count} selected` : "Selected"}</span>
      {count === 1 ? <button onClick={onOpen}><ExternalLink size={14} /> Open</button> : null}
      <button className={connectActive ? "active" : ""} onClick={onConnect}><Link2 size={14} /> Connect</button>
      <button onClick={onDuplicate}><Copy size={14} /> Duplicate</button>
      {count > 1 ? <button onClick={onGroup}><Group size={14} /> Group</button> : null}
      <button className="danger" onClick={onDelete} aria-label="Move selection to trash"><Trash2 size={14} /></button>
    </div>
  );
}

function CanvasUtilityBar({ activeTool, zoom, onTool, onZoomIn, onZoomOut, onFit, onAdd, onUndo, onRedo, canUndo, canRedo }: { activeTool: CanvasTool; zoom: number; onTool: (tool: CanvasTool) => void; onZoomIn: () => void; onZoomOut: () => void; onFit: () => void; onAdd: () => void; onUndo: () => void; onRedo: () => void; canUndo: boolean; canRedo: boolean }) {
  return (
    <>
      <nav className="canvas-tool-strip" aria-label="Canvas tools">
        <button className={activeTool === "select" ? "active" : ""} onClick={() => onTool("select")} aria-label="Select tool" data-tooltip="Select · V"><MousePointer2 size={17} /></button>
        <button className={activeTool === "hand" ? "active" : ""} onClick={() => onTool("hand")} aria-label="Hand tool" data-tooltip="Hand · H"><HandIcon /></button>
        <span className="tool-divider" />
        <button className={activeTool === "note" ? "active" : ""} onClick={() => onTool("note")} aria-label="Note tool" data-tooltip="Note · N"><NotebookPen size={17} /></button>
        <button className={activeTool === "file" ? "active" : ""} onClick={() => onTool("file")} aria-label="File tool" data-tooltip="File · U"><UploadCloud size={17} /></button>
        <button className={activeTool === "link" ? "active" : ""} onClick={() => onTool("link")} aria-label="Link tool" data-tooltip="Link"><Link2 size={17} /></button>
        <button className={activeTool === "region" ? "active" : ""} onClick={() => onTool("region")} aria-label="Region tool" data-tooltip="Region"><Frame size={17} /></button>
        <button className={activeTool === "connector" ? "active" : ""} onClick={() => onTool("connector")} aria-label="Connector tool" data-tooltip="Connector"><Waypoints size={17} /></button>
        <span className="tool-divider" />
        <button className="tool-more" onClick={onAdd} aria-label="More objects" data-tooltip="More objects"><Shapes size={17} /></button>
      </nav>
      <div className="canvas-utility-bar" role="toolbar" aria-label="History and zoom">
        <button onClick={onUndo} disabled={!canUndo} aria-label="Undo"><Undo2 size={16} /></button>
        <button onClick={onRedo} disabled={!canRedo} aria-label="Redo"><Redo2 size={16} /></button>
        <div className="utility-divider" />
        <button onClick={onZoomOut} aria-label="Zoom out"><Minus size={15} /></button>
        <span className="zoom-value">{Math.round(zoom * 100)}%</span>
        <button onClick={onZoomIn} aria-label="Zoom in"><Plus size={15} /></button>
        <button onClick={onFit} aria-label="Fit all objects"><Maximize2 size={15} /></button>
      </div>
    </>
  );
}

function HandIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M8.4 11V5.9a1.5 1.5 0 0 1 3 0v4.2-5.4a1.5 1.5 0 0 1 3 0v5.5-4.1a1.5 1.5 0 0 1 3 0v5-2.3a1.5 1.5 0 0 1 3 0v4.5c0 4.7-3 7.7-7.3 7.7h-.7c-2.2 0-4.2-1-5.6-2.7L3.6 14.4a1.6 1.6 0 0 1 2.3-2.2L8.4 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ScatterfieldMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="5" cy="6" r="1.4" fill="currentColor" />
      <circle cx="8.5" cy="4" r="1" fill="currentColor" opacity=".72" />
      <circle cx="4" cy="10" r=".9" fill="currentColor" opacity=".58" />
      <path d="M7 17.5c0-4.5 8.6-3.2 8.6-7.6 0-1.8-1-3-2.7-3.5" stroke="#d87855" strokeWidth="2.2" strokeLinecap="round" />
      <rect x="14" y="14" width="3" height="3" rx=".8" fill="currentColor" />
      <rect x="18" y="14" width="2" height="2" rx=".55" fill="currentColor" opacity=".72" />
      <rect x="14" y="18" width="2" height="2" rx=".55" fill="currentColor" opacity=".72" />
      <rect x="17" y="17" width="3" height="3" rx=".8" fill="currentColor" />
    </svg>
  );
}

function QuickAddMenu({ onClose, onNote, onUpload, onLink, onRegion, onDevice }: { onClose: () => void; onNote: () => void; onUpload: () => void; onLink: () => void; onRegion: () => void; onDevice: () => void }) {
  return (
    <div className="quick-add-menu" role="dialog" aria-label="Add to canvas">
      <header><strong>Add to canvas</strong><button onClick={onClose} aria-label="Close"><X size={15} /></button></header>
      <button onClick={onNote}><span className="quick-icon note"><StickyNote size={17} /></span><span><strong>Note</strong><small>Capture a thought</small></span><kbd>N</kbd></button>
      <button onClick={onUpload}><span className="quick-icon file"><UploadCloud size={17} /></span><span><strong>File or folder</strong><small>Add anything from this device</small></span><kbd>U</kbd></button>
      <button onClick={onLink}><span className="quick-icon link"><Link2 size={17} /></span><span><strong>Link</strong><small>Save a web reference</small></span></button>
      <button onClick={onRegion}><span className="quick-icon region"><Frame size={17} /></span><span><strong>Region</strong><small>Organize a visual area</small></span></button>
      <button onClick={onDevice}><span className="quick-icon device"><Smartphone size={17} /></span><span><strong>Device inbox</strong><small>Request local availability</small></span></button>
    </div>
  );
}

function Inspector({ object, state, onClose, onUpdate, onOpen, onDelete, onReplace, onAvailability, onLoadVersions, onRestoreVersion }: { object: CanvasObject; state: ReturnType<typeof useCanvasController>["state"]; onClose: () => void; onUpdate: (object: CanvasObject) => void; onOpen: () => void; onDelete: () => void; onReplace: () => void; onAvailability: (deviceId: string, desired: "cloud-only" | "keep-local") => void; onLoadVersions: (fileId: string, signal?: AbortSignal) => Promise<CloudFileVersion[]>; onRestoreVersion: (version: CloudFileVersion) => Promise<void> }) {
  const asset = fileAssetFor(object);
  const fileReferenceId = asset?.referenceId;
  const [versions, setVersions] = useState<CloudFileVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsError, setVersionsError] = useState<string | null>(null);
  const [restoringVersionId, setRestoringVersionId] = useState<string | null>(null);

  useEffect(() => {
    if (!fileReferenceId || fileReferenceId.startsWith("local-")) {
      setVersions([]);
      setVersionsError(null);
      setVersionsLoading(false);
      return;
    }
    const abort = new AbortController();
    setVersionsLoading(true);
    setVersionsError(null);
    void onLoadVersions(fileReferenceId, abort.signal)
      .then((next) => setVersions(next))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setVersionsError(error instanceof Error ? error.message : "Version history is unavailable.");
      })
      .finally(() => {
        if (!abort.signal.aborted) setVersionsLoading(false);
      });
    return () => abort.abort();
  }, [fileReferenceId, onLoadVersions]);

  const restoreVersion = async (version: CloudFileVersion) => {
    setRestoringVersionId(version.id);
    setVersionsError(null);
    try {
      await onRestoreVersion(version);
      setVersions((current) => current.map((item) => ({
        ...item,
        current: item.id === version.id,
      })));
    } catch (error) {
      setVersionsError(error instanceof Error ? error.message : "That version could not be restored.");
    } finally {
      setRestoringVersionId(null);
    }
  };
  return (
    <aside className="object-inspector" aria-label="Object properties">
      <header><div><span>Properties</span><strong>{kindLabel(object.kind)}</strong></div><button onClick={onClose} aria-label="Close inspector"><X size={17} /></button></header>
      <div className="inspector-preview">
        <div className={`inspector-type-icon type-${object.kind}`}>{objectIcon(object, 24)}</div>
        <div><strong>{object.title}</strong><span>{asset ? `${formatBytes(asset.size)} · ${asset.mimeType || "File"}` : kindLabel(object.kind)}</span></div>
      </div>
      <section>
        <label>Title</label>
        <input value={object.title} onChange={(event) => onUpdate({ ...object, title: event.target.value })} />
      </section>
      {object.kind === "note" ? (
        <section><label>Note</label><textarea className="inspector-note" value={object.content.text} onChange={(event) => onUpdate({ ...object, content: { ...object.content, text: event.target.value } })} /></section>
      ) : null}
      {object.kind === "link" ? (
        <section><label>URL</label><input value={object.content.url} onChange={(event) => onUpdate({ ...object, content: { ...object.content, url: event.target.value } })} /></section>
      ) : null}
      <section>
        <label>Tags</label>
        <div className="tag-row">
          {object.tags.map((tag) => <button key={tag} className="tag-pill" onClick={() => onUpdate({ ...object, tags: object.tags.filter((item) => item !== tag) })}>{tag}<X size={10} /></button>)}
          <button className="add-tag" onClick={() => { const tag = window.prompt("Tag name")?.trim(); if (tag && !object.tags.includes(tag)) onUpdate({ ...object, tags: [...object.tags, tag] }); }}><Plus size={12} /> Add</button>
        </div>
      </section>
      {asset ? (
        <section>
          <label>Availability</label>
          <div className="availability-list">
            {Object.values(state.devices).map((device) => {
              const availability = state.deviceAvailability[deviceAvailabilityKey(object.id, device.id)];
              const checked = availability?.desired === "keep-local" || availability?.actual === "available";
              return (
                <button key={device.id} onClick={() => onAvailability(device.id, checked ? "cloud-only" : "keep-local")}>
                  <span className={`availability-check ${checked ? "checked" : ""}`}>{checked ? <Check size={12} /> : null}</span>
                  {device.kind === "phone" ? <Smartphone size={15} /> : <Laptop size={15} />}
                  <span><strong>{device.name}</strong><small>{availability?.actual ? availabilityLabel(availability.actual) : device.current ? "Current device" : "Cloud only"}</small></span>
                </button>
              );
            })}
          </div>
          <p className="inspector-help"><Cloud size={13} /> Cloud copy remains available.</p>
        </section>
      ) : null}
      {asset ? (
        <section className="version-history">
          <div className="version-history-heading">
            <label>Version history</label>
            <span>{versions.length ? `${versions.length} saved` : "30-day recovery"}</span>
          </div>
          {versionsLoading ? (
            <div className="version-history-state"><LoaderCircle className="spin" size={14} /> Loading versions…</div>
          ) : versionsError ? (
            <div className="version-history-state is-error"><Info size={14} /> {versionsError}</div>
          ) : versions.length ? (
            <div className="version-list">
              {versions.map((version) => (
                <button
                  key={version.id}
                  className={version.current ? "is-current" : ""}
                  disabled={version.current || restoringVersionId !== null}
                  onClick={() => void restoreVersion(version)}
                >
                  <span>
                    <strong>{version.current ? "Current version" : formatRelativeTime(new Date(version.createdAt).toISOString())}</strong>
                    <small>{formatBytes(version.size)} · {version.mimeType || "File"}</small>
                  </span>
                  {restoringVersionId === version.id ? <LoaderCircle className="spin" size={13} /> : version.current ? <Check size={13} /> : <RotateCcw size={13} />}
                </button>
              ))}
            </div>
          ) : (
            <div className="version-history-state">New versions appear when you replace this file.</div>
          )}
        </section>
      ) : null}
      <section className="inspector-info-grid">
        <div><span>Position</span><strong>{Math.round(object.position.x)}, {Math.round(object.position.y)}</strong></div>
        <div><span>Size</span><strong>{Math.round(object.size.width)} × {Math.round(object.size.height)}</strong></div>
        <div><span>Updated</span><strong>{formatRelativeTime(object.updatedAt)}</strong></div>
        <div><span>Sync</span><strong>{asset ? cloudLabel(asset) : "Metadata"}</strong></div>
      </section>
      <footer>
        <button className="primary" onClick={onOpen}>{asset ? <Download size={15} /> : <ExternalLink size={15} />}{asset ? "Download" : "Open"}</button>
        {asset ? <button onClick={onReplace} title="Replace file and preserve this version"><RotateCcw size={15} /><span className="inspector-footer-label">Replace</span></button> : null}
        <button className="danger" onClick={onDelete} aria-label="Move object to trash"><Trash2 size={15} /></button>
      </footer>
    </aside>
  );
}

function SearchPalette({ query, results, state, onQuery, onClose, onSelect }: { query: string; results: CanvasObject[]; state: ReturnType<typeof useCanvasController>["state"]; onQuery: (value: string) => void; onClose: () => void; onSelect: (object: CanvasObject) => void }) {
  return (
    <div className="modal-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="search-palette" role="dialog" aria-modal="true" aria-label="Search everything">
        <header><Search size={19} /><input autoFocus placeholder="Search files, notes, links, tags…" value={query} onChange={(event) => onQuery(event.target.value)} /><kbd>Esc</kbd></header>
        <div className="search-results">
          <p>{query ? `Results for “${query}”` : "Recently opened"}</p>
          {results.length ? results.map((object) => (
            <button key={object.id} onClick={() => onSelect(object)}>
              <span className={`result-icon type-${object.kind}`}>{objectIcon(object, 17)}</span>
              <span><strong>{object.title}</strong><small>{state.workspaces[object.workspaceId]?.name} {object.tags.length ? `· ${object.tags.join(", ")}` : ""}</small></span>
              <span className="result-kind">{kindLabel(object.kind)}</span>
              <ArrowRight size={15} />
            </button>
          )) : <div className="no-results"><Search size={25} /><strong>Nothing matched</strong><span>Try a filename, note phrase, URL, or tag.</span></div>}
        </div>
        <footer><span><kbd>↑↓</kbd> Navigate</span><span><kbd>↵</kbd> Open</span><span><Command size={12} /> Search all workspaces</span></footer>
      </section>
    </div>
  );
}

function SyncPopover({ controller, transfers, onClose, onDetails }: { controller: ReturnType<typeof useCanvasController>; transfers: Transfer[]; onClose: () => void; onDetails: () => void }) {
  const active = transfers.filter((item) => item.state === "running" || item.state === "queued");
  return (
    <aside className="sync-popover" aria-label="Synchronization status">
      <header><div className={`sync-orb sync-${controller.status}`}>{controller.status === "syncing" ? <LoaderCircle className="spin" size={17} /> : controller.status === "offline" ? <CloudOff size={17} /> : <Check size={17} />}</div><div><strong>{controller.status === "offline" ? "Working offline" : controller.status === "syncing" ? "Synchronizing" : "Everything is safe"}</strong><span>{controller.message}</span></div><button onClick={onClose}><X size={15} /></button></header>
      <div className="sync-state-list">
        <div><span className="state-icon safe"><HardDrive size={14} /></span><span><strong>Local changes saved</strong><small>{controller.localStoreKind === "indexeddb" ? "Durable offline cache" : "Temporary memory cache"}</small></span><Check size={14} /></div>
        <div><span className="state-icon cloud"><Cloud size={14} /></span><span><strong>Scatterfield metadata</strong><small>{controller.status === "offline" ? "Waiting for internet" : "Up to date"}</small></span>{controller.status === "syncing" ? <LoaderCircle className="spin" size={14} /> : <Check size={14} />}</div>
      </div>
      {active.map((transfer) => (
        <div key={transfer.id} className="sync-transfer"><UploadCloud size={15} /><span><strong>{transfer.direction === "upload" ? "Uploading file" : "Downloading file"}</strong><i><b style={{ width: `${Math.round((transfer.bytesTransferred / Math.max(1, transfer.totalBytes)) * 100)}%` }} /></i></span><small>{Math.round((transfer.bytesTransferred / Math.max(1, transfer.totalBytes)) * 100)}%</small></div>
      ))}
      <footer><button onClick={() => void controller.syncNow()}><RotateCcw size={14} /> Sync now</button><button onClick={onDetails}>Transfer details <ArrowRight size={14} /></button></footer>
    </aside>
  );
}

function CollectionView({ view, state, objects, onOpenObject, onSwitchWorkspace, onCreateWorkspace, onRestore, onSetView, onTheme, theme }: { view: Exclude<AppView, "canvas">; state: ReturnType<typeof useCanvasController>["state"]; objects: CanvasObject[]; onOpenObject: (object: CanvasObject) => void; onSwitchWorkspace: (id: string) => void; onCreateWorkspace: () => void; onRestore: (entryId: string) => void; onSetView: (view: AppView) => void; onTheme: (theme: "light" | "dark") => void; theme: "light" | "dark" }) {
  if (view === "home") {
    const workspaces = Object.values(state.workspaces).filter((workspace) => !workspace.deletedAt);
    return (
      <div className="collection-page home-page">
        <header className="page-heading"><div><span>YOUR SPATIAL WORKSPACE</span><h1>Good evening, Krishang.</h1><p>Pick up where you left off or capture something new.</p></div><button className="primary-action" onClick={onCreateWorkspace}><Plus size={16} /> New workspace</button></header>
        <section className="hero-workspace" onClick={() => onSetView("canvas")}>
          <div><span className="eyebrow"><i /> ACTIVE WORKSPACE</span><h2>{state.workspaces[state.activeWorkspaceId]?.name}</h2><p>{objects.length} objects · {Object.values(state.connections).length} connections · Synced just now</p><button>Open canvas <ArrowRight size={15} /></button></div>
          <div className="hero-mini-canvas"><span className="mini-region one" /><span className="mini-card note" /><span className="mini-card file" /><span className="mini-line" /><span className="mini-region two" /></div>
        </section>
        <div className="dashboard-grid">
          <section><div className="section-title"><h3>Recent workspaces</h3><button onClick={() => onSetView("recent")}>View all</button></div><div className="workspace-cards">{workspaces.map((workspace, index) => <button key={workspace.id} onClick={() => onSwitchWorkspace(workspace.id)}><div className={`workspace-thumb thumb-${index % 3}`}><Layers3 size={24} /></div><strong>{workspace.name}</strong><span>Updated {formatRelativeTime(workspace.updatedAt)}</span><small>{Object.values(state.objects).filter((item) => item.workspaceId === workspace.id && !item.deletedAt).length} objects</small></button>)}</div></section>
          <section className="quick-capture"><div className="section-title"><h3>Quick capture</h3></div><button onClick={() => onSetView("canvas")}><StickyNote size={18} /><span><strong>New note</strong><small>Capture an idea</small></span><ArrowRight size={15} /></button><button onClick={() => onSetView("canvas")}><UploadCloud size={18} /><span><strong>Upload a file</strong><small>Add it to your canvas</small></span><ArrowRight size={15} /></button><button onClick={() => onSetView("devices")}><Smartphone size={18} /><span><strong>Send to a device</strong><small>Keep a copy nearby</small></span><ArrowRight size={15} /></button></section>
        </div>
      </div>
    );
  }

  if (view === "settings") return <SettingsView theme={theme} onTheme={onTheme} state={state} />;
  if (view === "devices") return <DevicesView state={state} />;
  if (view === "transfers") return <TransfersView state={state} />;
  if (view === "trash") return <TrashView state={state} onRestore={onRestore} />;

  const list = view === "starred"
    ? Object.values(state.objects).filter((object) => !object.deletedAt && object.tags.includes("starred"))
    : view === "offline"
      ? Object.values(state.objects).filter((object) => !object.deletedAt && Object.values(state.deviceAvailability).some((availability) => availability.objectId === object.id && availability.actual === "available"))
      : Object.values(state.objects).filter((object) => !object.deletedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return <ObjectListView title={view === "starred" ? "Starred" : view === "offline" ? "Available offline" : "Recent"} description={view === "starred" ? "Important objects across your workspaces." : view === "offline" ? "Files kept on this device." : "Everything you touched lately."} objects={list} state={state} onOpen={onOpenObject} />;
}

function ObjectListView({ title, description, objects, state, onOpen }: { title: string; description: string; objects: CanvasObject[]; state: ReturnType<typeof useCanvasController>["state"]; onOpen: (object: CanvasObject) => void }) {
  return (
    <div className="collection-page">
      <header className="page-heading compact"><div><h1>{title}</h1><p>{description}</p></div><div className="view-switch"><button className="active"><List size={16} /></button><button><Box size={16} /></button></div></header>
      <div className="object-table"><div className="table-head"><span>Name</span><span>Type</span><span>Workspace</span><span>Modified</span><span>Availability</span><span /></div>{objects.length ? objects.map((object) => { const asset = fileAssetFor(object); return <button key={object.id} className="table-row" onClick={() => onOpen(object)}><span className="table-name"><i className={`type-${object.kind}`}>{objectIcon(object, 16)}</i><strong>{object.title}</strong></span><span>{kindLabel(object.kind)}</span><span>{state.workspaces[object.workspaceId]?.name}</span><span>{formatRelativeTime(object.updatedAt)}</span><span className="availability-text">{asset ? cloudLabel(asset) : "Everywhere"}</span><ChevronRight size={15} /></button>; }) : <div className="collection-empty"><Star size={28} /><strong>Nothing here yet</strong><span>Objects will appear here when they match this view.</span></div>}</div>
    </div>
  );
}

function DevicesView({ state }: { state: ReturnType<typeof useCanvasController>["state"] }) {
  return <div className="collection-page"><header className="page-heading compact"><div><h1>Devices</h1><p>See where your files are available and manage trusted devices.</p></div><button className="primary-action"><Plus size={16} /> Connect device</button></header><div className="device-grid">{Object.values(state.devices).map((device) => <article key={device.id}><div className="large-device-icon">{device.kind === "phone" ? <Smartphone size={28} /> : device.kind === "tablet" ? <Tablet size={28} /> : <Laptop size={28} />}</div><div className="device-status"><i className={device.online ? "online" : ""} />{device.online ? "Online" : "Offline"}</div><h3>{device.name}</h3><p>{device.platform} · {device.current ? "This device" : `Seen ${formatRelativeTime(device.lastSeenAt)}`}</p><div className="device-storage"><span><b>{formatBytes(device.localStorageUsed)}</b> of {formatBytes(device.localStorageLimit ?? 0)}</span><i><b style={{ width: `${Math.min(100, (device.localStorageUsed / Math.max(1, device.localStorageLimit ?? 1)) * 100)}%` }} /></i></div><footer><ShieldCheck size={14} /> Trusted device <button><MoreHorizontal size={16} /></button></footer></article>)}</div></div>;
}

function TransfersView({ state }: { state: ReturnType<typeof useCanvasController>["state"] }) {
  const transfers = Object.values(state.transfers).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return <div className="collection-page"><header className="page-heading compact"><div><h1>Transfers</h1><p>Uploads and downloads continue while you work.</p></div></header><div className="transfer-list">{transfers.length ? transfers.map((transfer) => { const object = state.objects[transfer.objectId]; const percentage = Math.round((transfer.bytesTransferred / Math.max(1, transfer.totalBytes)) * 100); return <article key={transfer.id}><span className={`transfer-direction ${transfer.direction}`}><UploadCloud size={18} /></span><div className="transfer-main"><strong>{object?.title ?? "File transfer"}</strong><span>{transfer.direction === "upload" ? "Uploading to cloud" : `Downloading to ${state.devices[transfer.deviceId]?.name}`}</span><i><b style={{ width: `${percentage}%` }} /></i></div><div className="transfer-meta"><strong>{transfer.state === "completed" ? "Complete" : `${percentage}%`}</strong><span>{formatBytes(transfer.bytesTransferred)} / {formatBytes(transfer.totalBytes)}</span></div><button aria-label="Pause transfer">{transfer.state === "running" ? <Pause size={16} /> : <MoreHorizontal size={16} />}</button></article>; }) : <div className="collection-empty"><ArrowDownToLine size={28} /><strong>No active transfers</strong><span>Uploads and device downloads will appear here.</span></div>}</div></div>;
}

function TrashView({ state, onRestore }: { state: ReturnType<typeof useCanvasController>["state"]; onRestore: (entryId: string) => void }) {
  const entries = Object.values(state.trash).sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  return <div className="collection-page"><header className="page-heading compact"><div><h1>Trash</h1><p>Deleted content remains recoverable for 30 days.</p></div><button className="secondary-action">Empty trash</button></header><div className="trash-list">{entries.length ? entries.map((entry) => <article key={entry.id}><span className="trash-icon"><Trash2 size={17} /></span><div><strong>{entry.title}</strong><span>{kindLabel(entry.entityKind)} · Deleted {formatRelativeTime(entry.deletedAt)}</span></div><span className="days-left">30 days remaining</span><button onClick={() => onRestore(entry.id)}><RotateCcw size={14} /> Restore</button></article>) : <div className="collection-empty"><Trash2 size={28} /><strong>Trash is empty</strong><span>Deleted objects and regions will appear here.</span></div>}</div></div>;
}

function SettingsView({ theme, onTheme, state }: { theme: "light" | "dark"; onTheme: (theme: "light" | "dark") => void; state: ReturnType<typeof useCanvasController>["state"] }) {
  return <div className="collection-page settings-page"><header className="page-heading compact"><div><h1>Settings</h1><p>Make this workspace feel and behave the way you need.</p></div></header><div className="settings-layout"><nav><button className="active"><Settings size={16} /> General</button><button><Cloud size={16} /> Sync</button><button><HardDrive size={16} /> Storage</button><button><Monitor size={16} /> Devices</button><button><ShieldCheck size={16} /> Security</button><button><Bell size={16} /> Notifications</button></nav><div className="settings-content"><section><header><h3>Appearance</h3><p>Choose the interface that works for your environment.</p></header><div className="theme-picker"><button className={theme === "light" ? "active" : ""} onClick={() => onTheme("light")}><span className="theme-preview light"><Sun size={20} /></span><strong>Light</strong><small>Calm daylight canvas</small></button><button className={theme === "dark" ? "active" : ""} onClick={() => onTheme("dark")}><span className="theme-preview dark"><Moon size={20} /></span><strong>Dark</strong><small>Low-light workspace</small></button></div></section><section><header><h3>Canvas behavior</h3><p>Navigation and visual preferences.</p></header><SettingToggle label="Subtle dot grid" description="Show a spatial reference while working" checked /><SettingToggle label="Snap to grid" description="Align objects as you move them" /><SettingToggle label="Reduced motion" description="Minimize interface animations" /></section><section><header><h3>Local storage</h3><p>Files saved for offline access on this device.</p></header><div className="storage-summary"><HardDrive size={20} /><div><strong>{formatBytes(Object.values(state.devices).find((item) => item.current)?.localStorageUsed ?? 0)} stored locally</strong><span>Your cloud copies remain safe when local files are cleared.</span></div><button>Manage</button></div></section></div></div></div>;
}

function SettingToggle({ label, description, checked = false }: { label: string; description: string; checked?: boolean }) { const [enabled, setEnabled] = useState(checked); return <button className="setting-toggle" onClick={() => setEnabled((value) => !value)}><span><strong>{label}</strong><small>{description}</small></span><i className={enabled ? "enabled" : ""}><b /></i></button>; }

function OnboardingCard({ onDismiss, onUpload }: { onDismiss: () => void; onUpload: () => void }) {
  return <aside className="onboarding-card"><button className="onboarding-close" onClick={onDismiss} aria-label="Dismiss onboarding"><X size={14} /></button><div className="onboarding-glyph"><DraftingCompass size={16} /></div><span className="onboarding-kicker">START HERE</span><h3>Put the first piece down.</h3><p>Drop a file, choose a tool, or double-click anywhere to start a note.</p><div className="onboarding-shortcuts"><span><kbd>Space</kbd> drag to move</span><span><kbd>N</kbd> quick note</span></div><footer><button onClick={onUpload}><UploadCloud size={14} /> Add a file</button><button onClick={onDismiss}>Start exploring</button></footer></aside>;
}

function EmptyCanvas({ onNote, onUpload }: { onNote: () => void; onUpload: () => void }) { return <div className="empty-canvas"><div className="empty-orbit"><Plus size={24} /></div><h2>This canvas is ready.</h2><p>Drop files, paste a link, or double-click anywhere to add a note.</p><div><button onClick={onUpload}><UploadCloud size={15} /> Add a file</button><button onClick={onNote}><StickyNote size={15} /> Create a note</button></div></div>; }

function MobileBottomNav({ active, onView, onAdd }: { active: AppView; onView: (view: AppView) => void; onAdd: () => void }) { return <nav className="mobile-bottom-nav" aria-label="Mobile navigation"><button className={active === "home" ? "active" : ""} onClick={() => onView("home")}><Home size={19} /><span>Home</span></button><button className={active === "canvas" ? "active" : ""} onClick={() => onView("canvas")}><Layers3 size={19} /><span>Canvas</span></button><button className="mobile-add" onClick={onAdd}><Plus size={22} /></button><button className={active === "transfers" ? "active" : ""} onClick={() => onView("transfers")}><ArrowDownToLine size={19} /><span>Transfers</span></button><button className={active === "settings" ? "active" : ""} onClick={() => onView("settings")}><Settings size={19} /><span>Me</span></button></nav>; }

function kindLabel(kind: CanvasObject["kind"] | "workspace" | "region" | "object"): string { return ({ note: "Note", link: "Link", image: "Image", file: "File", "device-inbox": "Device inbox", workspace: "Workspace", region: "Region", object: "Object" } as Record<string, string>)[kind] ?? kind; }
function nextZIndex(objects: CanvasObject[]): number { return objects.reduce((max, object) => Math.max(max, object.zIndex), 1) + 1; }
function snap(value: number): number { return Math.round(value / 4) * 4; }
function clamp(value: number, minimum: number, maximum: number): number { return Math.max(minimum, Math.min(maximum, value)); }
function distance(a: Point, b: Point): number { return Math.hypot(a.x - b.x, a.y - b.y); }
function fileAssetFor(object: CanvasObject): FileAsset | null { return object.kind === "file" || object.kind === "image" ? object.content.file : null; }
function formatBytes(bytes: number): string { if (!bytes) return "0 B"; const units = ["B", "KB", "MB", "GB", "TB"]; const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024))); const value = bytes / 1024 ** index; return `${value >= 10 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`; }
function saveBlob(blob: Blob, name: string): void { const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = name; anchor.rel = "noopener"; document.body.appendChild(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1500); }
function extensionOf(name: string): string { const extension = name.split(".").pop(); return extension && extension !== name ? extension.slice(0, 5).toUpperCase() : "FILE"; }
function cleanNoteText(value: string): string { return value.replace(/^#{1,6}\s+/gm, "").replace(/[-*]\s+/g, "").replace(/\n+/g, " · ").slice(0, 220); }
function normalizeUrl(value: string): string | null { try { const url = new URL(/^https?:\/\//i.test(value.trim()) ? value.trim() : `https://${value.trim()}`); return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null; } catch { return null; } }
function looksLikeUrl(value: string): boolean { const text = value.trim(); return !/\s/.test(text) && (/^https?:\/\//i.test(text) || /^[\w-]+(?:\.[\w-]+)+(?:[/:?#].*)?$/i.test(text)); }
function friendlyHost(value: string): string { try { return new URL(value).hostname.replace(/^www\./, ""); } catch { return value.slice(0, 36); } }
function formatRelativeTime(value: string): string { const time = new Date(value).getTime(); const diff = Date.now() - time; if (!Number.isFinite(time) || diff < 60_000) return "just now"; if (diff < 3_600_000) return `${Math.max(1, Math.round(diff / 60_000))}m ago`; if (diff < 86_400_000) return `${Math.round(diff / 3_600_000)}h ago`; if (diff < 604_800_000) return `${Math.round(diff / 86_400_000)}d ago`; return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" }); }
function cloudLabel(asset: FileAsset | null | undefined): string { if (!asset) return "File"; return ({ available: "Synced", uploading: "Uploading", "waiting-for-internet": "Waiting for internet", "local-only": "Local only", failed: "Upload issue", "not-applicable": "Local" } as Record<string, string>)[asset.sync.cloud.state] ?? asset.sync.cloud.state; }
function availabilityLabel(value: string): string { return ({ "cloud-only": "Cloud only", waiting: "Waiting for device", downloading: "Downloading", available: "Available locally", paused: "Paused", failed: "Needs attention", removed: "Removed locally" } as Record<string, string>)[value] ?? value; }
function categoryForFile(file: File): FileCategory { const type = file.type.toLowerCase(); const extension = extensionOf(file.name).toLowerCase(); if (type.startsWith("image/")) return "image"; if (type === "application/pdf") return "pdf"; if (type.startsWith("video/")) return "video"; if (type.startsWith("audio/")) return "audio"; if (["zip", "rar", "7z", "tar", "gz"].includes(extension)) return "archive"; if (["js", "ts", "tsx", "jsx", "py", "rs", "go", "java", "css", "html", "json"].includes(extension)) return "code"; if (type.startsWith("text/")) return "text"; return "binary"; }
function fileCategoryIcon(category?: FileCategory) { const props = { size: 31, strokeWidth: 1.7 }; if (category === "archive") return <FileArchive {...props} />; if (category === "code") return <FileCode2 {...props} />; if (category === "image") return <FileImage {...props} />; if (category === "pdf" || category === "document" || category === "text") return <FileText {...props} />; if (category === "folder") return <Folder {...props} />; return <File {...props} />; }
function objectIcon(object: CanvasObject, size: number) { if (object.kind === "note") return <StickyNote size={size} />; if (object.kind === "link") return <Link2 size={size} />; if (object.kind === "image") return <ImageIcon size={size} />; if (object.kind === "device-inbox") return <Smartphone size={size} />; return fileCategoryIcon(fileAssetFor(object)?.category); }
function cloudPreviewUrl(asset: FileAsset | null | undefined): string | undefined {
  if (
    !asset ||
    asset.referenceId.startsWith("local-") ||
    asset.sync.cloud.state !== "available" ||
    !["image", "pdf", "video", "audio", "text", "code"].includes(asset.category)
  ) {
    return undefined;
  }
  return `/api/files/${encodeURIComponent(asset.referenceId)}/preview?version=${encodeURIComponent(asset.versionId)}`;
}
function fileInlinePreview(asset: FileAsset, url: string) {
  if (asset.category === "pdf") {
    return <iframe title={`${asset.name} preview`} src={`${url}#page=1&toolbar=0&navpanes=0`} tabIndex={-1} aria-hidden="true" />;
  }
  if (asset.category === "video") {
    return <video src={url} muted playsInline preload="metadata" aria-label={`${asset.name} video preview`} />;
  }
  if (asset.category === "audio") {
    return <div className="audio-wave" aria-label={`${asset.name} audio preview`}><i /><i /><i /><i /><i /><i /><i /></div>;
  }
  if (asset.category === "text" || asset.category === "code") {
    return <iframe title={`${asset.name} text preview`} src={url} sandbox="" tabIndex={-1} aria-hidden="true" />;
  }
  return null;
}
function supportsInlinePreview(category: FileAsset["category"]): boolean {
  return ["image", "pdf", "video", "audio", "text", "code"].includes(category);
}
function searchScore(object: CanvasObject, query: string): number { const fields = [object.title, object.tags.join(" "), object.kind, object.kind === "note" ? object.content.text : "", object.kind === "link" ? object.content.url : "", fileAssetFor(object)?.name ?? ""].join(" ").toLowerCase(); if (object.title.toLowerCase() === query) return 100; if (object.title.toLowerCase().startsWith(query)) return 75; if (fields.includes(query)) return 40; return 0; }
function contentBounds(objects: CanvasObject[], regions: Region[]): Rect | null { const rects: Rect[] = [...objects.map((object) => ({ ...object.position, ...object.size })), ...regions.map((region) => region.rect)]; if (!rects.length) return null; const left = Math.min(...rects.map((rect) => rect.x)); const top = Math.min(...rects.map((rect) => rect.y)); const right = Math.max(...rects.map((rect) => rect.x + rect.width)); const bottom = Math.max(...rects.map((rect) => rect.y + rect.height)); return { x: left, y: top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) }; }

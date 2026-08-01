import { useQuery } from "@tanstack/react-query";
import { File } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { CanvasApi } from "@/api/client";
import type { CanvasSnapshot, FileMetadata } from "@/api/types";
import { useAuth } from "@/auth/auth-provider";
import { PrimaryButton } from "@/components/primary-button";
import { ErrorState, LoadingState, OfflineBanner } from "@/components/screen-state";
import { SectionHeading } from "@/components/section-heading";
import { useCanvasData } from "@/state/canvas-data-provider";
import { useTransferManager } from "@/state/transfer-provider";
import type { TransferEntry } from "@/state/transfer-store";
import { colors } from "@/theme/colors";
import { formatBytes, formatRelativeTime, transferPercent } from "@/utils/format";

export function FileDetailScreen({ id }: { id: string }) {
  const { config } = useAuth();
  const canvas = useCanvasData();
  const manager = useTransferManager();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const api = useMemo(() => (config ? new CanvasApi(config) : null), [config]);
  const fallback = useMemo(() => findCachedFile(canvas.envelope?.snapshot, id), [canvas.envelope?.snapshot, id]);
  const fileQuery = useQuery({
    queryKey: ["file", id, config?.user.id],
    enabled: Boolean(api && canvas.isOnline),
    queryFn: ({ signal }) => api!.getFile(id, signal),
    placeholderData: fallback ?? undefined,
  });
  const file = fileQuery.data ?? fallback;
  const availability = useQuery({
    queryKey: ["availability", config?.deviceId, id],
    enabled: Boolean(api && config && file && canvas.isOnline),
    queryFn: ({ signal }) => api!.getAvailability(config!.deviceId, id, signal),
  });
  const devices = useQuery({
    queryKey: ["devices", config?.baseUrl, config?.user.id],
    enabled: Boolean(api && canvas.isOnline),
    queryFn: ({ signal }) => api!.listDevices(signal),
  });
  const transfer = manager.transfers.find(
    (item) =>
      item.direction === "download" &&
      item.fileReferenceId === id &&
      (!file?.currentVersionId || item.versionId === file.currentVersionId),
  );

  if (fileQuery.isLoading && !file) return <LoadingState label="Fetching file details…" />;
  if (!file) {
    return <View style={styles.errorPage}><ErrorState message={fileQuery.error instanceof Error ? fileQuery.error.message : "This file is not available in the cached workspace."} onRetry={canvas.isOnline ? () => void fileQuery.refetch() : undefined} /></View>;
  }

  const startDownload = async () => {
    await manager.stageDownload(file);
  };

  const shareLocal = async () => {
    if (!transfer?.localUri || transfer.state !== "completed") return;
    if (!(await Sharing.isAvailableAsync())) return;
    await Sharing.shareAsync(transfer.localUri, {
      mimeType: file.mimeType ?? undefined,
      dialogTitle: file.displayName,
    });
  };

  const removeLocal = async () => {
    if (!transfer?.localUri || !api || !config) return;
    const local = new File(transfer.localUri);
    if (local.exists) local.delete();
    await api.updateAvailability(config.deviceId, file.id, {
      desiredState: "cloud_only",
      actualState: "removed",
      actualVersionId: null,
      bytesDownloaded: 0,
    });
    manager.remove(transfer.id);
    await availability.refetch();
  };

  const sendToDevice = async (deviceId: string, name: string) => {
    if (!api) return;
    await api.updateAvailability(deviceId, file.id, { desiredState: "keep_local" });
    setSentTo(name);
  };

  const percent = transfer ? transferPercent(transfer.bytesTransferred, transfer.totalBytes) : 0;
  const locallyAvailable = transfer?.state === "completed" && Boolean(transfer.localUri);

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      {!canvas.isOnline ? <OfflineBanner /> : null}
      <View style={styles.fileHero}>
        <View style={styles.fileSheet}>
          <View style={styles.fold} />
          <Text selectable style={styles.extension}>{extension(file.displayName)}</Text>
        </View>
        <View style={styles.heroCopy}>
          <Text selectable style={styles.eyebrow}>{(file.mimeType || "FILE").toUpperCase()}</Text>
          <Text selectable style={styles.title}>{file.displayName}</Text>
          <Text selectable style={styles.meta}>{formatBytes(file.size)} · updated {formatRelativeTime(file.updatedAt)}</Text>
        </View>
      </View>

      <View style={styles.statusCard}>
        <View style={styles.statusHeading}>
          <View style={[styles.statusDot, locallyAvailable ? styles.availableDot : transfer?.state === "failed" ? styles.failedDot : styles.cloudDot]} />
          <View style={styles.statusCopy}>
            <Text selectable style={styles.statusTitle}>{downloadStatus(transfer?.state, availability.data?.actualState)}</Text>
            <Text selectable style={styles.statusDetail}>{downloadDetail(transfer, file)}</Text>
          </View>
        </View>
        {transfer && ["running", "paused", "queued"].includes(transfer.state) ? (
          <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }} style={styles.track}>
            <View style={[styles.fill, { width: `${percent}%` }]} />
          </View>
        ) : null}
        {transfer?.error ? <Text selectable style={styles.transferError}>{transfer.error}</Text> : null}
        {locallyAvailable ? (
          <View style={styles.actionRow}>
            <View style={styles.actionGrow}><PrimaryButton label="Open or share" onPress={shareLocal} /></View>
            <Pressable accessibilityRole="button" onPress={() => void removeLocal()} style={styles.removeButton}><Text selectable style={styles.removeText}>Remove copy</Text></Pressable>
          </View>
        ) : transfer?.state === "running" || transfer?.state === "hashing" ? (
          <PrimaryButton label="Pause download" variant="secondary" onPress={() => void manager.cancel(transfer.id)} />
        ) : transfer && ["paused", "failed", "queued"].includes(transfer.state) ? (
          <PrimaryButton label={canvas.isOnline ? "Resume download" : "Waiting for internet"} disabled={!canvas.isOnline} onPress={() => void manager.retry(transfer.id)} />
        ) : (
          <PrimaryButton label={canvas.isOnline ? "Keep on this device" : "Queue for download"} onPress={startDownload} />
        )}
      </View>

      <View style={styles.section}>
        <SectionHeading title="File facts" />
        <View style={styles.facts}>
          <Fact label="Type" value={file.mimeType || "Unknown"} />
          <Fact label="Size" value={formatBytes(file.size)} />
          <Fact label="Cloud status" value={file.status} />
          <Fact label="Version" value={file.currentVersionId ? shortId(file.currentVersionId) : "No version"} />
          <Fact label="SHA-256" value={file.contentHash ? `${file.contentHash.slice(0, 12)}…` : "Not available"} />
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeading title="Send to a device" detail="Cloud-backed" />
        <View style={styles.deviceGroup}>
          {(devices.data ?? [])
            .filter((device) => device.id !== config?.deviceId)
            .map((device, index) => (
              <View key={device.id}>
                {index ? <View style={styles.divider} /> : null}
                <Pressable accessibilityRole="button" onPress={() => void sendToDevice(device.id, device.name)} style={({ pressed }) => [styles.deviceRow, pressed && styles.pressed]}>
                  <View style={[styles.deviceDot, device.status === "online" && styles.deviceOnline]} />
                  <View style={styles.deviceCopy}>
                    <Text selectable style={styles.deviceName}>{device.name}</Text>
                    <Text selectable style={styles.deviceMeta}>{device.status} · last seen {formatRelativeTime(device.lastActiveAt)}</Text>
                  </View>
                  <Text selectable style={styles.sendLabel}>{sentTo === device.name ? "Requested" : "Send"}</Text>
                </Pressable>
              </View>
            ))}
          {!devices.data?.some((device) => device.id !== config?.deviceId) ? (
            <Text selectable style={styles.noDevices}>No other registered devices are available.</Text>
          ) : null}
        </View>
      </View>
    </ScrollView>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.factRow}>
      <Text selectable style={styles.factLabel}>{label}</Text>
      <Text selectable numberOfLines={1} style={styles.factValue}>{value}</Text>
    </View>
  );
}

function findCachedFile(snapshot: CanvasSnapshot | undefined, id: string): FileMetadata | null {
  if (!snapshot) return null;
  for (const object of Object.values(snapshot.objects)) {
    const asset = object.content.file;
    if (!asset || asset.referenceId !== id) continue;
    return {
      id: asset.referenceId,
      workspaceId: object.workspaceId,
      displayName: asset.name,
      status: asset.sync ? "available" : "unknown",
      currentVersionId: asset.versionId,
      contentHash: asset.contentHash ?? null,
      size: asset.size,
      mimeType: asset.mimeType,
      createdByDeviceId: null,
      versionCreatedAt: Date.parse(object.updatedAt),
      createdAt: Date.parse(object.createdAt),
      updatedAt: Date.parse(object.updatedAt),
      deletedAt: object.deletedAt ? Date.parse(object.deletedAt) : null,
      downloadUrl: `/api/files/${encodeURIComponent(asset.referenceId)}`,
    };
  }
  return null;
}

function downloadStatus(transferState?: string, actualState?: string) {
  if (transferState === "completed") return "Available on this device";
  if (transferState === "running") return "Downloading";
  if (transferState === "paused") return "Download paused";
  if (transferState === "queued") return "Queued safely";
  if (transferState === "failed") return "Download needs attention";
  if (actualState === "available") return "Reported available on this device";
  return "Cloud only";
}

function downloadDetail(transfer: TransferEntry | undefined, file: FileMetadata) {
  if (transfer?.state === "completed") return `Hash verified · ${formatBytes(transfer.totalBytes)}`;
  if (transfer) return `${formatBytes(transfer.bytesTransferred)} of ${formatBytes(transfer.totalBytes)}`;
  return `${formatBytes(file.size)} will download only when requested.`;
}

function extension(name: string) {
  const value = name.split(".").pop();
  return value && value !== name ? value.slice(0, 5).toUpperCase() : "FILE";
}

function shortId(value: string) {
  return value.length > 14 ? `${value.slice(0, 7)}…${value.slice(-5)}` : value;
}

const styles = StyleSheet.create({
  content: { gap: 25, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 46, maxWidth: 720, width: "100%", alignSelf: "center" },
  errorPage: { flex: 1, padding: 18, backgroundColor: colors.background },
  fileHero: { flexDirection: "row", alignItems: "center", gap: 18, paddingVertical: 8 },
  fileSheet: { width: 78, height: 98, alignItems: "center", justifyContent: "flex-end", paddingBottom: 14, borderRadius: 10, borderCurve: "continuous", backgroundColor: colors.paper, borderWidth: 1.5, borderColor: colors.ink, transform: [{ rotate: "-3deg" }], boxShadow: "0 6px 12px rgba(30,32,38,0.10)" },
  fold: { position: "absolute", top: -1, right: -1, width: 24, height: 24, backgroundColor: colors.secondaryBackground, borderLeftWidth: 1.5, borderBottomWidth: 1.5, borderColor: colors.ink },
  extension: { color: colors.ink, fontSize: 12, fontWeight: "900", letterSpacing: 0.8 },
  heroCopy: { flex: 1, gap: 5 },
  eyebrow: { color: colors.coral, fontSize: 10, fontWeight: "900", letterSpacing: 1.15 },
  title: { color: colors.label, fontSize: 25, lineHeight: 29, fontWeight: "900", letterSpacing: -0.7 },
  meta: { color: colors.secondaryLabel, fontSize: 12, lineHeight: 17 },
  statusCard: { gap: 13, padding: 16, borderRadius: 19, borderCurve: "continuous", backgroundColor: colors.elevatedBackground, borderWidth: 1, borderColor: colors.separator },
  statusHeading: { flexDirection: "row", alignItems: "center", gap: 11 },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  availableDot: { backgroundColor: colors.green },
  failedDot: { backgroundColor: colors.red },
  cloudDot: { backgroundColor: colors.accent },
  statusCopy: { flex: 1, gap: 2 },
  statusTitle: { color: colors.label, fontSize: 15, fontWeight: "800" },
  statusDetail: { color: colors.secondaryLabel, fontSize: 12 },
  track: { height: 6, borderRadius: 999, backgroundColor: colors.secondaryBackground, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 999, backgroundColor: colors.accent },
  transferError: { color: colors.red, fontSize: 12, lineHeight: 17 },
  actionRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  actionGrow: { flex: 1 },
  removeButton: { minHeight: 46, justifyContent: "center", paddingHorizontal: 10 },
  removeText: { color: colors.red, fontSize: 13, fontWeight: "700" },
  section: { gap: 11 },
  facts: { overflow: "hidden", borderRadius: 17, borderCurve: "continuous", backgroundColor: colors.elevatedBackground, borderWidth: 1, borderColor: colors.separator },
  factRow: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 15, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
  factLabel: { color: colors.secondaryLabel, fontSize: 13, width: 92 },
  factValue: { flex: 1, color: colors.label, fontSize: 13, fontWeight: "600", textAlign: "right" },
  deviceGroup: { overflow: "hidden", borderRadius: 17, borderCurve: "continuous", backgroundColor: colors.elevatedBackground, borderWidth: 1, borderColor: colors.separator },
  deviceRow: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 11, paddingHorizontal: 15, paddingVertical: 9 },
  deviceDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.tertiaryLabel },
  deviceOnline: { backgroundColor: colors.green },
  deviceCopy: { flex: 1, gap: 2 },
  deviceName: { color: colors.label, fontSize: 14, fontWeight: "700" },
  deviceMeta: { color: colors.secondaryLabel, fontSize: 11 },
  sendLabel: { color: colors.blue, fontSize: 13, fontWeight: "700" },
  noDevices: { color: colors.secondaryLabel, fontSize: 13, padding: 16 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.separator, marginLeft: 35 },
  pressed: { opacity: 0.55 },
});

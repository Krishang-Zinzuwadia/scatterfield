import { Pressable, StyleSheet, Text, View } from "react-native";

import type { TransferEntry } from "@/state/transfer-store";
import { colors } from "@/theme/colors";
import { formatBytes, transferPercent } from "@/utils/format";

export function TransferRow({
  transfer,
  onRetry,
  onCancel,
  onRemove,
}: {
  transfer: TransferEntry;
  onRetry: () => void;
  onCancel: () => void;
  onRemove: () => void;
}) {
  const percent = transferPercent(transfer.bytesTransferred, transfer.totalBytes);
  const active = transfer.state === "running" || transfer.state === "hashing";
  const retryable = transfer.state === "failed" || transfer.state === "paused" || transfer.state === "queued";
  return (
    <View style={styles.card}>
      <View style={styles.heading}>
        <View style={[styles.directionMark, transfer.direction === "upload" ? styles.upload : styles.download]}>
          <Text selectable style={styles.directionGlyph}>{transfer.direction === "upload" ? "↑" : "↓"}</Text>
        </View>
        <View style={styles.copy}>
          <Text selectable numberOfLines={1} style={styles.name}>{transfer.displayName}</Text>
          <Text selectable style={styles.status}>{statusText(transfer, percent)}</Text>
        </View>
      </View>
      {(active || transfer.state === "paused" || transfer.state === "queued") && transfer.totalBytes > 0 ? (
        <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }} style={styles.track}>
          <View style={[styles.fill, { width: `${percent}%` }]} />
        </View>
      ) : null}
      {transfer.error ? <Text selectable style={styles.error}>{transfer.error}</Text> : null}
      <View style={styles.actions}>
        {retryable ? <Action label={transfer.state === "queued" ? "Start now" : "Retry"} onPress={onRetry} /> : null}
        {active ? <Action label="Pause" onPress={onCancel} /> : null}
        {!active ? <Action label="Remove" onPress={onRemove} muted /> : null}
      </View>
    </View>
  );
}

function Action({ label, onPress, muted = false }: { label: string; onPress: () => void; muted?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
      <Text selectable style={[styles.actionText, muted && styles.muted]}>{label}</Text>
    </Pressable>
  );
}

function statusText(transfer: TransferEntry, percent: number): string {
  if (transfer.state === "hashing") return "Checking file integrity before upload";
  if (transfer.state === "running") {
    return `${transfer.direction === "upload" ? "Uploading" : "Downloading"} · ${percent}% · ${formatBytes(transfer.bytesTransferred)} of ${formatBytes(transfer.totalBytes)}`;
  }
  if (transfer.state === "completed") return `Complete · ${formatBytes(transfer.totalBytes)}`;
  if (transfer.state === "queued") return "Queued safely on this device";
  if (transfer.state === "paused") return `Paused at ${percent}%`;
  if (transfer.state === "cancelled") return "Cancelled";
  return "Needs attention";
}

const styles = StyleSheet.create({
  card: { gap: 12, padding: 16, borderRadius: 17, borderCurve: "continuous", backgroundColor: colors.elevatedBackground, borderWidth: 1, borderColor: colors.separator },
  heading: { flexDirection: "row", gap: 12, alignItems: "center" },
  directionMark: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 13, borderCurve: "continuous" },
  upload: { backgroundColor: colors.accentSoft },
  download: { backgroundColor: colors.mint },
  directionGlyph: { color: colors.ink, fontSize: 22, fontWeight: "800" },
  copy: { flex: 1, gap: 3 },
  name: { color: colors.label, fontSize: 15, fontWeight: "700" },
  status: { color: colors.secondaryLabel, fontSize: 12, lineHeight: 17 },
  track: { height: 5, borderRadius: 999, backgroundColor: colors.secondaryBackground, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 999, backgroundColor: colors.accent },
  error: { color: colors.red, fontSize: 12, lineHeight: 17 },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 4 },
  action: { minHeight: 38, justifyContent: "center", paddingHorizontal: 11 },
  actionText: { color: colors.blue, fontSize: 14, fontWeight: "700" },
  muted: { color: colors.secondaryLabel },
  pressed: { opacity: 0.55 },
});

import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/theme/colors";

export function OfflineBanner({ pendingCount = 0 }: { pendingCount?: number }) {
  return (
    <View accessibilityRole="alert" style={styles.offlineBanner}>
      <View style={styles.offlineDot} />
      <Text selectable style={styles.offlineText}>
        Offline{pendingCount ? ` · ${pendingCount} capture${pendingCount === 1 ? "" : "s"} waiting` : " · cached work is available"}
      </Text>
    </View>
  );
}

export function LoadingState({ label = "Opening your workspace…" }: { label?: string }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.accent} />
      <Text selectable style={styles.secondaryText}>{label}</Text>
    </View>
  );
}

export function EmptyState({
  eyebrow,
  title,
  message,
  actionLabel,
  onAction,
}: {
  eyebrow?: string;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.empty}>
      {eyebrow ? <Text selectable style={styles.eyebrow}>{eyebrow}</Text> : null}
      <View style={styles.emptySketch}>
        <View style={[styles.sketchCard, styles.sketchBack]} />
        <View style={[styles.sketchCard, styles.sketchFront]} />
      </View>
      <Text selectable style={styles.emptyTitle}>{title}</Text>
      <Text selectable style={styles.emptyMessage}>{message}</Text>
      {actionLabel && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} style={styles.textButton}>
          <Text selectable style={styles.textButtonLabel}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View accessibilityRole="alert" style={styles.errorCard}>
      <Text selectable style={styles.errorTitle}>Couldn’t refresh</Text>
      <Text selectable style={styles.errorMessage}>{message}</Text>
      {onRetry ? (
        <Pressable accessibilityRole="button" onPress={onRetry} style={styles.textButton}>
          <Text selectable style={styles.textButtonLabel}>Try again</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  offlineBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 13,
    borderCurve: "continuous",
    backgroundColor: "#fff3dc",
    borderColor: "#efd5a2",
    borderWidth: 1,
  },
  offlineDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.orange },
  offlineText: { color: "#74501d", fontSize: 13, fontWeight: "600", flexShrink: 1 },
  center: { flex: 1, minHeight: 260, alignItems: "center", justifyContent: "center", gap: 14 },
  secondaryText: { color: colors.secondaryLabel, fontSize: 15 },
  empty: { minHeight: 300, alignItems: "center", justifyContent: "center", gap: 10, padding: 28 },
  eyebrow: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.2,
    textTransform: "uppercase",
  },
  emptySketch: { width: 90, height: 70, marginBottom: 6 },
  sketchCard: {
    position: "absolute",
    width: 62,
    height: 48,
    borderRadius: 8,
    borderCurve: "continuous",
    borderWidth: 1.5,
    borderColor: colors.ink,
  },
  sketchBack: { left: 8, top: 7, backgroundColor: colors.mint, transform: [{ rotate: "-7deg" }] },
  sketchFront: { right: 6, bottom: 2, backgroundColor: colors.paper, transform: [{ rotate: "5deg" }] },
  emptyTitle: { color: colors.label, fontSize: 21, fontWeight: "800", letterSpacing: -0.45, textAlign: "center" },
  emptyMessage: { color: colors.secondaryLabel, fontSize: 15, lineHeight: 21, textAlign: "center", maxWidth: 330 },
  textButton: { minHeight: 42, justifyContent: "center", paddingHorizontal: 12 },
  textButtonLabel: { color: colors.blue, fontSize: 15, fontWeight: "700" },
  errorCard: {
    gap: 7,
    padding: 16,
    borderRadius: 16,
    borderCurve: "continuous",
    backgroundColor: "#fff0ef",
    borderColor: "#efc4c0",
    borderWidth: 1,
  },
  errorTitle: { color: "#8a2824", fontSize: 16, fontWeight: "800" },
  errorMessage: { color: "#783a36", fontSize: 14, lineHeight: 20 },
});


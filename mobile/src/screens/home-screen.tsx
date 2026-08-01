import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View, useColorScheme } from "react-native";

import { ErrorState, LoadingState, OfflineBanner } from "@/components/screen-state";
import { SectionHeading } from "@/components/section-heading";
import { WorkspaceCard } from "@/components/workspace-card";
import { useAuth } from "@/auth/auth-provider";
import { useCanvasData } from "@/state/canvas-data-provider";
import { useTransferManager } from "@/state/transfer-provider";
import { colors } from "@/theme/colors";

export function HomeScreen() {
  useColorScheme();
  const { config } = useAuth();
  const data = useCanvasData();
  const { transfers } = useTransferManager();
  const snapshot = data.envelope?.snapshot;
  const workspaces = snapshot
    ? Object.values(snapshot.workspaces)
        .filter((workspace) => !workspace.deletedAt)
        .sort((left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime())
    : [];
  const activeTransfers = transfers.filter((transfer) => transfer.state === "running" || transfer.state === "hashing" || transfer.state === "queued");
  const offlineFiles = transfers.filter((transfer) => transfer.direction === "download" && transfer.state === "completed");

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      {!data.isOnline ? <OfflineBanner pendingCount={data.pendingCaptureCount} /> : null}
      <View style={styles.greetingRow}>
        <View style={styles.greetingCopy}>
          <Text selectable style={styles.eyebrow}>{greeting().toUpperCase()}</Text>
          <Text selectable style={styles.greeting}>{firstName(config?.user.displayName)}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Search all workspaces" onPress={() => router.push("/search")} style={({ pressed }) => [styles.searchButton, pressed && styles.pressed]}>
          <Text selectable style={styles.searchGlyph}>⌕</Text>
        </Pressable>
      </View>

      {data.isLoading && !snapshot ? <LoadingState /> : null}
      {data.error && !snapshot ? <ErrorState message={data.error.message} onRetry={() => void data.refresh()} /> : null}
      {data.error && snapshot ? <ErrorState message={`${data.error.message} Showing the last safe copy.`} onRetry={() => void data.refresh()} /> : null}
      {data.syncError ? <ErrorState message={data.syncError} onRetry={() => void data.flushPending()} /> : null}

      {snapshot ? (
        <>
          <View style={styles.section}>
            <SectionHeading title="Recent canvases" detail={`${workspaces.length} total`} />
            {workspaces.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.workspaceRail}>
                {workspaces.slice(0, 8).map((workspace, index) => (
                  <View key={workspace.id} style={{ transform: [{ rotate: `${index % 2 ? 0.45 : -0.35}deg` }] }}>
                    <WorkspaceCard
                      workspace={workspace}
                      objects={Object.values(snapshot.objects).filter((object) => object.workspaceId === workspace.id)}
                    />
                  </View>
                ))}
              </ScrollView>
            ) : (
              <View style={styles.inlineEmpty}>
                <Text selectable style={styles.inlineEmptyTitle}>No canvas yet</Text>
                <Text selectable style={styles.inlineEmptyBody}>Create the first workspace on web or desktop, then pull to refresh here.</Text>
              </View>
            )}
          </View>

          <View style={styles.section}>
            <SectionHeading title="Catch it before it goes" detail="Quick capture" />
            <View style={styles.captureGrid}>
              <QuickAction label="Note" detail="a passing thought" tint="#fff2b8" onPress={() => router.push({ pathname: "/capture", params: { mode: "note" } })} />
              <QuickAction label="Link" detail="save it with context" tint={colors.accentSoft} onPress={() => router.push({ pathname: "/capture", params: { mode: "link" } })} />
              <QuickAction label="File" detail="from this device" tint={colors.mint} onPress={() => router.push({ pathname: "/capture", params: { mode: "file" } })} />
            </View>
          </View>

          <Pressable accessibilityRole="button" onPress={() => router.push("/(tabs)/(transfers)")} style={({ pressed }) => [styles.transferStrip, pressed && styles.pressed]}>
            <View style={styles.transferMark}><Text selectable style={styles.transferGlyph}>⇅</Text></View>
            <View style={styles.transferCopy}>
              <Text selectable style={styles.transferTitle}>Transfers</Text>
              <Text selectable style={styles.transferDetail}>
                {activeTransfers.length
                  ? `${activeTransfers.length} moving or waiting`
                  : offlineFiles.length
                    ? `${offlineFiles.length} file${offlineFiles.length === 1 ? "" : "s"} stored on this device`
                    : "Nothing moving right now"}
              </Text>
            </View>
            <Text selectable style={styles.chevron}>›</Text>
          </Pressable>

          {data.pendingCaptureCount ? (
            <View style={styles.pendingNote}>
              <Text selectable style={styles.pendingNumber}>{data.pendingCaptureCount}</Text>
              <Text selectable style={styles.pendingText}>capture{data.pendingCaptureCount === 1 ? " is" : "s are"} safe on this phone and waiting to sync.</Text>
            </View>
          ) : null}
        </>
      ) : null}
    </ScrollView>
  );
}

function QuickAction({ label, detail, tint, onPress }: { label: string; detail: string; tint: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.quickAction, { backgroundColor: tint }, pressed && styles.pressed]}>
      <Text selectable style={styles.quickPlus}>＋</Text>
      <Text selectable style={styles.quickLabel}>{label}</Text>
      <Text selectable numberOfLines={1} style={styles.quickDetail}>{detail}</Text>
    </Pressable>
  );
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function firstName(value?: string) {
  if (!value) return "Your pocket canvas";
  if (value === "Local preview") return "Your pocket canvas";
  return value.trim().split(/\s+/)[0] || "Your pocket canvas";
}

const styles = StyleSheet.create({
  content: { gap: 28, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 42, maxWidth: 820, width: "100%", alignSelf: "center" },
  greetingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 14 },
  greetingCopy: { gap: 2 },
  eyebrow: { color: colors.coral, fontSize: 11, fontWeight: "900", letterSpacing: 1.35 },
  greeting: { color: colors.label, fontSize: 31, fontWeight: "900", letterSpacing: -1 },
  searchButton: { width: 46, height: 46, borderRadius: 16, borderCurve: "continuous", alignItems: "center", justifyContent: "center", backgroundColor: colors.elevatedBackground, borderWidth: 1, borderColor: colors.separator, boxShadow: "0 3px 10px rgba(30,32,38,0.08)" },
  searchGlyph: { color: colors.label, fontSize: 28, fontWeight: "500", transform: [{ rotate: "-18deg" }] },
  section: { gap: 14 },
  workspaceRail: { gap: 14, paddingHorizontal: 1, paddingVertical: 5, paddingRight: 18 },
  inlineEmpty: { gap: 5, padding: 18, borderRadius: 17, borderCurve: "continuous", backgroundColor: colors.secondaryBackground, borderStyle: "dashed", borderWidth: 1, borderColor: colors.separator },
  inlineEmptyTitle: { color: colors.label, fontSize: 16, fontWeight: "800" },
  inlineEmptyBody: { color: colors.secondaryLabel, fontSize: 13, lineHeight: 19 },
  captureGrid: { flexDirection: "row", gap: 9 },
  quickAction: { flex: 1, minHeight: 122, justifyContent: "flex-end", gap: 2, padding: 12, borderRadius: 16, borderCurve: "continuous", borderWidth: 1, borderColor: "rgba(47,49,55,0.16)" },
  quickPlus: { position: "absolute", top: 9, right: 10, color: colors.ink, fontSize: 22, fontWeight: "500" },
  quickLabel: { color: colors.ink, fontSize: 16, fontWeight: "900", letterSpacing: -0.3 },
  quickDetail: { color: "#60636a", fontSize: 10, fontWeight: "600" },
  transferStrip: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 18, borderCurve: "continuous", backgroundColor: colors.elevatedBackground, borderWidth: 1, borderColor: colors.separator },
  transferMark: { width: 43, height: 43, alignItems: "center", justifyContent: "center", borderRadius: 13, borderCurve: "continuous", backgroundColor: colors.accentSoft },
  transferGlyph: { color: colors.accent, fontSize: 21, fontWeight: "900" },
  transferCopy: { flex: 1, gap: 2 },
  transferTitle: { color: colors.label, fontSize: 15, fontWeight: "800" },
  transferDetail: { color: colors.secondaryLabel, fontSize: 12 },
  chevron: { color: colors.tertiaryLabel, fontSize: 26 },
  pendingNote: { flexDirection: "row", alignItems: "center", gap: 11, paddingHorizontal: 4 },
  pendingNumber: { color: colors.coral, fontSize: 22, fontWeight: "900", fontVariant: ["tabular-nums"] },
  pendingText: { color: colors.secondaryLabel, flex: 1, fontSize: 13, lineHeight: 18 },
  pressed: { opacity: 0.7, transform: [{ scale: 0.985 }] },
});


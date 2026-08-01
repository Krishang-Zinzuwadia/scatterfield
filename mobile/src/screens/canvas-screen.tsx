import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import type { CanvasObject } from "@/api/types";
import { ObjectRow } from "@/components/object-row";
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from "@/components/screen-state";
import { SpatialCanvas } from "@/components/spatial-canvas";
import { useCanvasData } from "@/state/canvas-data-provider";
import { colors } from "@/theme/colors";

export function CanvasScreen({ workspaceId }: { workspaceId?: string }) {
  const data = useCanvasData();
  const snapshot = data.envelope?.snapshot;
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState(workspaceId ?? snapshot?.activeWorkspaceId ?? "");
  const [mode, setMode] = useState<"canvas" | "list">("canvas");

  useEffect(() => {
    if (workspaceId) setSelectedWorkspaceId(workspaceId);
    else if (!selectedWorkspaceId && snapshot?.activeWorkspaceId) setSelectedWorkspaceId(snapshot.activeWorkspaceId);
  }, [selectedWorkspaceId, snapshot?.activeWorkspaceId, workspaceId]);

  const workspaces = useMemo(
    () => (snapshot ? Object.values(snapshot.workspaces).filter((workspace) => !workspace.deletedAt) : []),
    [snapshot],
  );
  const workspace = snapshot?.workspaces[selectedWorkspaceId] ?? workspaces[0];
  const objects = useMemo(
    () =>
      snapshot && workspace
        ? Object.values(snapshot.objects)
            .filter((object) => object.workspaceId === workspace.id && !object.deletedAt)
            .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
        : [],
    [snapshot, workspace],
  );

  if (data.isLoading && !snapshot) return <LoadingState label="Opening the canvas…" />;
  if (data.error && !snapshot) return <View style={styles.padded}><ErrorState message={data.error.message} onRetry={() => void data.refresh()} /></View>;
  if (!snapshot || !workspace) {
    return <EmptyState eyebrow="CANVAS" title="Nothing to open yet" message="Create a workspace on web or desktop. It will appear here after sync." actionLabel="Refresh" onAction={() => void data.refresh()} />;
  }

  return (
    <View style={styles.root}>
      <View style={styles.headerControls}>
        {!data.isOnline ? <OfflineBanner pendingCount={data.pendingCaptureCount} /> : null}
        {workspaces.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.workspaceChips}>
            {workspaces.map((item) => (
              <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: item.id === workspace.id }} onPress={() => setSelectedWorkspaceId(item.id)} style={[styles.chip, item.id === workspace.id && styles.chipSelected]}>
                <Text selectable style={[styles.chipText, item.id === workspace.id && styles.chipTextSelected]}>{item.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        <View style={styles.modeRow}>
          <View style={styles.segmented}>
            <ModeButton label="Canvas" selected={mode === "canvas"} onPress={() => setMode("canvas")} />
            <ModeButton label="List" selected={mode === "list"} onPress={() => setMode("list")} />
          </View>
          <Pressable accessibilityRole="button" onPress={() => router.push("/search")} style={styles.searchAction}>
            <Text selectable style={styles.searchText}>Search</Text>
          </Pressable>
        </View>
      </View>

      {mode === "canvas" ? (
        objects.length ? <SpatialCanvas snapshot={snapshot} workspaceId={workspace.id} /> : <EmptyCanvas workspaceId={workspace.id} />
      ) : (
        <FlatList
          contentInsetAdjustmentBehavior="automatic"
          data={objects}
          keyExtractor={(item) => item.id}
          contentContainerStyle={objects.length ? styles.list : styles.emptyList}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item }) => <ObjectRow object={item} onPress={() => openObject(item, workspace.id)} />}
          ListEmptyComponent={<EmptyCanvas workspaceId={workspace.id} />}
        />
      )}
    </View>
  );
}

function ModeButton({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.modeButton, selected && styles.modeSelected]}>
      <Text selectable style={[styles.modeText, selected && styles.modeTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function EmptyCanvas({ workspaceId }: { workspaceId: string }) {
  return (
    <EmptyState
      eyebrow="EMPTY SPACE"
      title="A quiet canvas"
      message="Capture a note, link, or file here. It will land near the center and sync when you’re online."
      actionLabel="Add something"
      onAction={() => router.push({ pathname: "/capture", params: { workspaceId } })}
    />
  );
}

function openObject(object: CanvasObject, workspaceId: string) {
  if (object.content.file?.referenceId) {
    router.push({ pathname: "/files/[id]", params: { id: object.content.file.referenceId } });
  } else {
    router.push({ pathname: "/workspace/[id]", params: { id: workspaceId, selected: object.id } });
  }
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  padded: { flex: 1, padding: 18, backgroundColor: colors.background },
  headerControls: { gap: 9, paddingHorizontal: 12, paddingTop: 7, paddingBottom: 9, backgroundColor: colors.background, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
  workspaceChips: { gap: 7, paddingHorizontal: 1 },
  chip: { minHeight: 34, justifyContent: "center", paddingHorizontal: 13, borderRadius: 999, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.elevatedBackground },
  chipSelected: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  chipText: { color: colors.secondaryLabel, fontSize: 13, fontWeight: "600" },
  chipTextSelected: { color: colors.accent, fontWeight: "800" },
  modeRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  segmented: { flexDirection: "row", gap: 3, padding: 3, borderRadius: 11, borderCurve: "continuous", backgroundColor: colors.secondaryBackground },
  modeButton: { minHeight: 32, justifyContent: "center", paddingHorizontal: 13, borderRadius: 8, borderCurve: "continuous" },
  modeSelected: { backgroundColor: colors.elevatedBackground, boxShadow: "0 1px 4px rgba(30,32,38,0.10)" },
  modeText: { color: colors.secondaryLabel, fontSize: 12, fontWeight: "700" },
  modeTextSelected: { color: colors.label },
  searchAction: { minHeight: 38, justifyContent: "center", paddingHorizontal: 10 },
  searchText: { color: colors.blue, fontSize: 14, fontWeight: "700" },
  list: { paddingHorizontal: 18, paddingVertical: 10, paddingBottom: 36 },
  emptyList: { flexGrow: 1 },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.separator, marginLeft: 56 },
});

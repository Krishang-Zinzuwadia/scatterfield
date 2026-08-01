import { Link } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { CanvasObject, Workspace } from "@/api/types";
import { colors } from "@/theme/colors";
import { formatRelativeTime } from "@/utils/format";

export function WorkspaceCard({ workspace, objects }: { workspace: Workspace; objects: CanvasObject[] }) {
  const visible = objects.filter((object) => !object.deletedAt).slice(0, 5);
  return (
    <Link href={{ pathname: "/workspace/[id]", params: { id: workspace.id } }} asChild>
      <Pressable accessibilityRole="button" style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
        <View style={styles.preview}>
          <View style={styles.gridDotLayer} pointerEvents="none">
            {Array.from({ length: 32 }, (_, index) => (
              <View key={index} style={styles.gridDot} />
            ))}
          </View>
          {visible.map((object, index) => (
            <View
              key={object.id}
              style={[
                styles.miniObject,
                object.kind === "note" ? styles.miniNote : object.kind === "link" ? styles.miniLink : styles.miniFile,
                {
                  left: 15 + ((index * 43) % 125),
                  top: 13 + ((index * 29) % 65),
                  transform: [{ rotate: `${index % 2 === 0 ? -2 : 2}deg` }],
                },
              ]}
            />
          ))}
          {visible.length === 0 ? <Text selectable style={styles.blankLabel}>empty canvas</Text> : null}
        </View>
        <View style={styles.copy}>
          <Text selectable numberOfLines={1} style={styles.name}>{workspace.name}</Text>
          <Text selectable style={styles.meta}>
            {objects.length} object{objects.length === 1 ? "" : "s"} · {formatRelativeTime(workspace.updatedAt)}
          </Text>
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 220,
    gap: 11,
    padding: 10,
    borderRadius: 18,
    borderCurve: "continuous",
    borderWidth: 1.25,
    borderColor: colors.separator,
    backgroundColor: colors.elevatedBackground,
    boxShadow: "0 5px 16px rgba(26, 28, 33, 0.08)",
  },
  pressed: { opacity: 0.78, transform: [{ scale: 0.985 }] },
  preview: {
    height: 112,
    overflow: "hidden",
    borderRadius: 12,
    borderCurve: "continuous",
    backgroundColor: colors.canvas,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.separator,
  },
  gridDotLayer: { position: "absolute", inset: 0, flexDirection: "row", flexWrap: "wrap", gap: 22, padding: 9 },
  gridDot: { width: 2, height: 2, borderRadius: 1, backgroundColor: colors.canvasDot },
  miniObject: { position: "absolute", width: 48, height: 28, borderRadius: 4, borderCurve: "continuous", borderWidth: 1, borderColor: "#85858d" },
  miniNote: { backgroundColor: "#fff2b8" },
  miniLink: { backgroundColor: colors.accentSoft },
  miniFile: { backgroundColor: "#ffffff" },
  blankLabel: { position: "absolute", alignSelf: "center", top: 46, color: colors.tertiaryLabel, fontSize: 12, fontWeight: "600" },
  copy: { gap: 3, paddingHorizontal: 3, paddingBottom: 3 },
  name: { color: colors.label, fontSize: 16, fontWeight: "800", letterSpacing: -0.25 },
  meta: { color: colors.secondaryLabel, fontSize: 12, fontWeight: "500" },
});


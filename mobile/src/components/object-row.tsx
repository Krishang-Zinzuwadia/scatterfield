import { Pressable, StyleSheet, Text, View } from "react-native";

import type { CanvasObject } from "@/api/types";
import { colors } from "@/theme/colors";
import { formatBytes } from "@/utils/format";

export function ObjectRow({ object, onPress }: { object: CanvasObject; onPress: () => void }) {
  const detail =
    object.kind === "note"
      ? object.content.text
      : object.kind === "link"
        ? object.content.url
        : object.content.file
          ? `${object.content.file.category.toUpperCase()} · ${formatBytes(object.content.file.size)}`
          : object.kind;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${object.title}, ${object.kind}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={[styles.mark, markStyle(object.kind)]}>
        <Text selectable style={styles.markText}>{object.kind.slice(0, 1).toUpperCase()}</Text>
      </View>
      <View style={styles.copy}>
        <Text selectable numberOfLines={1} style={styles.title}>{object.title}</Text>
        <Text selectable numberOfLines={1} style={styles.detail}>{detail || "No preview"}</Text>
      </View>
      <Text selectable style={styles.chevron}>›</Text>
    </Pressable>
  );
}

function markStyle(kind: CanvasObject["kind"]) {
  if (kind === "note") return { backgroundColor: "#fff2b8" };
  if (kind === "link") return { backgroundColor: colors.accentSoft };
  if (kind === "image") return { backgroundColor: colors.mint };
  return { backgroundColor: colors.secondaryBackground };
}

const styles = StyleSheet.create({
  row: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9 },
  pressed: { opacity: 0.62 },
  mark: { width: 44, height: 44, borderRadius: 12, borderCurve: "continuous", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.separator },
  markText: { color: colors.ink, fontSize: 15, fontWeight: "900" },
  copy: { flex: 1, gap: 3 },
  title: { color: colors.label, fontSize: 15, fontWeight: "700" },
  detail: { color: colors.secondaryLabel, fontSize: 13 },
  chevron: { color: colors.tertiaryLabel, fontSize: 27, fontWeight: "300" },
});


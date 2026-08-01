import { StyleSheet, Text, View } from "react-native";

import { colors } from "@/theme/colors";

export function SectionHeading({ title, detail }: { title: string; detail?: string }) {
  return (
    <View style={styles.row}>
      <Text selectable style={styles.title}>{title}</Text>
      {detail ? <Text selectable style={styles.detail}>{detail}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12 },
  title: { color: colors.label, fontSize: 19, fontWeight: "800", letterSpacing: -0.4 },
  detail: { color: colors.secondaryLabel, fontSize: 13, fontWeight: "600" },
});


import { Link } from "expo-router";
import { ScrollView, StyleSheet, Text } from "react-native";

import { colors } from "@/theme/colors";

export default function NotFoundRoute() {
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <Text selectable style={styles.title}>This corner of the canvas doesn’t exist.</Text>
      <Text selectable style={styles.body}>The link may be old, or the item may have moved.</Text>
      <Link href="/" style={styles.link}>Return home</Link>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 28, backgroundColor: colors.background },
  title: { color: colors.label, fontSize: 24, fontWeight: "900", textAlign: "center" },
  body: { color: colors.secondaryLabel, fontSize: 15, textAlign: "center" },
  link: { color: colors.blue, fontSize: 15, fontWeight: "700", padding: 12 },
});


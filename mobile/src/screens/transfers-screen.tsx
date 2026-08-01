import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { EmptyState, OfflineBanner } from "@/components/screen-state";
import { SectionHeading } from "@/components/section-heading";
import { TransferRow } from "@/components/transfer-row";
import { useCanvasData } from "@/state/canvas-data-provider";
import { useTransferManager } from "@/state/transfer-provider";
import { colors } from "@/theme/colors";

export function TransfersScreen() {
  const canvas = useCanvasData();
  const manager = useTransferManager();
  const active = manager.transfers.filter((transfer) =>
    ["queued", "hashing", "running", "paused", "failed"].includes(transfer.state),
  );
  const recent = manager.transfers.filter((transfer) =>
    ["completed", "cancelled"].includes(transfer.state),
  );

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      {!canvas.isOnline ? <OfflineBanner pendingCount={canvas.pendingCaptureCount} /> : null}
      <View style={styles.intro}>
        <Text selectable style={styles.eyebrow}>BACKGROUND WORK</Text>
        <Text selectable style={styles.title}>Files can move while you keep working.</Text>
        <Text selectable style={styles.subtitle}>Interrupted transfers retain their session or partial file and continue from the last confirmed byte.</Text>
      </View>

      {manager.transfers.length === 0 ? (
        <EmptyState eyebrow="ALL CLEAR" title="Nothing moving" message="Uploads and downloads will collect here without blocking the canvas." />
      ) : (
        <>
          {active.length ? (
            <View style={styles.section}>
              <SectionHeading title="Active & waiting" detail={`${active.length}`} />
              <View style={styles.rows}>
                {active.map((transfer) => (
                  <TransferRow
                    key={transfer.id}
                    transfer={transfer}
                    onRetry={() => void manager.retry(transfer.id)}
                    onCancel={() => void manager.cancel(transfer.id)}
                    onRemove={() => manager.remove(transfer.id)}
                  />
                ))}
              </View>
            </View>
          ) : null}
          {recent.length ? (
            <View style={styles.section}>
              <View style={styles.recentHeading}>
                <SectionHeading title="Recent" detail={`${recent.length}`} />
                <Pressable accessibilityRole="button" onPress={() => recent.forEach((transfer) => manager.remove(transfer.id))} style={styles.clearButton}>
                  <Text selectable style={styles.clearText}>Clear list</Text>
                </Pressable>
              </View>
              <View style={styles.rows}>
                {recent.map((transfer) => (
                  <TransferRow
                    key={transfer.id}
                    transfer={transfer}
                    onRetry={() => void manager.retry(transfer.id)}
                    onCancel={() => void manager.cancel(transfer.id)}
                    onRemove={() => manager.remove(transfer.id)}
                  />
                ))}
              </View>
            </View>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 26, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 42, maxWidth: 720, width: "100%", alignSelf: "center" },
  intro: { gap: 6 },
  eyebrow: { color: colors.coral, fontSize: 11, fontWeight: "900", letterSpacing: 1.35 },
  title: { color: colors.label, fontSize: 26, lineHeight: 31, fontWeight: "900", letterSpacing: -0.75 },
  subtitle: { color: colors.secondaryLabel, fontSize: 14, lineHeight: 20 },
  section: { gap: 13 },
  rows: { gap: 10 },
  recentHeading: { gap: 2 },
  clearButton: { alignSelf: "flex-end", minHeight: 38, justifyContent: "center", paddingHorizontal: 8 },
  clearText: { color: colors.blue, fontSize: 13, fontWeight: "700" },
});


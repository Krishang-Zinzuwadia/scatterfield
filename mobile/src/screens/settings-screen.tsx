import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";

import { CanvasApi } from "@/api/client";
import type { DeviceRecord } from "@/api/types";
import { useAuth } from "@/auth/auth-provider";
import { ErrorState, OfflineBanner } from "@/components/screen-state";
import { SectionHeading } from "@/components/section-heading";
import { useCanvasData } from "@/state/canvas-data-provider";
import { mobileStorage, type MobilePreferences } from "@/state/storage";
import { useTransferManager } from "@/state/transfer-provider";
import { colors } from "@/theme/colors";
import { formatRelativeTime } from "@/utils/format";

export function SettingsScreen() {
  const { config, signOut } = useAuth();
  const canvas = useCanvasData();
  const transfers = useTransferManager();
  const queryClient = useQueryClient();
  const [preferences, setPreferences] = useState(() => mobileStorage.readPreferences());
  const api = useMemo(() => (config ? new CanvasApi(config) : null), [config]);
  const devices = useQuery({
    queryKey: ["devices", config?.baseUrl, config?.user.id],
    enabled: Boolean(api && canvas.isOnline),
    queryFn: ({ signal }) => api!.listDevices(signal),
  });

  const updatePreference = <K extends keyof MobilePreferences>(key: K, value: MobilePreferences[K]) => {
    const next = { ...preferences, [key]: value };
    mobileStorage.writePreferences(next);
    setPreferences(next);
  };

  const removeDevice = (device: DeviceRecord) => {
    if (!api || device.id === config?.deviceId) return;
    Alert.alert(
      `Remove ${device.name}?`,
      "It will stop receiving file requests. Cloud files and other devices are not deleted.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove device",
          style: "destructive",
          onPress: () => {
            void api.removeDevice(device.id).then(() => devices.refetch());
          },
        },
      ],
    );
  };

  const disconnect = () => {
    Alert.alert(
      "Disconnect this device?",
      "The access token will be removed from the keychain. Cached workspace data and downloaded files stay on this phone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Disconnect",
          style: "destructive",
          onPress: () => {
            void signOut().then(() => {
              queryClient.clear();
              router.replace("/sign-in");
            });
          },
        },
      ],
    );
  };

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      {!canvas.isOnline ? <OfflineBanner pendingCount={canvas.pendingCaptureCount} /> : null}
      <View style={styles.accountCard}>
        <View style={styles.avatar}><Text selectable style={styles.avatarText}>{initials(config?.user.displayName)}</Text></View>
        <View style={styles.accountCopy}>
          <Text selectable style={styles.accountName}>{config?.user.displayName ?? "Disconnected"}</Text>
          <Text selectable numberOfLines={1} style={styles.accountEmail}>{config?.user.email}</Text>
          <Text selectable numberOfLines={1} style={styles.server}>{config?.baseUrl}</Text>
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeading title="Sync & storage" />
        <View style={styles.group}>
          <SettingSwitch label="Background sync" detail="Resume queued captures when a connection returns" value={preferences.backgroundSync} onValueChange={(value) => updatePreference("backgroundSync", value)} />
          <Divider />
          <SettingSwitch label="Wi-Fi only for files" detail="Notes and links still sync on mobile data" value={preferences.wifiOnlyTransfers} onValueChange={(value) => updatePreference("wifiOnlyTransfers", value)} />
          <Divider />
          <SettingSwitch label="Reduce motion" detail="Keep transitions and canvas feedback subtle" value={preferences.reducedMotion} onValueChange={(value) => updatePreference("reducedMotion", value)} />
          <Divider />
          <SettingRow label="Local files" detail={`${transfers.transfers.filter((item) => item.direction === "download" && item.state === "completed").length} available offline`} onPress={() => router.push("/(tabs)/(transfers)")} />
        </View>
      </View>

      <View style={styles.section}>
        <SectionHeading title="Devices" detail={devices.data ? `${devices.data.length}` : undefined} />
        {devices.error ? <ErrorState message={devices.error instanceof Error ? devices.error.message : "Devices could not be loaded."} onRetry={() => void devices.refetch()} /> : null}
        <View style={styles.group}>
          {(devices.data ?? []).map((device, index) => (
            <View key={device.id}>
              {index ? <Divider /> : null}
              <Pressable accessibilityRole="button" disabled={device.id === config?.deviceId} onLongPress={() => removeDevice(device)} style={({ pressed }) => [styles.deviceRow, pressed && styles.pressed]}>
                <View style={[styles.deviceDot, device.status === "online" && styles.onlineDot]} />
                <View style={styles.deviceCopy}>
                  <Text selectable style={styles.deviceName}>{device.name}{device.id === config?.deviceId ? " · This device" : ""}</Text>
                  <Text selectable style={styles.deviceMeta}>{device.platform} · {device.status} · {formatRelativeTime(device.lastActiveAt)}</Text>
                </View>
                {device.id !== config?.deviceId ? <Text selectable style={styles.holdHint}>hold to remove</Text> : null}
              </Pressable>
            </View>
          ))}
          {!devices.data?.length && !devices.isLoading ? <Text selectable style={styles.emptyGroup}>No registered devices were returned.</Text> : null}
        </View>
      </View>

      <View accessibilityRole="summary" style={styles.authNote}>
        <Text selectable style={styles.authNoteTitle}>Mobile authentication boundary</Text>
        <Text selectable style={styles.authNoteBody}>
          The current backend trusts identity headers supplied by its hosting layer. The app sends the stored bearer token, but a public mobile deployment still needs a server-side token exchange or bearer verifier before production sign-in is complete.
        </Text>
      </View>

      <View style={styles.section}>
        <SectionHeading title="Account" />
        <View style={styles.group}>
          <SettingRow label="Open web canvas" detail="Use the full spatial editor" onPress={() => config && void Linking.openURL(config.baseUrl)} />
          <Divider />
          <SettingRow label="Disconnect this device" detail="Remove the keychain credential" destructive onPress={disconnect} />
        </View>
      </View>
    </ScrollView>
  );
}

function SettingSwitch({ label, detail, value, onValueChange }: { label: string; detail: string; value: boolean; onValueChange: (value: boolean) => void }) {
  return (
    <View style={styles.settingRow}>
      <View style={styles.settingCopy}><Text selectable style={styles.settingLabel}>{label}</Text><Text selectable style={styles.settingDetail}>{detail}</Text></View>
      <Switch value={value} onValueChange={onValueChange} trackColor={{ true: colors.accent }} />
    </View>
  );
}

function SettingRow({ label, detail, onPress, destructive = false }: { label: string; detail: string; onPress: () => void; destructive?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.settingRow, pressed && styles.pressed]}>
      <View style={styles.settingCopy}><Text selectable style={[styles.settingLabel, destructive && styles.destructive]}>{label}</Text><Text selectable style={styles.settingDetail}>{detail}</Text></View>
      <Text selectable style={styles.chevron}>›</Text>
    </Pressable>
  );
}

function Divider() {
  return <View style={styles.divider} />;
}

function initials(value?: string) {
  return (value ?? "C").split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "C";
}

const styles = StyleSheet.create({
  content: { gap: 25, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 46, maxWidth: 720, width: "100%", alignSelf: "center" },
  accountCard: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, borderRadius: 19, borderCurve: "continuous", backgroundColor: colors.elevatedBackground, borderWidth: 1, borderColor: colors.separator },
  avatar: { width: 52, height: 52, borderRadius: 18, borderCurve: "continuous", alignItems: "center", justifyContent: "center", backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: "#bbb8ed", transform: [{ rotate: "-3deg" }] },
  avatarText: { color: colors.accent, fontSize: 17, fontWeight: "900" },
  accountCopy: { flex: 1, gap: 2 },
  accountName: { color: colors.label, fontSize: 17, fontWeight: "800" },
  accountEmail: { color: colors.secondaryLabel, fontSize: 13 },
  server: { color: colors.tertiaryLabel, fontSize: 11 },
  section: { gap: 11 },
  group: { overflow: "hidden", borderRadius: 17, borderCurve: "continuous", backgroundColor: colors.elevatedBackground, borderWidth: 1, borderColor: colors.separator },
  settingRow: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 15, paddingVertical: 10 },
  settingCopy: { flex: 1, gap: 3 },
  settingLabel: { color: colors.label, fontSize: 15, fontWeight: "700" },
  settingDetail: { color: colors.secondaryLabel, fontSize: 12, lineHeight: 17 },
  destructive: { color: colors.red },
  chevron: { color: colors.tertiaryLabel, fontSize: 25 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.separator, marginLeft: 15 },
  deviceRow: { minHeight: 66, flexDirection: "row", alignItems: "center", gap: 11, paddingHorizontal: 15, paddingVertical: 9 },
  deviceDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.tertiaryLabel },
  onlineDot: { backgroundColor: colors.green },
  deviceCopy: { flex: 1, gap: 3 },
  deviceName: { color: colors.label, fontSize: 14, fontWeight: "700" },
  deviceMeta: { color: colors.secondaryLabel, fontSize: 11 },
  holdHint: { color: colors.tertiaryLabel, fontSize: 10 },
  emptyGroup: { color: colors.secondaryLabel, fontSize: 13, padding: 16 },
  authNote: { gap: 7, padding: 15, borderRadius: 16, borderCurve: "continuous", backgroundColor: "#fff3dc", borderWidth: 1, borderColor: "#efd5a2" },
  authNoteTitle: { color: "#704b18", fontSize: 14, fontWeight: "800" },
  authNoteBody: { color: "#745a36", fontSize: 12, lineHeight: 18 },
  pressed: { opacity: 0.58 },
});

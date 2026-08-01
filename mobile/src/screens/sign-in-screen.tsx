import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { ApiError } from "@/api/client";
import { useAuth } from "@/auth/auth-provider";
import { PrimaryButton } from "@/components/primary-button";
import { colors } from "@/theme/colors";

export function SignInScreen() {
  const router = useRouter();
  const { connect } = useAuth();
  const [baseUrl, setBaseUrl] = useState(process.env.EXPO_PUBLIC_CANVAS_API_URL ?? "http://localhost:3000");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const submit = async () => {
    setBusy(true);
    setError(null);
    controller.current?.abort();
    controller.current = new AbortController();
    try {
      await connect({ baseUrl, accessToken: token }, controller.current.signal);
      router.replace("/");
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        setError(
          "This server did not accept the mobile credential. The current web backend relies on hosting-provided identity headers; production mobile sign-in still needs a token-exchange endpoint.",
        );
      } else {
        setError(cause instanceof Error ? cause.message : "This device could not be connected.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined} style={styles.root}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
        <View style={styles.mark} accessibilityLabel="Scatterfield app mark">
          <View style={[styles.markCard, styles.markCardBack]} />
          <View style={[styles.markCard, styles.markCardFront]} />
          <View style={styles.markDot} />
        </View>
        <View style={styles.intro}>
          <Text selectable style={styles.eyebrow}>POCKET WORKSPACE</Text>
          <Text selectable style={styles.title}>Bring your canvas with you.</Text>
          <Text selectable style={styles.subtitle}>
            Capture a thought, pull down a file, or find the one thing you left on your laptop.
          </Text>
        </View>

        <View style={styles.form}>
          <View style={styles.field}>
            <Text selectable style={styles.label}>Scatterfield server</Text>
            <TextInput
              accessibilityLabel="Scatterfield server URL"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              value={baseUrl}
              onChangeText={setBaseUrl}
              placeholder="https://canvas.example.com"
              placeholderTextColor={colors.tertiaryLabel}
              style={styles.input}
            />
            <Text selectable style={styles.help}>
              On a physical phone, use your computer’s private-network address instead of localhost.
            </Text>
          </View>
          <View style={styles.field}>
            <Text selectable style={styles.label}>Mobile access token</Text>
            <TextInput
              accessibilityLabel="Mobile access token"
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              value={token}
              onChangeText={setToken}
              placeholder="Optional for local preview"
              placeholderTextColor={colors.tertiaryLabel}
              style={styles.input}
            />
            <Text selectable style={styles.help}>
              Stored in the device keychain. It is never written to the canvas cache.
            </Text>
          </View>
          {error ? (
            <View accessibilityRole="alert" style={styles.errorBox}>
              <Text selectable style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
          <PrimaryButton label="Connect this device" busy={busy} onPress={submit} />
        </View>

        <View style={styles.footnote}>
          <Text selectable style={styles.footnoteNumber}>01</Text>
          <Text selectable style={styles.footnoteText}>
            Mobile is for access and capture. Detailed spatial editing stays comfortable on desktop.
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, justifyContent: "center", gap: 28, paddingHorizontal: 24, paddingVertical: 42, maxWidth: 620, width: "100%", alignSelf: "center" },
  mark: { width: 78, height: 68, alignSelf: "center" },
  markCard: { position: "absolute", width: 54, height: 44, borderRadius: 10, borderCurve: "continuous", borderWidth: 1.5, borderColor: colors.ink },
  markCardBack: { left: 4, top: 8, backgroundColor: colors.mint, transform: [{ rotate: "-8deg" }] },
  markCardFront: { right: 3, bottom: 4, backgroundColor: colors.paper, transform: [{ rotate: "5deg" }] },
  markDot: { position: "absolute", width: 9, height: 9, borderRadius: 5, right: 4, top: 1, backgroundColor: colors.coral, borderWidth: 1, borderColor: colors.ink },
  intro: { alignItems: "center", gap: 10 },
  eyebrow: { color: colors.accent, fontSize: 12, fontWeight: "900", letterSpacing: 1.6 },
  title: { color: colors.label, fontSize: 34, lineHeight: 38, fontWeight: "900", letterSpacing: -1.1, textAlign: "center" },
  subtitle: { color: colors.secondaryLabel, fontSize: 16, lineHeight: 23, textAlign: "center", maxWidth: 440 },
  form: { gap: 18, padding: 18, borderRadius: 22, borderCurve: "continuous", backgroundColor: colors.elevatedBackground, borderWidth: 1, borderColor: colors.separator, boxShadow: "0 7px 24px rgba(30,32,38,0.08)" },
  field: { gap: 7 },
  label: { color: colors.label, fontSize: 14, fontWeight: "800" },
  input: { minHeight: 49, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 13, borderCurve: "continuous", borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.background, color: colors.label, fontSize: 16 },
  help: { color: colors.secondaryLabel, fontSize: 12, lineHeight: 17 },
  errorBox: { padding: 12, borderRadius: 12, borderCurve: "continuous", backgroundColor: "#fff0ef", borderWidth: 1, borderColor: "#efc4c0" },
  errorText: { color: "#7c302b", fontSize: 13, lineHeight: 19 },
  footnote: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 4 },
  footnoteNumber: { color: colors.coral, fontSize: 12, fontWeight: "900", fontVariant: ["tabular-nums"] },
  footnoteText: { flex: 1, color: colors.tertiaryLabel, fontSize: 12, lineHeight: 18 },
});

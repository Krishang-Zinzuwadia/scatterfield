import * as Crypto from "expo-crypto";
import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { PrimaryButton } from "@/components/primary-button";
import { EmptyState, OfflineBanner } from "@/components/screen-state";
import { useCanvasData } from "@/state/canvas-data-provider";
import { type PendingCapture } from "@/state/canvas-mutations";
import { useTransferManager } from "@/state/transfer-provider";
import { colors } from "@/theme/colors";
import { formatBytes } from "@/utils/format";

type CaptureMode = "note" | "link" | "file";

export function CaptureScreen({
  initialMode = "note",
  initialWorkspaceId,
  sharedText,
  sharedUrl,
}: {
  initialMode?: CaptureMode;
  initialWorkspaceId?: string;
  sharedText?: string;
  sharedUrl?: string;
}) {
  const canvas = useCanvasData();
  const { stageUpload } = useTransferManager();
  const snapshot = canvas.envelope?.snapshot;
  const workspaces = useMemo(
    () => (snapshot ? Object.values(snapshot.workspaces).filter((workspace) => !workspace.deletedAt) : []),
    [snapshot],
  );
  const [mode, setMode] = useState<CaptureMode>(sharedUrl ? "link" : initialMode);
  const [workspaceId, setWorkspaceId] = useState(
    initialWorkspaceId ?? snapshot?.activeWorkspaceId ?? workspaces[0]?.id ?? "",
  );
  const [note, setNote] = useState(sharedText ?? "");
  const [url, setUrl] = useState(sharedUrl ?? "");
  const [asset, setAsset] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!workspaceId && snapshot?.activeWorkspaceId) setWorkspaceId(snapshot.activeWorkspaceId);
  }, [snapshot?.activeWorkspaceId, workspaceId]);

  useEffect(() => {
    setMode(sharedUrl ? "link" : initialMode);
  }, [initialMode, sharedUrl]);

  const chooseFile = async () => {
    setError(null);
    const result = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: false,
      type: "*/*",
    });
    if (!result.canceled) setAsset(result.assets[0]);
  };

  const submit = async () => {
    if (!workspaceId) {
      setError("Choose a workspace first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (mode === "file") {
        if (!asset) throw new Error("Choose a file from this device first.");
        await stageUpload(asset, workspaceId);
        router.replace("/(tabs)/(transfers)");
        return;
      }
      const now = new Date().toISOString();
      let capture: PendingCapture;
      if (mode === "note") {
        const text = note.trim();
        if (!text) throw new Error("Write something before adding the note.");
        capture = {
          id: `object-${Crypto.randomUUID()}`,
          kind: "note",
          workspaceId,
          title: noteTitle(text),
          text,
          createdAt: now,
        };
      } else {
        const normalized = normalizeLink(url);
        capture = {
          id: `object-${Crypto.randomUUID()}`,
          kind: "link",
          workspaceId,
          title: new URL(normalized).hostname.replace(/^www\./, ""),
          url: normalized,
          createdAt: now,
        };
      }
      await canvas.enqueueCapture(capture);
      router.replace({ pathname: "/workspace/[id]", params: { id: workspaceId } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The capture could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  if (snapshot && workspaces.length === 0) {
    return <EmptyState eyebrow="QUICK CAPTURE" title="A workspace comes first" message="Create one on web or desktop, then return here to capture into it." actionLabel="Refresh" onAction={() => void canvas.refresh()} />;
  }

  return (
    <KeyboardAvoidingView behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined} style={styles.root}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
        {!canvas.isOnline ? <OfflineBanner pendingCount={canvas.pendingCaptureCount} /> : null}
        <View style={styles.intro}>
          <Text selectable style={styles.eyebrow}>ADD TO THE CANVAS</Text>
          <Text selectable style={styles.title}>Capture without arranging.</Text>
          <Text selectable style={styles.subtitle}>It lands near the center. Tidy it up later on a larger screen.</Text>
        </View>

        <View style={styles.modePicker}>
          <Mode label="Note" selected={mode === "note"} onPress={() => setMode("note")} />
          <Mode label="Link" selected={mode === "link"} onPress={() => setMode("link")} />
          <Mode label="File" selected={mode === "file"} onPress={() => setMode("file")} />
        </View>

        <View style={[styles.paper, mode === "note" && styles.notePaper, mode === "link" && styles.linkPaper, mode === "file" && styles.filePaper]}>
          {mode === "note" ? (
            <TextInput
              accessibilityLabel="Note text"
              autoFocus={!sharedText}
              multiline
              textAlignVertical="top"
              value={note}
              onChangeText={setNote}
              placeholder="A thought, a quote, the thing you must not forget…"
              placeholderTextColor="#88856f"
              style={styles.noteInput}
            />
          ) : mode === "link" ? (
            <View style={styles.field}>
              <Text selectable style={styles.fieldLabel}>Paste a link</Text>
              <TextInput
                accessibilityLabel="Link URL"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                value={url}
                onChangeText={setUrl}
                placeholder="https://…"
                placeholderTextColor={colors.tertiaryLabel}
                style={styles.input}
              />
              <Text selectable style={styles.fieldHelp}>Only http and https links are accepted.</Text>
            </View>
          ) : (
            <View style={styles.fileChoice}>
              {asset ? (
                <>
                  <View style={styles.fileBadge}><Text selectable style={styles.fileBadgeText}>FILE</Text></View>
                  <Text selectable numberOfLines={2} style={styles.fileName}>{asset.name}</Text>
                  <Text selectable style={styles.fileMeta}>{asset.mimeType || "Unknown type"} · {formatBytes(asset.size)}</Text>
                </>
              ) : (
                <>
                  <View style={styles.fileOutline}><Text selectable style={styles.fileOutlineGlyph}>＋</Text></View>
                  <Text selectable style={styles.filePrompt}>Choose anything from Files</Text>
                  <Text selectable style={styles.fileHint}>The original stays safe while upload runs in the background.</Text>
                </>
              )}
              <PrimaryButton label={asset ? "Choose another file" : "Choose file"} variant="secondary" onPress={chooseFile} />
            </View>
          )}
        </View>

        <View style={styles.destination}>
          <Text selectable style={styles.destinationLabel}>Choose workspace</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.workspaceRail}>
            {workspaces.map((workspace) => (
              <Pressable key={workspace.id} accessibilityRole="radio" accessibilityState={{ selected: workspace.id === workspaceId }} onPress={() => setWorkspaceId(workspace.id)} style={[styles.workspaceChip, workspace.id === workspaceId && styles.workspaceChipSelected]}>
                <View style={[styles.radio, workspace.id === workspaceId && styles.radioSelected]} />
                <Text selectable style={[styles.workspaceChipText, workspace.id === workspaceId && styles.workspaceChipTextSelected]}>{workspace.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {error ? <View accessibilityRole="alert" style={styles.error}><Text selectable style={styles.errorText}>{error}</Text></View> : null}
        <PrimaryButton
          label={mode === "file" ? (canvas.isOnline ? "Add and upload" : "Save for upload") : canvas.isOnline ? "Add to canvas" : "Save on this device"}
          busy={busy}
          disabled={!snapshot || !workspaceId}
          onPress={submit}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Mode({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected }} onPress={onPress} style={[styles.mode, selected && styles.modeSelected]}>
      <Text selectable style={[styles.modeText, selected && styles.modeTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function noteTitle(text: string) {
  return text.split(/\r?\n/)[0].replace(/^#+\s*/, "").slice(0, 72) || "Mobile note";
}

function normalizeLink(value: string) {
  const trimmed = value.trim();
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = new URL(candidate);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("Enter a valid web link.");
  return parsed.toString();
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, gap: 20, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 42, maxWidth: 700, width: "100%", alignSelf: "center" },
  intro: { gap: 5 },
  eyebrow: { color: colors.coral, fontSize: 11, fontWeight: "900", letterSpacing: 1.35 },
  title: { color: colors.label, fontSize: 28, fontWeight: "900", letterSpacing: -0.8 },
  subtitle: { color: colors.secondaryLabel, fontSize: 14, lineHeight: 20 },
  modePicker: { flexDirection: "row", gap: 4, padding: 4, borderRadius: 14, borderCurve: "continuous", backgroundColor: colors.secondaryBackground },
  mode: { flex: 1, minHeight: 42, alignItems: "center", justifyContent: "center", borderRadius: 10, borderCurve: "continuous" },
  modeSelected: { backgroundColor: colors.elevatedBackground, boxShadow: "0 2px 8px rgba(30,32,38,0.09)" },
  modeText: { color: colors.secondaryLabel, fontSize: 14, fontWeight: "700" },
  modeTextSelected: { color: colors.label, fontWeight: "800" },
  paper: { minHeight: 238, padding: 17, borderRadius: 18, borderCurve: "continuous", borderWidth: 1.25, borderColor: "#a7a49a", boxShadow: "0 7px 18px rgba(30,32,38,0.09)", transform: [{ rotate: "-0.35deg" }] },
  notePaper: { backgroundColor: "#fff5c9" },
  linkPaper: { backgroundColor: colors.accentSoft },
  filePaper: { backgroundColor: colors.paper },
  noteInput: { flex: 1, minHeight: 200, color: colors.ink, fontSize: 19, lineHeight: 28, fontWeight: "500" },
  field: { gap: 9, justifyContent: "center", flex: 1 },
  fieldLabel: { color: colors.ink, fontSize: 18, fontWeight: "900" },
  input: { minHeight: 52, paddingHorizontal: 14, borderRadius: 13, borderCurve: "continuous", borderWidth: 1, borderColor: "#bbb8d7", backgroundColor: "rgba(255,255,255,0.68)", color: colors.ink, fontSize: 16 },
  fieldHelp: { color: "#65627c", fontSize: 12 },
  fileChoice: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  fileOutline: { width: 64, height: 76, borderRadius: 8, borderCurve: "continuous", borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.ink, alignItems: "center", justifyContent: "center" },
  fileOutlineGlyph: { color: colors.ink, fontSize: 27, fontWeight: "500" },
  filePrompt: { color: colors.ink, fontSize: 17, fontWeight: "900" },
  fileHint: { color: colors.secondaryLabel, fontSize: 12, lineHeight: 17, textAlign: "center", maxWidth: 300 },
  fileBadge: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6, backgroundColor: colors.mint, borderWidth: 1, borderColor: "#789383" },
  fileBadgeText: { color: "#365942", fontSize: 11, fontWeight: "900", letterSpacing: 1 },
  fileName: { color: colors.ink, fontSize: 18, fontWeight: "900", textAlign: "center" },
  fileMeta: { color: colors.secondaryLabel, fontSize: 12 },
  destination: { gap: 9 },
  destinationLabel: { color: colors.label, fontSize: 14, fontWeight: "800" },
  workspaceRail: { gap: 8, paddingRight: 16 },
  workspaceChip: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderRadius: 13, borderCurve: "continuous", borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.elevatedBackground },
  workspaceChipSelected: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  radio: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: colors.tertiaryLabel },
  radioSelected: { borderColor: colors.accent, borderWidth: 4 },
  workspaceChipText: { color: colors.secondaryLabel, fontSize: 13, fontWeight: "600" },
  workspaceChipTextSelected: { color: colors.accent, fontWeight: "800" },
  error: { padding: 12, borderRadius: 12, backgroundColor: "#fff0ef", borderWidth: 1, borderColor: "#efc4c0" },
  errorText: { color: "#7c302b", fontSize: 13, lineHeight: 19 },
});

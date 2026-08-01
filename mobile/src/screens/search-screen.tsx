import { useNavigation, router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { EmptyState, LoadingState, OfflineBanner } from "@/components/screen-state";
import { searchSnapshot, type SearchResult } from "@/state/canvas-mutations";
import { useCanvasData } from "@/state/canvas-data-provider";
import { colors } from "@/theme/colors";

export function SearchScreen() {
  const navigation = useNavigation();
  const canvas = useCanvasData();
  const [query, setQuery] = useState("");
  const results = useMemo(
    () => (canvas.envelope ? searchSnapshot(canvas.envelope.snapshot, query) : []),
    [canvas.envelope, query],
  );

  useEffect(() => {
    navigation.setOptions({
      headerSearchBarOptions: {
        placeholder: "Names, notes, links, tags",
        autoCapitalize: "none",
        onChangeText: (event: { nativeEvent: { text: string } }) => setQuery(event.nativeEvent.text),
        onCancelButtonPress: () => setQuery(""),
      },
    });
  }, [navigation]);

  if (canvas.isLoading && !canvas.envelope) return <LoadingState label="Indexing cached objects…" />;

  return (
    <FlatList
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      data={results}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.content}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      ListHeaderComponent={
        <View style={styles.header}>
          {!canvas.isOnline ? <OfflineBanner pendingCount={canvas.pendingCaptureCount} /> : null}
          <TextInput
            accessibilityLabel="Search all workspaces"
            autoCapitalize="none"
            autoCorrect={false}
            value={query}
            onChangeText={setQuery}
            placeholder="Search all workspaces"
            placeholderTextColor={colors.tertiaryLabel}
            style={styles.input}
          />
          <Text selectable style={styles.scope}>Names, note text, links, file names, and tags · local results appear immediately</Text>
        </View>
      }
      renderItem={({ item }) => <ResultRow result={item} />}
      ListEmptyComponent={
        query.trim() ? (
          <EmptyState title={`No results for “${query.trim()}”`} message="Try a file name, phrase from a note, link host, or tag." />
        ) : (
          <EmptyState eyebrow="GLOBAL SEARCH" title="Find it by memory, not path" message="Search across every cached workspace. Offline captures are included too." />
        )
      }
    />
  );
}

function ResultRow({ result }: { result: SearchResult }) {
  const open = () => {
    if (result.fileReferenceId) {
      router.push({ pathname: "/files/[id]", params: { id: result.fileReferenceId } });
    } else {
      router.push({ pathname: "/workspace/[id]", params: { id: result.workspaceId, selected: result.id } });
    }
  };
  return (
    <Pressable accessibilityRole="button" onPress={open} style={({ pressed }) => [styles.result, pressed && styles.pressed]}>
      <View style={[styles.kind, result.kind === "note" ? styles.note : result.kind === "link" ? styles.link : styles.file]}>
        <Text selectable style={styles.kindText}>{result.kind.slice(0, 1).toUpperCase()}</Text>
      </View>
      <View style={styles.resultCopy}>
        <Text selectable numberOfLines={1} style={styles.resultTitle}>{result.title}</Text>
        <Text selectable numberOfLines={1} style={styles.resultDetail}>{result.detail || result.kind}</Text>
        <Text selectable numberOfLines={1} style={styles.workspace}>{result.workspaceName}</Text>
      </View>
      <Text selectable style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: 18, paddingBottom: 36, backgroundColor: colors.background },
  header: { gap: 9, paddingTop: 10, paddingBottom: 18 },
  input: { minHeight: 48, paddingHorizontal: 14, borderRadius: 14, borderCurve: "continuous", backgroundColor: colors.secondaryBackground, color: colors.label, fontSize: 16 },
  scope: { color: colors.secondaryLabel, fontSize: 12, lineHeight: 17 },
  result: { minHeight: 78, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  pressed: { opacity: 0.58 },
  kind: { width: 46, height: 52, borderRadius: 10, borderCurve: "continuous", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.separator, transform: [{ rotate: "-1.5deg" }] },
  note: { backgroundColor: "#fff2b8" },
  link: { backgroundColor: colors.accentSoft },
  file: { backgroundColor: colors.paper },
  kindText: { color: colors.ink, fontSize: 15, fontWeight: "900" },
  resultCopy: { flex: 1, gap: 2 },
  resultTitle: { color: colors.label, fontSize: 15, fontWeight: "800" },
  resultDetail: { color: colors.secondaryLabel, fontSize: 12 },
  workspace: { color: colors.accent, fontSize: 11, fontWeight: "700" },
  chevron: { color: colors.tertiaryLabel, fontSize: 26 },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 58, backgroundColor: colors.separator },
});


import { router } from "expo-router";
import { useMemo, useRef, useState } from "react";
import {
  Alert,
  Linking,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
} from "react-native";

import type { CanvasObject, CanvasSnapshot } from "@/api/types";
import { colors } from "@/theme/colors";
import { formatBytes } from "@/utils/format";

type Viewport = { x: number; y: number; scale: number };
type GestureStart = Viewport & { centerX: number; centerY: number; distance: number };

export function SpatialCanvas({ snapshot, workspaceId }: { snapshot: CanvasSnapshot; workspaceId: string }) {
  const dimensions = useWindowDimensions();
  const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, scale: 0.75 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const gestureStart = useRef<GestureStart | null>(null);
  const objects = useMemo(
    () =>
      Object.values(snapshot.objects)
        .filter((object) => object.workspaceId === workspaceId && !object.deletedAt)
        .sort((left, right) => left.zIndex - right.zIndex),
    [snapshot.objects, workspaceId],
  );
  const regions = useMemo(
    () => Object.values(snapshot.regions).filter((region) => region.workspaceId === workspaceId && !region.deletedAt),
    [snapshot.regions, workspaceId],
  );
  const selected = selectedId ? snapshot.objects[selectedId] : undefined;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: (event) => event.nativeEvent.touches.length >= 2,
        onMoveShouldSetPanResponder: (event) => event.nativeEvent.touches.length >= 2,
        onPanResponderGrant: (event) => {
          const gesture = touchGeometry(event);
          if (!gesture) return;
          gestureStart.current = { ...viewport, ...gesture };
        },
        onPanResponderMove: (event) => {
          const start = gestureStart.current;
          const current = touchGeometry(event);
          if (!start || !current) return;
          const nextScale = Math.max(0.3, Math.min(2.5, start.scale * (current.distance / start.distance)));
          setViewport({
            x: start.x + current.centerX - start.centerX,
            y: start.y + current.centerY - start.centerY,
            scale: nextScale,
          });
        },
        onPanResponderRelease: () => {
          gestureStart.current = null;
        },
        onPanResponderTerminate: () => {
          gestureStart.current = null;
        },
      }),
    [viewport],
  );

  const openObject = (object: CanvasObject) => {
    if (object.content.file?.referenceId) {
      router.push({ pathname: "/files/[id]", params: { id: object.content.file.referenceId } });
      return;
    }
    if (object.kind === "link" && typeof object.content.url === "string") {
      void Linking.openURL(object.content.url);
      return;
    }
    Alert.alert(object.title, typeof object.content.text === "string" ? object.content.text : "No preview available.");
  };

  return (
    <View style={styles.root}>
      <View
        accessibilityLabel="Spatial canvas. Use two fingers to pan or pinch. Tap an object to select it."
        style={styles.viewport}
        {...panResponder.panHandlers}
      >
        <DotField width={dimensions.width} height={dimensions.height} />
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setSelectedId(null)} />
        <View
          pointerEvents="box-none"
          style={[
            styles.plane,
            {
              left: dimensions.width / 2 - 1500 + viewport.x,
              top: dimensions.height / 2 - 1500 + viewport.y,
              transform: [{ scale: viewport.scale }],
            },
          ]}
        >
          {regions.map((region) => (
            <View
              key={region.id}
              pointerEvents="none"
              style={[
                styles.region,
                {
                  left: 1500 + region.rect.x,
                  top: 1500 + region.rect.y,
                  width: region.rect.width,
                  height: region.rect.height,
                  backgroundColor: `${region.color}66`,
                },
              ]}
            >
              <Text selectable style={styles.regionLabel}>{region.name}</Text>
            </View>
          ))}
          {objects.map((object) => (
            <Pressable
              key={object.id}
              accessibilityRole="button"
              accessibilityLabel={`${object.title}, ${object.kind}`}
              onPress={(event) => {
                event.stopPropagation();
                setSelectedId(object.id);
              }}
              onLongPress={() => openObject(object)}
              style={({ pressed }) => [
                styles.object,
                objectStyle(object.kind),
                selectedId === object.id && styles.objectSelected,
                pressed && styles.objectPressed,
                {
                  left: 1500 + object.position.x,
                  top: 1500 + object.position.y,
                  width: Math.max(150, Math.min(300, object.size.width)),
                  minHeight: Math.max(92, Math.min(190, object.size.height)),
                  transform: [{ rotate: `${object.rotation}deg` }],
                },
              ]}
            >
              <Text selectable style={styles.objectKind}>{object.kind}</Text>
              <Text selectable numberOfLines={2} style={styles.objectTitle}>{object.title}</Text>
              <Text selectable numberOfLines={3} style={styles.objectDetail}>{objectDetail(object)}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.tools}>
        <Tool label="−" accessibilityLabel="Zoom out" onPress={() => setViewport((value) => ({ ...value, scale: Math.max(0.3, value.scale - 0.15) }))} />
        <Pressable accessibilityRole="button" onPress={() => setViewport({ x: 0, y: 0, scale: 0.75 })} style={styles.zoomReadout}>
          <Text selectable style={styles.zoomText}>{Math.round(viewport.scale * 100)}%</Text>
        </Pressable>
        <Tool label="+" accessibilityLabel="Zoom in" onPress={() => setViewport((value) => ({ ...value, scale: Math.min(2.5, value.scale + 0.15) }))} />
      </View>

      {selected ? (
        <View style={styles.inspector}>
          <View style={styles.inspectorCopy}>
            <Text selectable numberOfLines={1} style={styles.inspectorTitle}>{selected.title}</Text>
            <Text selectable style={styles.inspectorMeta}>{selected.kind} · long-press an object to open</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => openObject(selected)} style={styles.openButton}>
            <Text selectable style={styles.openLabel}>Open</Text>
          </Pressable>
        </View>
      ) : (
        <View pointerEvents="none" style={styles.gestureHint}>
          <Text selectable style={styles.gestureHintText}>two fingers to move · pinch to zoom</Text>
        </View>
      )}
    </View>
  );
}

function Tool({ label, accessibilityLabel, onPress }: { label: string; accessibilityLabel: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={({ pressed }) => [styles.tool, pressed && styles.toolPressed]}>
      <Text selectable style={styles.toolLabel}>{label}</Text>
    </Pressable>
  );
}

function DotField({ width, height }: { width: number; height: number }) {
  const columns = Math.ceil(width / 24) + 1;
  const rows = Math.ceil(height / 24) + 1;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {Array.from({ length: columns * rows }, (_, index) => (
        <View
          key={index}
          style={[styles.dot, { left: (index % columns) * 24, top: Math.floor(index / columns) * 24 }]}
        />
      ))}
    </View>
  );
}

function touchGeometry(event: GestureResponderEvent) {
  const touches = event.nativeEvent.touches;
  if (touches.length < 2) return null;
  const first = touches[0];
  const second = touches[1];
  const dx = second.pageX - first.pageX;
  const dy = second.pageY - first.pageY;
  return {
    centerX: (first.pageX + second.pageX) / 2,
    centerY: (first.pageY + second.pageY) / 2,
    distance: Math.max(1, Math.hypot(dx, dy)),
  };
}

function objectDetail(object: CanvasObject): string {
  if (object.kind === "note" && typeof object.content.text === "string") return object.content.text;
  if (object.kind === "link" && typeof object.content.url === "string") return object.content.url;
  if (object.content.file) return `${object.content.file.category.toUpperCase()} · ${formatBytes(object.content.file.size)}`;
  return "Open for details";
}

function objectStyle(kind: CanvasObject["kind"]) {
  if (kind === "note") return styles.note;
  if (kind === "link") return styles.link;
  if (kind === "image") return styles.image;
  if (kind === "device-inbox") return styles.device;
  return styles.file;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  viewport: { flex: 1, overflow: "hidden", backgroundColor: colors.canvas },
  plane: { position: "absolute", width: 3000, height: 3000 },
  dot: { position: "absolute", width: 2, height: 2, borderRadius: 1, backgroundColor: colors.canvasDot },
  region: { position: "absolute", borderRadius: 22, borderCurve: "continuous", borderWidth: 1.5, borderColor: "rgba(68,72,80,0.28)", padding: 16 },
  regionLabel: { color: "#51545b", fontSize: 18, fontWeight: "800", letterSpacing: -0.35 },
  object: { position: "absolute", gap: 8, padding: 15, borderRadius: 10, borderCurve: "continuous", borderWidth: 1.5, borderColor: "#767981", boxShadow: "0 3px 8px rgba(30,32,38,0.12)" },
  objectSelected: { borderColor: colors.accent, borderWidth: 3, boxShadow: "0 0 0 4px rgba(105,101,219,0.18)" },
  objectPressed: { opacity: 0.72 },
  note: { backgroundColor: "#fff2b8" },
  link: { backgroundColor: colors.accentSoft },
  image: { backgroundColor: colors.mint },
  file: { backgroundColor: colors.paper },
  device: { backgroundColor: "#e7f1ff", borderStyle: "dashed" },
  objectKind: { color: "#5d6067", fontSize: 11, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.75 },
  objectTitle: { color: colors.ink, fontSize: 17, fontWeight: "800", letterSpacing: -0.3 },
  objectDetail: { color: "#555961", fontSize: 13, lineHeight: 18 },
  tools: { position: "absolute", left: 14, bottom: 18, flexDirection: "row", alignItems: "center", padding: 4, borderRadius: 13, borderCurve: "continuous", backgroundColor: "rgba(255,255,255,0.96)", borderWidth: 1, borderColor: "#d5d5da", boxShadow: "0 5px 15px rgba(30,32,38,0.12)" },
  tool: { width: 38, height: 38, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  toolPressed: { backgroundColor: colors.accentSoft },
  toolLabel: { color: colors.ink, fontSize: 21, fontWeight: "600" },
  zoomReadout: { minWidth: 52, height: 38, alignItems: "center", justifyContent: "center", paddingHorizontal: 5 },
  zoomText: { color: "#555861", fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
  inspector: { position: "absolute", left: 14, right: 14, bottom: 76, minHeight: 66, flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 17, borderCurve: "continuous", backgroundColor: "rgba(255,255,255,0.97)", borderWidth: 1, borderColor: "#d5d5da", boxShadow: "0 7px 20px rgba(30,32,38,0.14)" },
  inspectorCopy: { flex: 1, gap: 3 },
  inspectorTitle: { color: colors.ink, fontSize: 15, fontWeight: "800" },
  inspectorMeta: { color: "#676a72", fontSize: 12 },
  openButton: { minHeight: 40, justifyContent: "center", paddingHorizontal: 15, borderRadius: 11, borderCurve: "continuous", backgroundColor: colors.accent },
  openLabel: { color: "#ffffff", fontSize: 14, fontWeight: "800" },
  gestureHint: { position: "absolute", alignSelf: "center", bottom: 24, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.78)" },
  gestureHintText: { color: "#696c73", fontSize: 11, fontWeight: "600" },
});

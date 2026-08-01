import { Stack, useLocalSearchParams } from "expo-router";

import { CanvasScreen } from "@/screens/canvas-screen";
import { useCanvasData } from "@/state/canvas-data-provider";

export default function WorkspaceRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { envelope } = useCanvasData();
  const title = envelope?.snapshot.workspaces[id]?.name ?? "Scatterfield";
  return (
    <>
      <Stack.Screen options={{ title }} />
      <CanvasScreen workspaceId={id} />
    </>
  );
}

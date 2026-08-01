import { useLocalSearchParams } from "expo-router";

import { CaptureScreen } from "@/screens/capture-screen";

export default function SharedCaptureRoute() {
  const params = useLocalSearchParams<{
    mode?: "note" | "link" | "file";
    workspaceId?: string;
    text?: string;
    url?: string;
  }>();
  return (
    <CaptureScreen
      initialMode={params.mode}
      initialWorkspaceId={params.workspaceId}
      sharedText={params.text}
      sharedUrl={params.url}
    />
  );
}


import { Stack, useLocalSearchParams } from "expo-router";

import { FileDetailScreen } from "@/screens/file-detail-screen";

export default function FileRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <Stack.Screen options={{ title: "File" }} />
      <FileDetailScreen id={id} />
    </>
  );
}


import { DarkTheme, DefaultTheme, ThemeProvider } from "expo-router/react-navigation";
import { router, useSegments } from "expo-router";
import { Stack } from "expo-router/stack";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, View, useColorScheme } from "react-native";

import { useAuth } from "@/auth/auth-provider";
import { AppProviders } from "@/providers/app-providers";
import { colors } from "@/theme/colors";

export default function RootLayout() {
  return (
    <AppProviders>
      <AuthGate />
    </AppProviders>
  );
}

function AuthGate() {
  const scheme = useColorScheme();
  const segments = useSegments();
  const { ready, config } = useAuth();
  const inAuth = segments[0] === "(auth)";

  useEffect(() => {
    if (!ready) return;
    if (!config && !inAuth) router.replace("/sign-in");
    if (config && inAuth) router.replace("/");
  }, [config, inAuth, ready]);

  if (!ready) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <ThemeProvider value={scheme === "dark" ? DarkTheme : DefaultTheme}>
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerBackButtonDisplayMode: "minimal",
          headerShadowVisible: false,
          headerStyle: { backgroundColor: colors.background },
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="search" options={{ title: "Search" }} />
        <Stack.Screen
          name="capture"
          options={{
            title: "Add to Scatterfield",
            presentation: "formSheet",
            sheetGrabberVisible: true,
            sheetAllowedDetents: [0.75, 1],
          }}
        />
        <Stack.Screen name="workspace/[id]" options={{ title: "Scatterfield" }} />
        <Stack.Screen name="files/[id]" options={{ title: "File" }} />
      </Stack>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background },
});

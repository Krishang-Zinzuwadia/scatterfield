declare namespace NodeJS {
  interface ProcessEnv {
    EXPO_PUBLIC_CANVAS_API_URL?: string;
    EXPO_OS?: "ios" | "android" | "web";
  }
}


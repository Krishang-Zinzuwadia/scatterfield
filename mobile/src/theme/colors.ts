import { Color } from "expo-router";
import { Platform } from "react-native";

export const colors = {
  label: Platform.select({
    ios: Color.ios.label,
    android: Color.android.dynamic.onSurface,
    default: "#1f2328",
  })!,
  secondaryLabel: Platform.select({
    ios: Color.ios.secondaryLabel,
    android: Color.android.dynamic.onSurfaceVariant,
    default: "#646a73",
  })!,
  tertiaryLabel: Platform.select({
    ios: Color.ios.tertiaryLabel,
    android: Color.android.dynamic.outline,
    default: "#8a9099",
  })!,
  background: Platform.select({
    ios: Color.ios.systemBackground,
    android: Color.android.dynamic.surface,
    default: "#f8f7f2",
  })!,
  secondaryBackground: Platform.select({
    ios: Color.ios.secondarySystemBackground,
    android: Color.android.dynamic.surfaceContainer,
    default: "#f0efe9",
  })!,
  elevatedBackground: Platform.select({
    ios: Color.ios.tertiarySystemBackground,
    android: Color.android.dynamic.surfaceContainerHigh,
    default: "#ffffff",
  })!,
  groupedBackground: Platform.select({
    ios: Color.ios.systemGroupedBackground,
    android: Color.android.dynamic.surfaceContainerLowest,
    default: "#f3f2ed",
  })!,
  separator: Platform.select({
    ios: Color.ios.separator,
    android: Color.android.dynamic.outlineVariant,
    default: "#d8d7d1",
  })!,
  blue: Platform.select({
    ios: Color.ios.systemBlue,
    android: Color.android.dynamic.primary,
    default: "#6965db",
  })!,
  red: Platform.select({
    ios: Color.ios.systemRed,
    android: Color.android.dynamic.error,
    default: "#d94841",
  })!,
  green: Platform.select({
    ios: Color.ios.systemGreen,
    android: "#2e7d32",
    default: "#2f7d4f",
  })!,
  orange: Platform.select({
    ios: Color.ios.systemOrange,
    android: "#b95f00",
    default: "#c56a2f",
  })!,
  canvas: "#f8f9fa",
  canvasDot: "#d4d6da",
  ink: "#23252a",
  accent: "#6965db",
  accentSoft: "#ecebfd",
  coral: "#f08c62",
  mint: "#dcefe3",
  paper: "#fffdf7",
} as const;


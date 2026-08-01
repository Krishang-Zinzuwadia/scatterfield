import { ActivityIndicator, Pressable, StyleSheet, Text, type PressableProps } from "react-native";

import { colors } from "@/theme/colors";

type Props = Omit<PressableProps, "children"> & {
  label: string;
  variant?: "primary" | "secondary" | "destructive";
  busy?: boolean;
};

export function PrimaryButton({ label, variant = "primary", busy = false, disabled, ...props }: Props) {
  const isDisabled = Boolean(disabled || busy);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy }}
      disabled={isDisabled}
      {...props}
      style={({ pressed }) => [
        styles.base,
        variant === "primary" && styles.primary,
        variant === "secondary" && styles.secondary,
        variant === "destructive" && styles.destructive,
        isDisabled && styles.disabled,
        pressed && !isDisabled && styles.pressed,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={variant === "secondary" ? colors.label : "#ffffff"} />
      ) : (
        <Text
          selectable
          style={[styles.label, variant === "secondary" ? styles.secondaryLabel : styles.lightLabel]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 14,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  primary: { backgroundColor: colors.accent },
  secondary: {
    backgroundColor: colors.elevatedBackground,
    borderColor: colors.separator,
    borderWidth: StyleSheet.hairlineWidth,
  },
  destructive: { backgroundColor: colors.red },
  label: { fontSize: 16, fontWeight: "700", letterSpacing: -0.15 },
  lightLabel: { color: "#ffffff" },
  secondaryLabel: { color: colors.label },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.78, transform: [{ scale: 0.985 }] },
});


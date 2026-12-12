import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { StyleProp, ViewStyle } from "react-native";

import { Button, ButtonVariant } from "@/src/components/ui/Button";

interface ActionButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  icon?: keyof typeof Ionicons.glyphMap;
  size?: "lg" | "md" | "sm";
  /** Legacy behaviour: grows to share a row (flex: 1). */
  fullWidth?: boolean;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Legacy name for the shared Night Volt `Button`, kept so screens not yet rebuilt by the redesign
 * keep working. New code imports `Button` from `@/src/components/ui`.
 */
export function ActionButton({ fullWidth = false, style, ...rest }: ActionButtonProps) {
  return <Button {...rest} style={[fullWidth ? { flex: 1 } : null, style]} />;
}

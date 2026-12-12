import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { KeyboardTypeOptions, StyleSheet, TextInput, View } from "react-native";

import { AppText } from "@/src/components/ui";
import { color, layout, radius, spacing, textStyles } from "@/src/theme";

export interface FormFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  keyboard?: KeyboardTypeOptions;
  maxLength?: number;
  testID: string;
}

/** A compact labelled input: 12 sp label, 44 dp panel field with a 14 sp value, one inline error line. */
export function FormField({ label, value, onChange, placeholder, error, keyboard, maxLength, testID }: FormFieldProps) {
  return (
    <View style={styles.wrap}>
      <AppText variant="meta" tone="secondary">{label}</AppText>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={color.outline}
        keyboardType={keyboard}
        maxLength={maxLength}
        accessibilityLabel={label}
        accessibilityHint={error}
        style={[styles.input, error ? styles.invalid : null]}
        testID={testID}
      />
      {error ? (
        <View style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite" testID={`${testID}-error`}>
          <Ionicons name="alert-circle-outline" size={14} color={color.error} />
          <AppText variant="meta" tone="error" style={styles.errorText}>{error}</AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  input: {
    minHeight: layout.minTouch,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    // Outlined like the Post to Shop fields, so the two producer forms read as one system.
    borderWidth: layout.controlBorder,
    borderColor: color.outline,
    color: color.text,
    ...textStyles.body,
  },
  invalid: { borderColor: color.error },
  error: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  errorText: { flex: 1 },
});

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
  /** Grows to a few lines (bio). */
  multiline?: boolean;
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  /** A quiet line under the field when there is no error (a counter or a rule). */
  hint?: string;
  testID: string;
}

/** A compact labelled input: 12 sp label, 44 dp panel field with a 14 sp value, one inline error line. */
export function FormField({ label, value, onChange, placeholder, error, keyboard, maxLength, multiline, autoCapitalize, hint, testID }: FormFieldProps) {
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
        multiline={multiline}
        autoCapitalize={autoCapitalize}
        autoCorrect={autoCapitalize === "none" ? false : undefined}
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        style={[styles.input, multiline ? styles.multiline : null, error ? styles.invalid : null]}
        testID={testID}
      />
      {error ? (
        <View style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite" testID={`${testID}-error`}>
          <Ionicons name="alert-circle-outline" size={14} color={color.error} />
          <AppText variant="meta" tone="error" style={styles.errorText}>{error}</AppText>
        </View>
      ) : hint ? (
        <AppText variant="meta" tone="secondary" testID={`${testID}-hint`}>{hint}</AppText>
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
    // Filled, not outlined, like the search fields and the chat composer: a form reads as a few
    // surfaces instead of a stack of boxes. The border only shows for an error.
    backgroundColor: color.panel,
    borderWidth: layout.controlBorder,
    borderColor: color.transparent,
    color: color.text,
    ...textStyles.body,
  },
  multiline: { minHeight: 88, paddingTop: spacing.sm, paddingBottom: spacing.sm, textAlignVertical: "top" },
  invalid: { borderColor: color.error },
  error: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  errorText: { flex: 1 },
});

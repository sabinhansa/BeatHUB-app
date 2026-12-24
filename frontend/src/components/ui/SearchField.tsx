import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleProp, StyleSheet, TextInput, View, ViewStyle } from "react-native";

import { color, layout, radius, spacing, textStyles } from "@/src/theme";

export interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** Accessible name of the field. */
  label: string;
  autoFocus?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** The one search field: a 44 dp panel pill with a magnifier and a clear button once there is text. */
export function SearchField({ value, onChange, placeholder, label, autoFocus, style, testID }: SearchFieldProps) {
  return (
    <View style={[styles.search, style]}>
      <Ionicons name="search" size={18} color={color.outline} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={color.outline}
        style={styles.input}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        autoFocus={autoFocus}
        accessibilityLabel={label}
        testID={testID}
      />
      {value ? (
        <Pressable onPress={() => onChange("")} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={13} testID={testID ? `${testID}-clear` : undefined}>
          <Ionicons name="close-circle" size={18} color={color.outline} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: "row", alignItems: "center", gap: spacing.sm, height: layout.minTouch, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: color.panel },
  input: { ...textStyles.body, flex: 1, color: color.text, paddingVertical: 0, height: "100%" },
});

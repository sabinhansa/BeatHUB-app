import * as AppleAuthentication from "expo-apple-authentication";
import React from "react";
import { StyleSheet, View } from "react-native";

import { hit } from "@/src/motion";
import { spacing } from "@/src/theme";

const HEIGHT = hit.primary + spacing.xs;

interface AppleButtonProps {
  onPress: () => void;
  disabled?: boolean;
  testID: string;
}

/** Apple's own button, as its guidelines ask. The system supplies the logo, the wording and the translation. */
export function AppleButton({ onPress, disabled = false, testID }: AppleButtonProps) {
  return (
    <View pointerEvents={disabled ? "none" : "auto"} style={disabled ? styles.disabled : undefined}>
      <AppleAuthentication.AppleAuthenticationButton
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
        cornerRadius={HEIGHT / 2}
        onPress={onPress}
        style={styles.button}
        testID={testID}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  button: { alignSelf: "stretch", height: HEIGHT },
  disabled: { opacity: 0.4 },
});

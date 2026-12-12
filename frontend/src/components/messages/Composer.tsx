import { Ionicons } from "@expo/vector-icons";
import React, { forwardRef, useEffect } from "react";
import { Platform, StyleSheet, TextInput, View, type NativeSyntheticEvent, type TextInputKeyPressEventData } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import { AnimatedIconSwap, PressableScale } from "@/src/components/ui";
import { MESSAGE_MAX_LENGTH } from "@/src/store/useMessagesState";
import { duration, usePulse, useVisibility } from "@/src/motion";
import { color, layout, radius, spacing, textStyles } from "@/src/theme";

export interface ComposerProps {
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  onAttach: () => void;
  /** Bumps after a confirmed send: the send button pulses. */
  sentKey: number;
  peerName: string;
}

/**
 * Chat composer: attach (+), a growing text field and Send. Send masks from panel to volt as soon
 * as there is something to send (the glyph crossfades with it) and pulses once the message is
 * stored. Return/Enter sends; on web Shift+Enter still adds a new line.
 */
export const Composer = forwardRef<TextInput, ComposerProps>(function Composer({ value, onChange, onSend, onAttach, sentKey, peerName }, ref) {
  const ready = value.trim().length > 0;
  const on = useVisibility(ready, duration.fast);
  const fill = useAnimatedStyle(() => ({ opacity: on.value, transform: [{ scale: 0.6 + 0.4 * on.value }] }));
  const { style: pulse, pulse: run } = usePulse();
  useEffect(() => {
    if (sentKey > 0) run();
  }, [run, sentKey]);
  // Web: a multiline field would insert a newline on Enter. Send instead, keep focus in the field,
  // and leave Shift+Enter and IME composition alone.
  const onKeyPress = (e: NativeSyntheticEvent<TextInputKeyPressEventData & { shiftKey?: boolean; isComposing?: boolean }>) => {
    if (Platform.OS !== "web") return;
    const { key, shiftKey, isComposing } = e.nativeEvent;
    if (key !== "Enter" || shiftKey || isComposing) return;
    e.preventDefault();
    if (ready) onSend();
  };
  return (
    <View style={styles.row}>
      <PressableScale onPress={onAttach} haptics="light" accessibilityRole="button" accessibilityLabel="Attach" accessibilityHint="Share a beat, listing, demo, offer or service request" style={styles.attach} testID="composer-attach">
        <Ionicons name="add" size={26} color={color.text} />
      </PressableScale>
      <View style={styles.field}>
        <TextInput
          ref={ref}
          value={value}
          onChangeText={onChange}
          placeholder={`Message ${peerName}`}
          placeholderTextColor={color.outline}
          multiline
          // Native: Return sends and the keyboard stays up for the next message.
          submitBehavior="submit"
          returnKeyType="send"
          enablesReturnKeyAutomatically
          onSubmitEditing={() => {
            if (ready) onSend();
          }}
          onKeyPress={onKeyPress}
          numberOfLines={Platform.OS === "web" ? 1 : undefined}
          maxLength={MESSAGE_MAX_LENGTH}
          style={styles.input}
          accessibilityLabel={`Message ${peerName}`}
          testID="composer-input"
        />
      </View>
      <Animated.View style={pulse}>
        <PressableScale
          onPress={onSend}
          disabled={!ready}
          haptics="light"
          accessibilityRole="button"
          accessibilityLabel="Send"
          accessibilityState={{ disabled: !ready }}
          style={styles.send}
          testID="composer-send"
        >
          <Animated.View style={[styles.sendFill, fill]} />
          <AnimatedIconSwap icon={ready ? "arrow-up" : "arrow-up-outline"} size={22} color={ready ? color.onPrimary : color.outline} />
        </PressableScale>
      </Animated.View>
    </View>
  );
});

const SEND = 40;

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm, paddingHorizontal: spacing.sm, paddingTop: spacing.sm },
  attach: { width: layout.minTouch, height: layout.minTouch, alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
  field: { flex: 1, minHeight: layout.minTouch, maxHeight: 132, justifyContent: "center", borderRadius: 22, backgroundColor: color.panel, paddingHorizontal: spacing.lg },
  input: { ...textStyles.body, color: color.text, paddingTop: 11, paddingBottom: 11, maxHeight: 128 },
  send: { width: layout.minTouch, height: layout.minTouch, alignItems: "center", justifyContent: "center" },
  sendFill: { position: "absolute", width: SEND, height: SEND, borderRadius: SEND / 2, backgroundColor: color.primary },
});

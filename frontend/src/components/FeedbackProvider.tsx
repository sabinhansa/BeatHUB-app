import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { Keyboard, StyleSheet, TextInput, View } from "react-native";
import Animated from "react-native-reanimated";

import { AppText, Button, ModalSheet } from "@/src/components/ui";
import { haptic, useChangePulse } from "@/src/motion";
import { useData } from "@/src/store/DataContext";
import { color, layout, radius, spacing, textStyles } from "@/src/theme";

interface FeedbackCtx {
  openFeedback: () => void;
}

const Ctx = createContext<FeedbackCtx | undefined>(undefined);

type Status = "idle" | "sending" | "failed" | "sent";

/**
 * Feedback (issue 34): one short sheet with a message field and a local confirmation. It opens
 * from Profile > Settings. The message is stored on this device through `submitFeedback`; nothing
 * is sent anywhere yet, and the confirmation says so.
 */
export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const { submitFeedback } = useData();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [keyboard, setKeyboard] = useState(0);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (event) => setKeyboard(event.endCoordinates?.height ?? 0));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboard(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const openFeedback = useCallback(() => {
    setStatus("idle");
    setOpen(true);
  }, []);
  const close = useCallback(() => setOpen(false), []);

  const send = async () => {
    const text = message.trim();
    if (!text || status === "sending") return;
    setStatus("sending");
    try {
      await submitFeedback({ tried: text, confusing: "", missingFeature: "", wouldFindBeats: null, wouldRecord: null, rating: 0 });
      setMessage("");
      setStatus("sent");
    } catch {
      setStatus("failed");
    }
  };

  // Confirm a saved message with a pulse on the check (and a success haptic).
  const sentPulse = useChangePulse(status === "sent");
  useEffect(() => {
    if (status === "sent") haptic("success");
  }, [status]);

  const value = useMemo(() => ({ openFeedback }), [openFeedback]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <ModalSheet visible={open} onRequestClose={close} label="Feedback" testID="feedback-sheet">
        <View style={[styles.body, { paddingBottom: keyboard }]}>
          {status === "sent" ? (
            <View style={styles.inner} testID="feedback-success" accessibilityLiveRegion="polite">
              <View style={styles.sentRow}>
                <Animated.View style={sentPulse}>
                  <Ionicons name="checkmark-circle" size={22} color={color.primary} />
                </Animated.View>
                <AppText variant="heading">Thanks, got it.</AppText>
              </View>
              <AppText variant="caption" tone="secondary">Saved on this device for the beta team.</AppText>
              <Button label="Done" fullWidth onPress={close} testID="feedback-done" />
            </View>
          ) : (
            <>
              <AppText variant="heading">Feedback</AppText>
              <TextInput
                value={message}
                onChangeText={setMessage}
                multiline
                placeholder="What should we know?"
                placeholderTextColor={color.outline}
                accessibilityLabel="Feedback message"
                style={styles.input}
                testID="feedback-message"
              />
              {status === "failed" ? (
                <AppText variant="caption" tone="error" accessibilityRole="alert" testID="feedback-error">Couldn&apos;t save your feedback. Try again.</AppText>
              ) : null}
              <Button
                label={status === "failed" ? "Try again" : "Send"}
                fullWidth
                loading={status === "sending"}
                disabled={message.trim().length === 0}
                onPress={() => void send()}
                testID="feedback-submit"
              />
            </>
          )}
        </View>
      </ModalSheet>
    </Ctx.Provider>
  );
}

export function useFeedback(): FeedbackCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useFeedback must be used within FeedbackProvider");
  return ctx;
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: layout.gutter, paddingBottom: spacing.sm, gap: spacing.sm },
  inner: { gap: spacing.sm },
  sentRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  input: { ...textStyles.body, minHeight: 88, maxHeight: 160, padding: spacing.md, color: color.text, backgroundColor: color.panel, borderRadius: radius.md, textAlignVertical: "top" },
});

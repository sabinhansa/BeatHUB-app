import { Ionicons } from "@expo/vector-icons";
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Image, Platform, Pressable, StyleProp, StyleSheet, TextInput, TextInputProps, View, ViewStyle } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { entryMessage, EntryState } from "@/src/auth/entryMachine";
import { AppText, Button, PressableScale, StaggerItem } from "@/src/components/ui";
import { duration, easing, hit, stagger } from "@/src/motion";
import { codeStyle, color, layout, radius, spacing, textStyles } from "@/src/theme";

const MARK = require("../../../assets/images/play-b-mark.png");
const MARK_SIZE = 56;
/** Width of the entry column, matching Welcome. */
const COLUMN = 320;
const FIELD_HEIGHT = 52;

/**
 * Staged entrance for the entry screens (Welcome's look): each slot rises 12 dp and settles with
 * ease-out, one detail step after the previous. Reduced motion shows everything at once.
 */
export function useEntryStage(slot: number, distance = 12) {
  const reduce = useReducedMotion();
  const p = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (reduce) return;
    p.value = withDelay(slot * stagger.detail * 2, withTiming(1, { duration: duration.slow, easing: easing.enter }));
  }, [p, reduce, slot]);
  return useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: (1 - p.value) * distance }] }));
}

function Stage({ slot, style, children }: { slot: number; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const entrance = useEntryStage(slot);
  return <Animated.View style={[style, entrance]}>{children}</Animated.View>;
}

interface EntryLayoutProps {
  /** One short heading under the mark. */
  title: string;
  /** One supporting line (or a node, such as the email the code went to). */
  line?: React.ReactNode;
  /** Back affordance top left (44 dp). */
  onBack?: () => void;
  backLabel?: string;
  children: React.ReactNode;
  testID: string;
}

/**
 * The entry screens' frame: the Play B mark, a heading and one line, staged in like Welcome, then
 * the form. Content sits in the upper half so the field and its action stay above the keyboard;
 * the scroll view lifts the focused field when the keyboard opens.
 */
export function EntryLayout({ title, line, onBack, backLabel = "Back", children, testID }: EntryLayoutProps) {
  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]} testID={testID}>
      <View style={styles.topBar}>
        {onBack ? (
          <PressableScale onPress={onBack} style={styles.back} accessibilityRole="button" accessibilityLabel={backLabel} testID={`${testID}-back`}>
            <Ionicons name="chevron-back" size={layout.headerIcon} color={color.text} />
          </PressableScale>
        ) : null}
      </View>
      <KeyboardAwareScrollView
        bottomOffset={spacing["3xl"]}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.column}>
          <Stage slot={0} style={styles.lockup}>
            <Image source={MARK} style={styles.mark} accessible accessibilityRole="image" accessibilityLabel="BeatHUB" accessibilityIgnoresInvertColors testID="beathub-logo" />
          </Stage>
          <Stage slot={1} style={styles.heading}>
            <AppText variant="title" align="center" accessibilityRole="header">{title}</AppText>
            {line ? (typeof line === "string" ? <AppText variant="body" tone="secondary" align="center">{line}</AppText> : line) : null}
          </Stage>
          <Stage slot={2} style={styles.form}>{children}</Stage>
        </View>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

/** Later rows of a form, staged after the first. */
export function EntryStage({ slot, children, style }: { slot: number; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <Stage slot={slot} style={style}>{children}</Stage>;
}

interface EntryFieldProps extends TextInputProps {
  label: string;
  testID: string;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Error tint on the field's outline. No shake: the message below says what to fix. */
  invalid?: boolean;
}

/**
 * A 52 dp field. The label is the placeholder and the accessibility label. The whole row focuses
 * the input (a bigger target than the text), and focus draws a volt outline.
 */
export const EntryField = forwardRef<TextInput, EntryFieldProps>(function EntryField(
  { label, testID, style, icon, invalid, onFocus, onBlur, ...rest },
  ref,
) {
  const input = useRef<TextInput>(null);
  useImperativeHandle(ref, () => input.current as TextInput);
  const [focused, setFocused] = useState(false);
  const outline = invalid ? color.error : focused ? color.primary : "transparent";
  return (
    <Pressable onPress={() => input.current?.focus()} accessible={false} style={[styles.field, { borderColor: outline }]}>
      {icon ? <Ionicons name={icon} size={20} color={focused ? color.text : color.outline} /> : null}
      <TextInput
        ref={input}
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={color.outline}
        selectionColor={color.primary}
        style={[styles.input, style]}
        testID={testID}
        onFocus={(event) => { setFocused(true); onFocus?.(event); }}
        onBlur={(event) => { setFocused(false); onBlur?.(event); }}
        {...rest}
      />
    </Pressable>
  );
});

interface OtpFieldProps {
  value: string;
  length: number;
  onChangeText: (text: string) => void;
  onSubmit?: () => void;
  invalid?: boolean;
  editable?: boolean;
  /** Animated style for the success pulse. */
  pulseStyle?: StyleProp<ViewStyle>;
  testID: string;
}

/** Blinking caret in the active box: on and off in 500 ms steps, steady with reduced motion. */
function Caret() {
  const reduce = useReducedMotion();
  const o = useSharedValue(1);
  useEffect(() => {
    if (reduce) return;
    o.value = withRepeat(
      withSequence(withTiming(1, { duration: 0 }), withDelay(500, withTiming(0, { duration: duration.instant })), withDelay(400, withTiming(1, { duration: duration.instant }))),
      -1,
    );
    return () => cancelAnimation(o);
  }, [o, reduce]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[styles.caret, style]} pointerEvents="none" />;
}

/**
 * Six boxes over one real input. Typing, pasting or autofill go into the input, which keeps only
 * digits (so "12-34 56" becomes 123456). The active box shows a caret; a wrong code turns the
 * outlines error pink without shaking. Tapping anywhere on the row focuses the input.
 */
export function OtpField({ value, length, onChangeText, onSubmit, invalid, editable = true, pulseStyle, testID }: OtpFieldProps) {
  const input = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    // Focus on arrival, like the system code screens.
    const timer = setTimeout(() => input.current?.focus(), duration.slow);
    return () => clearTimeout(timer);
  }, []);
  const active = Math.min(value.length, length - 1);
  return (
    <Animated.View style={pulseStyle}>
      <Pressable onPress={() => input.current?.focus()} accessible={false} style={styles.otpRow}>
        {Array.from({ length }, (_, index) => {
          const digit = value[index] ?? "";
          const isActive = focused && editable && index === active && value.length < length;
          const borderColor = invalid ? color.error : isActive ? color.primary : digit ? color.outline : "transparent";
          return (
            <View key={index} style={[styles.otpBox, { borderColor }]} testID={`${testID}-box-${index}`}>
              {digit ? <AppText variant="title" style={styles.otpDigit}>{digit}</AppText> : isActive ? <Caret /> : null}
            </View>
          );
        })}
        <TextInput
          ref={input}
          value={value}
          onChangeText={onChangeText}
          accessibilityLabel={`${length} digit code`}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={length + 4}
          autoCorrect={false}
          returnKeyType="done"
          onSubmitEditing={onSubmit}
          editable={editable}
          caretHidden
          selectionColor="transparent"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={styles.otpInput}
          testID={testID}
        />
      </Pressable>
    </Animated.View>
  );
}

interface EntryErrorProps {
  error: NonNullable<EntryState["error"]>;
  onRetry?: () => void;
  onBack?: () => void;
  testID?: string;
}

/** One short line, plus Retry (network) or Back to sign in (forbidden). Rises in, announced politely. */
export function EntryError({ error, onRetry, onBack, testID = "entry-error" }: EntryErrorProps) {
  const message = entryMessage(error);
  return (
    <StaggerItem index={0} style={styles.error} testID={testID}>
      <View style={styles.errorLine} accessibilityRole="alert" accessibilityLiveRegion="polite">
        <Ionicons name="alert-circle-outline" size={layout.iconSizeSm} color={color.error} />
        <AppText variant="meta" tone="error" style={styles.errorText}>{message.line}</AppText>
      </View>
      {message.action === "retry" && onRetry ? <Button label="Retry" variant="link" size="sm" onPress={onRetry} style={styles.errorAction} testID={`${testID}-retry`} /> : null}
      {message.action === "back" && onBack ? <Button label="Back to sign in" variant="link" size="sm" onPress={onBack} style={styles.errorAction} testID={`${testID}-back`} /> : null}
    </StaggerItem>
  );
}

export const entryStyles = StyleSheet.create({
  // Pulled out by the text buttons' own padding, so their labels line up with the fields.
  actions: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginHorizontal: -spacing.md },
  cta: { minHeight: hit.primary + spacing.xs },
});

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  topBar: { height: hit.min, paddingHorizontal: spacing.xs, flexDirection: "row", alignItems: "center" },
  back: { width: hit.min, height: hit.min, alignItems: "center", justifyContent: "center" },
  scroll: { flexGrow: 1, paddingHorizontal: layout.gutter, paddingTop: spacing["2xl"], paddingBottom: spacing.xl },
  column: { width: "100%", maxWidth: COLUMN, alignSelf: "center", gap: spacing.xl },
  lockup: { alignItems: "center" },
  mark: { width: MARK_SIZE, height: MARK_SIZE },
  heading: { gap: spacing.xs, alignItems: "center" },
  form: { gap: spacing.md },
  field: {
    minHeight: FIELD_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    backgroundColor: color.panel,
  },
  input: {
    flex: 1,
    minHeight: FIELD_HEIGHT - 4,
    color: color.text,
    ...textStyles.row,
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
  },
  otpRow: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  otpBox: {
    flex: 1,
    height: 56,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    backgroundColor: color.panel,
    alignItems: "center",
    justifyContent: "center",
  },
  otpDigit: { ...codeStyle, color: color.text },
  caret: { width: 2, height: 24, borderRadius: 1, backgroundColor: color.primary },
  // The real input covers the row invisibly, so taps, paste and autofill reach it on every platform.
  otpInput: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.011,
    color: "transparent",
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
  },
  error: { gap: spacing.xs, alignItems: "flex-start" },
  errorLine: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  errorAction: { marginLeft: -spacing.md },
  errorText: { flexShrink: 1 },
});

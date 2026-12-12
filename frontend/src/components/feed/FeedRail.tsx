import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { Platform, Pressable, StyleProp, StyleSheet, Text, ViewStyle } from "react-native";
import Animated from "react-native-reanimated";

import type { IconName } from "@/src/components/ui/IconButton";
import { useCrossfade, usePressScale, usePulse } from "@/src/motion";
import { color, feedLayout, textStyles } from "@/src/theme";

const SHADOW = { textShadowColor: "rgba(0, 0, 0, 0.6)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 1 } as const;

export interface RailButtonHandle {
  pulse: () => void;
}

export interface RailButtonProps {
  icon: IconName;
  /** Glyph while `active`; the two crossfade. */
  activeIcon?: IconName;
  label: string;
  /** Small text under the glyph: a count or a one-word label. */
  caption?: string;
  active?: boolean;
  /** Fill colour of the active glyph. Defaults to cyan. */
  activeColor?: string;
  /** Draw the glyph inside a solid cyan disc (the rail's one commercial action). */
  emphasis?: boolean;
  accessibilityValue?: string;
  accessibilityHint?: string;
  onPress: () => void;
  testID?: string;
}

function haptic() {
  if (Platform.OS !== "web") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
}

/**
 * One bare rail control over artwork: 48 dp target, 28 dp glyph, 11 sp caption. Press scales to
 * 0.97 with no tween while held; toggles crossfade their outline and filled glyphs and pulse when
 * they turn on (success feedback).
 */
export const RailButton = forwardRef<RailButtonHandle, RailButtonProps>(function RailButton(
  { icon, activeIcon, label, caption, active, activeColor = color.artAccent, emphasis, accessibilityValue, accessibilityHint, onPress, testID },
  ref,
) {
  const press = usePressScale();
  const { style: pulseStyle, pulse } = usePulse();
  const fade = useCrossfade(!!active);
  useImperativeHandle(ref, () => ({ pulse }), [pulse]);

  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current) pulse();
    wasActive.current = active;
  }, [active, pulse]);

  const size = 28;
  return (
    <Pressable
      onPress={() => { haptic(); onPress(); }}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityValue={accessibilityValue ? { text: accessibilityValue } : undefined}
      accessibilityState={active === undefined ? { disabled: false } : { selected: active, disabled: false }}
      style={[styles.target]}
      testID={testID}
    >
      <Animated.View style={[styles.inner, press.style]}>
        <Animated.View style={[emphasis ? styles.disc : styles.glyph, pulseStyle]}>
          {activeIcon ? (
            <>
              <Animated.View style={[styles.stack, fade.offStyle]}>
                <Ionicons name={icon} size={size} color={color.artText} style={SHADOW} />
              </Animated.View>
              <Animated.View style={[styles.stack, fade.onStyle]}>
                <Ionicons name={activeIcon} size={size} color={activeColor} style={SHADOW} />
              </Animated.View>
            </>
          ) : (
            <Ionicons name={icon} size={emphasis ? 22 : size} color={emphasis ? color.onPrimary : color.artText} style={emphasis ? undefined : SHADOW} />
          )}
        </Animated.View>
        {caption !== undefined ? (
          <Text style={[styles.caption, SHADOW]} numberOfLines={1}>{caption}</Text>
        ) : null}
      </Animated.View>
    </Pressable>
  );
});

export interface FeedRailAction extends RailButtonProps {
  key: string;
}

interface FeedRailProps {
  actions: FeedRailAction[];
  bottom: number;
  testID?: string;
  likeRef?: React.Ref<RailButtonHandle>;
  /** Reports the like button's centre inside the card, the landing point of the heart burst. */
  onLikeAnchor?: (point: { x: number; y: number }) => void;
  /** Animated style (the settle entrance). */
  style?: StyleProp<ViewStyle>;
}

/** The right-hand column: like, comments, save, share, then License on beats. Thumb-near, top to bottom by frequency. */
export function FeedRail({ actions, bottom, testID, likeRef, onLikeAnchor, style }: FeedRailProps) {
  return (
    <Animated.View
      style={[styles.rail, { bottom }, style]}
      testID={testID}
      onLayout={(event) => {
        const { x, y, width } = event.nativeEvent.layout;
        // The like button is the first item: its centre is half a target below the rail's top.
        onLikeAnchor?.({ x: x + width / 2, y: y + feedLayout.railTarget / 2 });
      }}
    >
      {actions.map(({ key, ...action }) => (
        <RailButton key={key} ref={key === "like" ? likeRef : undefined} {...action} />
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  rail: { position: "absolute", right: feedLayout.railInset, alignItems: "center", gap: feedLayout.railGap },
  target: { minWidth: feedLayout.railTarget, minHeight: feedLayout.railTarget, alignItems: "center", justifyContent: "center" },
  inner: { alignItems: "center", gap: 2 },
  glyph: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  stack: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  disc: { width: 40, height: 40, borderRadius: 20, backgroundColor: color.primary, alignItems: "center", justifyContent: "center" },
  caption: { ...textStyles.count, color: color.artText, textAlign: "center" },
});

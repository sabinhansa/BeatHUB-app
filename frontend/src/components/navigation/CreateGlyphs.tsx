import React from "react";
import Svg, { Path } from "react-native-svg";

/**
 * The centre button's glyph: a rounded play triangle, nudged right so it looks centred. It reads as
 * "make some music" and turns into a close glyph while the Create menu is open.
 */
export function PlayGlyph({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M8.6 6.4v11.2c0 .9 1 1.4 1.7.9l8.4-5.6c.65-.43.65-1.37 0-1.8l-8.4-5.6c-.7-.5-1.7 0-1.7.9z" fill={color} />
    </Svg>
  );
}

export function CloseGlyph({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M7 7l10 10M17 7 7 17" stroke={color} strokeWidth={2.4} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

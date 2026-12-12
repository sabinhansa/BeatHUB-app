import React from "react";
import { StyleProp, TextStyle } from "react-native";

import { AppText, TextTone } from "@/src/components/ui/AppText";
import { fitTitle } from "@/src/theme";

export interface ClampedTitleProps {
  title: string;
  /** Largest size for short titles (sp, default 15). Long titles step down to the 14 sp floor. */
  maxSize?: number;
  tone?: TextTone;
  style?: StyleProp<TextStyle>;
  testID?: string;
}

/**
 * A title that steps down in size as it gets longer, then clamps to two lines (fitTitle). The full
 * title is always the accessible label, so screen readers never hear the ellipsis.
 */
export function ClampedTitle({ title, maxSize, tone = "default", style, testID }: ClampedTitleProps) {
  const fit = fitTitle(title, maxSize);
  return (
    <AppText
      variant="heading"
      tone={tone}
      numberOfLines={fit.numberOfLines}
      ellipsizeMode="tail"
      accessibilityLabel={title}
      style={[{ fontSize: fit.fontSize, lineHeight: fit.lineHeight }, style]}
      testID={testID}
    >
      {title}
    </AppText>
  );
}

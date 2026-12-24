import React from "react";
import { StyleSheet, View } from "react-native";

import { FormField } from "@/src/components/producer/FormField";
import { Toggle } from "@/src/components/shop/common";
import { AppText, Chip } from "@/src/components/ui";
import { RightsForm, SAMPLE_CHOICES } from "@/src/safety/rights";
import { spacing } from "@/src/theme";

interface RightsFieldsProps {
  value: RightsForm;
  onChange: (value: RightsForm) => void;
  disabled?: boolean;
  /** Shown under the fields once the person tried to post. */
  error?: string | null;
  /** Names the switch; the other fields add a suffix. */
  testID: string;
}

/** The rights part of every upload: confirm ownership and declare samples. */
export function RightsFields({ value, onChange, disabled, error, testID }: RightsFieldsProps) {
  return (
    <View style={styles.wrap}>
      <Toggle label="I have the rights to this" hint="I made it, or everyone who did agreed" value={value.confirmed} onChange={(confirmed) => onChange({ ...value, confirmed })} disabled={disabled} testID={testID} />
      <View style={styles.group}>
        <AppText variant="meta" tone="secondary">Samples used</AppText>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Samples used">
          {SAMPLE_CHOICES.map(({ value: samples, label }) => (
            <Chip key={samples} label={label} role="radio" selected={value.samples === samples} onPress={() => { if (!disabled) onChange({ ...value, samples }); }} testID={`${testID}-${samples}`} />
          ))}
        </View>
      </View>
      {value.samples && value.samples !== "none" ? (
        <FormField label="Which ones?" value={value.details} onChange={(details) => onChange({ ...value, details })} placeholder="Song or pack, and where it's from" multiline maxLength={1000} testID={`${testID}-details`} />
      ) : null}
      {error ? <AppText variant="meta" tone="error" accessibilityRole="alert" testID={`${testID}-error`}>{error}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  group: { gap: spacing.xs },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
});

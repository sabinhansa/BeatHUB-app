import { StyleSheet } from "react-native";

import { color, layout, radius, spacing, textStyles } from "@/src/theme";

export const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  flex: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  header: { flexDirection: "row", alignItems: "center", paddingLeft: spacing.xs, paddingRight: layout.gutter, minHeight: layout.headerHeight, gap: spacing.xs },
  stepCount: { marginLeft: spacing.sm },
  progress: { height: 2, marginHorizontal: layout.gutter, backgroundColor: color.divider, borderRadius: 1, overflow: "hidden" },
  progressFill: { height: 2, backgroundColor: color.primary },
  body: { padding: layout.gutter, paddingBottom: layout.scrollEnd },
  stepBody: { gap: spacing.lg },
  types: { gap: spacing.sm },
  typeRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 60, paddingHorizontal: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel, borderWidth: 2, borderColor: color.transparent },
  // The chosen type stands out: a cyan ring on the selected fill, not just a slightly lighter panel.
  typeRowOn: { backgroundColor: color.selected, borderColor: color.primary },
  typeIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: color.canvas, alignItems: "center", justifyContent: "center" },
  file: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 64, padding: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel, borderWidth: 2, borderColor: color.transparent },
  fileIcon: { width: 32, height: 32 },
  pair: { flexDirection: "row", gap: spacing.md },
  field: { gap: spacing.xs + 2 },
  input: { ...textStyles.body, color: color.text, minHeight: layout.minTouch, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md, borderWidth: layout.controlBorder, borderColor: color.outline },
  multiline: { minHeight: 96, textAlignVertical: "top" },
  group: { gap: spacing.sm },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  lookRow: { flexDirection: "row", gap: spacing.lg, alignItems: "center" },
  swatches: { flex: 1, flexDirection: "row", flexWrap: "wrap" },
  swatchTarget: { width: layout.minTouch, height: layout.minTouch, alignItems: "center", justifyContent: "center" },
  swatch: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  swatchOn: { borderWidth: 2, borderColor: color.text },
  priceRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  pkg: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel, borderWidth: 2, borderColor: color.transparent },
  toggles: { gap: spacing.xs },
  footer: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, paddingBottom: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.divider },
});

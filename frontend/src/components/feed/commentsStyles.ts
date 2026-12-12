import { StyleSheet } from "react-native";

import { hit } from "@/src/motion";
import { color, layout, radius, spacing, textStyles } from "@/src/theme";

export const styles = StyleSheet.create({
  root: { flex: 1 },
  avoid: { flex: 1, justifyContent: "flex-end" },
  scrim: { backgroundColor: "rgba(0, 0, 0, 0.45)" },
  sheet: { backgroundColor: color.overlay, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, overflow: "hidden" },
  header: { paddingTop: spacing.sm },
  handle: { alignSelf: "center", width: 32, height: 4, borderRadius: 2, backgroundColor: color.outline, opacity: 0.6 },
  titleRow: { flexDirection: "row", alignItems: "center", minHeight: layout.minTouch, paddingLeft: layout.gutter, paddingRight: spacing.xs },
  title: { flex: 1 },
  close: { width: hit.min, height: hit.min, alignItems: "center", justifyContent: "center" },
  listContent: { paddingTop: spacing.xs, paddingBottom: spacing.lg },
  emptyContainer: { flexGrow: 1, justifyContent: "center" },
  empty: { alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.xl, paddingBottom: spacing["3xl"] },
  composerWrap: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.divider, paddingTop: spacing.sm, paddingHorizontal: spacing.md, gap: spacing.xs, backgroundColor: color.overlay },
  notice: { paddingHorizontal: spacing.xs },
  replyingRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.xs },
  flex: { flex: 1 },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm },
  input: {
    flex: 1,
    minHeight: hit.min,
    maxHeight: 112,
    paddingHorizontal: spacing.lg,
    paddingTop: 12,
    paddingBottom: 12,
    borderRadius: 22,
    backgroundColor: color.panel,
    color: color.text,
    ...textStyles.body,
  },
  sendTarget: { width: hit.primary, height: hit.primary, alignItems: "center", justifyContent: "center" },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  sendOn: { backgroundColor: color.primary },
  sendOff: { backgroundColor: color.panel },
});

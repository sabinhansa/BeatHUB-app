import { Ionicons } from "@expo/vector-icons";
import React, { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import ReanimatedSwipeable, { SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";

import { Avatar, inboxTime } from "@/src/components/messages/parts";
import { AnchorRect, Menu, PressableScale, StaggerItem, useAnchor } from "@/src/components/ui";
import { haptic } from "@/src/motion";
import { avatar, color, layout, spacing, textStyles, weight } from "@/src/theme";
import type { ThreadSummary } from "@/src/types/messages";

export interface ThreadRowProps {
  summary: ThreadSummary;
  index: number;
  onOpen: () => void;
  onToggleMute: () => void;
  onDelete: () => void;
}

const ACTION_W = 76;

/**
 * One inbox row: avatar, name, last message with a type prefix for shared items, time and an
 * unread dot. Swipe left for Mute and Delete (rubber-banding past the actions), or long-press for
 * the same two actions in a popover that grows out of the row.
 */
export function ThreadRow({ summary, index, onOpen, onToggleMute, onDelete }: ThreadRowProps) {
  const { thread, peer, last, preview, unread } = summary;
  const swipe = useRef<SwipeableMethods>(null);
  const anchor = useAnchor<View>();
  const [menu, setMenu] = useState<AnchorRect | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const has = unread > 0;
  const label = [
    peer.name,
    has ? `${unread} unread` : null,
    thread.muted ? "muted" : null,
    preview,
    last ? inboxTime(last.createdAt) : null,
  ].filter(Boolean).join(", ");

  const openMenu = async () => {
    haptic("selection");
    const rect = await anchor.measure();
    setMenu(rect);
    setMenuOpen(true);
  };

  const act = (run: () => void) => () => {
    swipe.current?.close();
    run();
  };

  const renderActions = () => (
    <View style={styles.actions}>
      <PressableScale onPress={act(onToggleMute)} accessibilityRole="button" accessibilityLabel={thread.muted ? `Unmute ${peer.name}` : `Mute ${peer.name}`} style={[styles.action, styles.mute]} testID={`thread-mute-${thread.id}`}>
        <Ionicons name={thread.muted ? "notifications-outline" : "notifications-off-outline"} size={22} color={color.text} />
        <Text style={styles.actionText}>{thread.muted ? "Unmute" : "Mute"}</Text>
      </PressableScale>
      <PressableScale onPress={act(onDelete)} accessibilityRole="button" accessibilityLabel={`Delete conversation with ${peer.name}`} style={[styles.action, styles.delete]} testID={`thread-delete-${thread.id}`}>
        <Ionicons name="trash-outline" size={22} color={color.onError} />
        <Text style={[styles.actionText, { color: color.onError }]}>Delete</Text>
      </PressableScale>
    </View>
  );

  return (
    <StaggerItem index={index}>
      <ReanimatedSwipeable ref={swipe} renderRightActions={renderActions} rightThreshold={ACTION_W} friction={1.4} overshootRight overshootFriction={8}>
        <View ref={anchor.ref} collapsable={false} style={styles.bg}>
          <PressableScale
            onPress={onOpen}
            onLongPress={openMenu}
            delayLongPress={380}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityHint="Opens the conversation. Long press for mute and delete."
            accessibilityActions={[{ name: "mute", label: thread.muted ? "Unmute" : "Mute" }, { name: "delete", label: "Delete" }]}
            onAccessibilityAction={(e) => (e.nativeEvent.actionName === "delete" ? onDelete() : onToggleMute())}
            style={styles.row}
            testID={`thread-${thread.id}`}
          >
            <Avatar profile={peer} size={avatar.lg} />
            <View style={styles.text}>
              <View style={styles.line}>
                <Text style={[styles.name, has && styles.nameUnread]} numberOfLines={1}>{peer.name}</Text>
                {thread.muted ? <Ionicons name="notifications-off" size={13} color={color.outline} /> : null}
                <View style={styles.flex} />
                {last ? <Text style={[styles.time, has && styles.timeUnread]}>{inboxTime(last.createdAt)}</Text> : null}
              </View>
              <View style={styles.line}>
                <Text style={[styles.preview, has && styles.previewUnread]} numberOfLines={1}>{preview}</Text>
                {has ? <View style={styles.dot} testID={`thread-unread-${thread.id}`} /> : null}
              </View>
            </View>
          </PressableScale>
        </View>
      </ReanimatedSwipeable>
      <Menu
        visible={menuOpen}
        anchor={menu}
        placement="below"
        width={220}
        label={`Actions for ${peer.name}`}
        onClose={() => setMenuOpen(false)}
        testID={`thread-menu-${thread.id}`}
        items={[
          { key: "mute", label: thread.muted ? "Unmute" : "Mute", icon: thread.muted ? "notifications-outline" : "notifications-off-outline", hint: thread.muted ? "Get notified again" : "No badge for this chat", onPress: onToggleMute, testID: "thread-menu-mute" },
          { key: "delete", label: "Delete", icon: "trash-outline", hint: "Removes it from your inbox", onPress: onDelete, testID: "thread-menu-delete" },
        ]}
      />
    </StaggerItem>
  );
}

const styles = StyleSheet.create({
  bg: { backgroundColor: color.canvas },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: layout.gutter, paddingVertical: spacing.sm + 2, minHeight: 72 },
  text: { flex: 1, gap: 2 },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  flex: { flex: 1 },
  name: { ...textStyles.row, ...weight.medium, color: color.text, flexShrink: 1 },
  nameUnread: { ...weight.semibold },
  time: { ...textStyles.meta, color: color.outline },
  timeUnread: { color: color.text },
  preview: { ...textStyles.caption, color: color.textSecondary, flex: 1 },
  previewUnread: { color: color.text, ...weight.medium },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.primary, marginLeft: spacing.sm },
  actions: { flexDirection: "row" },
  action: { width: ACTION_W, alignItems: "center", justifyContent: "center", gap: 2 },
  mute: { backgroundColor: color.panel },
  delete: { backgroundColor: color.error },
  actionText: { ...textStyles.count, color: color.text },
});

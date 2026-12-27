import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";

import { useToast } from "@/src/components/ToastProvider";
import { Avatar, inboxTime } from "@/src/components/messages/parts";
import { AppText, Button, EmptyState, ErrorState, Header, IconButton, LoadingState, PressableScale, Screen } from "@/src/components/ui";
import { ROUTES } from "@/src/navigation/routes";
import { useData } from "@/src/store/DataContext";
import { avatar, color, layout, radius, spacing, textStyles, weight } from "@/src/theme";
import type { AppNotification } from "@/src/types/messages";
import { hasActor, notificationIcon, notificationTarget, notificationTint, whatHappened, whoDidIt } from "./notificationText";
import { PushPrompt } from "./PushPrompt";
import { NotificationSettingsSheet } from "./NotificationSettingsSheet";

/** Everything that happened while you were away, newest first, with what is new since last time on top. Opening it marks it all as seen. */
export function NotificationsScreen() {
  const router = useRouter();
  const { notifications, isFollowing, setFollowing } = useData();
  const { status, items, hasMore, refresh, loadMore, markAllRead, preferences } = notifications;
  const { showToast } = useToast();
  const [settings, setSettings] = useState(false);
  const [pulling, setPulling] = useState(false);
  // Seeing the list clears the badge at once, but new rows stay marked until you leave.
  const fresh = useRef(new Set<string>());
  for (const item of items) if (!item.read) fresh.current.add(item.id);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { if (status === "ready") markAllRead(); }, [items, markAllRead, status]);

  const pull = async () => {
    setPulling(true);
    await refresh();
    setPulling(false);
  };
  const unseen = items.filter((item) => fresh.current.has(item.id));
  const seen = items.filter((item) => !fresh.current.has(item.id));
  const sections = [{ title: "New", data: unseen }, { title: "Earlier", data: seen }].filter(({ data }) => data.length > 0);
  const back = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.artistFeed));

  return (
    <Screen padded={false} testID="notifications">
      <Header
        title="Notifications"
        onBack={back}
        right={preferences ? <IconButton icon="options-outline" size={layout.headerIcon} label="Notification settings" onPress={() => setSettings(true)} testID="notifications-settings" /> : undefined}
      />
      {status === "error" ? (
        <ErrorState title="Couldn't load notifications" message="Check your connection and try again." action={{ label: "Try again", onPress: () => void refresh(), testID: "notifications-retry" }} />
      ) : status !== "ready" ? (
        <LoadingState label="Loading notifications…" />
      ) : (
        <SectionList
          sections={sections}
          stickySectionHeadersEnabled={false}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={pulling} onRefresh={() => void pull()} tintColor={color.textSecondary} />}
          onEndReached={hasMore ? () => void loadMore() : undefined}
          onEndReachedThreshold={0.5}
          contentContainerStyle={items.length === 0 ? styles.none : styles.list}
          ListHeaderComponent={<View style={styles.prompt}><PushPrompt /></View>}
          ListEmptyComponent={<EmptyState fill icon="notifications-outline" title="Nothing yet" message="Likes, comments, offers and sales show up here." />}
          ListFooterComponent={hasMore ? <LoadingState fill={false} label="Loading more…" /> : null}
          renderSectionHeader={({ section }) => (unseen.length > 0 ? <AppText variant="heading" accessibilityRole="header" style={styles.heading}>{section.title}</AppText> : null)}
          renderItem={({ item }) => (
            <Row
              item={item}
              fresh={fresh.current.has(item.id)}
              onOpen={(target) => router.push(target, { withAnchor: true })}
              // One new follower you don't follow yet: following back is one tap, right here.
              onFollowBack={item.kind === "follow" && item.actorCount === 1 && item.actor && !isFollowing(item.actor.id) ? () => setFollowing(item.actor!.id, true, () => showToast("Couldn't update that follow. Try again.", "error")) : undefined}
            />
          )}
          testID="notifications-list"
        />
      )}
      {preferences ? <NotificationSettingsSheet visible={settings} onClose={() => setSettings(false)} preferences={preferences} /> : null}
    </Screen>
  );
}

function Row({ item, fresh, onOpen, onFollowBack }: { item: AppNotification; fresh: boolean; onOpen: (target: NonNullable<ReturnType<typeof notificationTarget>>) => void; onFollowBack?: () => void }) {
  const target = notificationTarget(item);
  const person = hasActor(item);
  const what = whatHappened(item);
  const time = inboxTime(item.createdAt);
  return (
    <View style={styles.line}>
      <PressableScale
        onPress={() => target && onOpen(target)}
        disabled={!target}
        accessibilityRole={target ? "button" : "text"}
        accessibilityLabel={`${fresh ? "New. " : ""}${person ? `${whoDidIt(item)} ${what}` : what}, ${time}`}
        style={styles.row}
        testID={`notification-${item.id}`}
      >
        <View>
          {person && item.actor ? <Avatar profile={item.actor} size={avatar.md} /> : (
            <View style={styles.badge}><Ionicons name={notificationIcon(item.kind)} size={20} color={notificationTint(item.kind)} /></View>
          )}
          {person ? <View style={styles.kind}><Ionicons name={notificationIcon(item.kind)} size={11} color={notificationTint(item.kind)} /></View> : null}
        </View>
        <Text style={styles.text} numberOfLines={3}>
          {person ? <Text style={styles.who}>{whoDidIt(item)} </Text> : null}
          {what}
          <Text style={styles.time}>{"  "}{time}</Text>
        </Text>
      </PressableScale>
      {onFollowBack ? <Button label="Follow back" size="sm" variant="secondary" onPress={onFollowBack} accessibilityHint={`Follows ${item.actor?.name}`} testID={`notification-follow-${item.id}`} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { paddingVertical: spacing.xs, paddingBottom: layout.scrollEnd },
  prompt: { paddingHorizontal: layout.gutter },
  none: { flexGrow: 1 },
  heading: { paddingHorizontal: layout.gutter, paddingTop: spacing.md, paddingBottom: spacing.xs },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: layout.gutter },
  row: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 64, paddingVertical: spacing.sm },
  badge: { width: avatar.md, height: avatar.md, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", backgroundColor: color.panel },
  kind: { position: "absolute", right: -3, bottom: -3, width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: color.panel, borderWidth: 2, borderColor: color.canvas },
  text: { ...textStyles.body, color: color.text, flex: 1 },
  who: { ...weight.semibold },
  time: { ...textStyles.meta, color: color.textSecondary },
});

import { useRouter } from "expo-router";
import React, { useState } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { messageWithRoute, threadRoute } from "@/src/components/messages/parts";
import { NotificationBell } from "@/src/components/notifications/NotificationBell";
import { PeoplePickerSheet } from "@/src/components/messages/PeoplePicker";
import { ThreadRow } from "@/src/components/messages/ThreadRow";
import { PushPrompt } from "@/src/components/notifications/PushPrompt";
import { useToast } from "@/src/components/ToastProvider";
import { AppText, EmptyState, ErrorState, Header, IconButton, LoadingState, SearchField } from "@/src/components/ui";
import { useScrollToTopOnTabPress } from "@/src/navigation/useScrollToTopOnTabPress";
import { useData } from "@/src/store/DataContext";
import { color, layout, spacing } from "@/src/theme";
import type { ChatProfile } from "@/src/types/messages";

/** Messages tab home: search, conversations newest first, and New message. */
export function InboxScreen() {
  const router = useRouter();
  const { listThreads, messagesReady, messagesFailed, refreshMessages, chatPeople, setThreadMuted, deleteThread } = useData();
  const { showToast } = useToast();
  const [query, setQuery] = useState("");
  const [picker, setPicker] = useState(false);
  const pending = React.useRef<ChatProfile | null>(null);
  const list = React.useRef<FlatList>(null);
  useScrollToTopOnTabPress(() => list.current?.scrollToOffset({ offset: 0, animated: true }));
  const all = listThreads();
  const rows = query ? listThreads(query) : all;

  const pick = (p: ChatProfile) => {
    pending.current = p;
    setPicker(false);
  };
  // Navigate once the sheet has gone, so the conversation never slides in under a closing sheet.
  const afterPicker = () => {
    const p = pending.current;
    pending.current = null;
    if (p) router.push(messageWithRoute(p.id));
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="messages-inbox">
      <Header title="Messages" right={(
        <>
          <NotificationBell />
          <IconButton icon="create-outline" size={layout.headerIcon} label="New message" onPress={() => setPicker(true)} testID="messages-new" />
        </>
      )} />
      {messagesFailed ? (
        <ErrorState title="Couldn't load your messages" message="Check your connection and try again." action={{ label: "Try again", onPress: refreshMessages, testID: "messages-retry" }} />
      ) : !messagesReady ? (
        <LoadingState label="Loading messages…" />
      ) : all.length === 0 ? (
        <EmptyState
          fill
          icon="chatbubbles-outline"
          title="No conversations yet"
          message="Send a beat, a kit or an offer to anyone on BeatHUB."
          action={{ label: "New message", onPress: () => setPicker(true), testID: "messages-empty-new" }}
        />
      ) : (
        <FlatList
          ref={list}
          data={rows}
          keyExtractor={(s) => s.thread.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <View style={styles.search}>
              <SearchField value={query} onChange={setQuery} placeholder="Search messages" label="Search messages" testID="messages-search" />
              <PushPrompt />
            </View>
          }
          ListEmptyComponent={<AppText variant="body" tone="secondary" align="center" style={styles.none}>No conversations match “{query}”.</AppText>}
          renderItem={({ item, index }) => (
            <ThreadRow
              summary={item}
              index={index}
              onOpen={() => router.push(threadRoute(item.thread.id))}
              onToggleMute={() => {
                setThreadMuted(item.thread.id, !item.thread.muted).then(
                  () => showToast(item.thread.muted ? `Unmuted ${item.peer.name}` : `Muted ${item.peer.name}`, "success"),
                  () => showToast("Couldn't change that. Try again.", "error"),
                );
              }}
              onDelete={() => {
                deleteThread(item.thread.id).then(
                  () => showToast(`Deleted your chat with ${item.peer.name}`, "info"),
                  () => showToast("Couldn't delete that chat. Try again.", "error"),
                );
              }}
            />
          )}
          contentContainerStyle={styles.list}
          testID="messages-list"
        />
      )}
      <PeoplePickerSheet
        visible={picker}
        onClose={() => setPicker(false)}
        onPick={pick}
        people={chatPeople}
        recentIds={all.map((s) => s.peer.id)}
        onDismissed={afterPicker}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  flex: { flex: 1 },
  search: { paddingHorizontal: layout.gutter, paddingTop: spacing.xs, paddingBottom: spacing.sm },
  list: { paddingBottom: layout.scrollEnd },
  none: { paddingVertical: spacing["2xl"], paddingHorizontal: layout.gutter },
});

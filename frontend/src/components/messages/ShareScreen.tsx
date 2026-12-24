import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import { ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AttachmentCard } from "@/src/components/messages/AttachmentCard";
import { MESSAGES_HOME, ShareKind, threadRoute } from "@/src/components/messages/parts";
import { PeopleList } from "@/src/components/messages/PeoplePicker";
import { postAttachment } from "@/src/components/messages/postAttachment";
import { sendProblem } from "@/src/components/messages/problems";
import { useToast } from "@/src/components/ToastProvider";
import { EmptyState, Header, LoadingState, PressableScale } from "@/src/components/ui";
import { beatAttachment, demoAttachment, feedDemoAttachment, listingAttachment, serviceRequestAttachment } from "@/src/data/messageFixtures";
import type { Post } from "@/src/contracts/m1";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { color, layout, radius, spacing, textStyles } from "@/src/theme";
import type { ChatProfile, MessageAttachment } from "@/src/types/messages";

/**
 * "Send in chat" from the feed or a Shop listing: preview the card, add an optional note, pick a
 * person. The card is sent and the conversation opens. Sharing outside BeatHUB stays one row away.
 */
export function ShareScreen({ kind, id, pkg }: { kind: ShareKind; id: string; pkg?: string }) {
  const router = useRouter();
  const { getListing, demos, chatPeople, listThreads, openThreadWith, sendMessage, messagesReady, sandboxAuth, getPost, loadListing, recordShare } = useData();
  const { showToast } = useToast();
  const { user } = useApp();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  // On a live session the item may not be on this phone yet, for example from a link.
  const live = sandboxAuth !== null;
  const [post, setPost] = useState<Post | null>(null);
  const [looking, setLooking] = useState(live);
  React.useEffect(() => {
    if (!live) return;
    let current = true;
    const find = kind === "beat" || kind === "demo" ? getPost(id).then((found) => { if (current) setPost(found); }) : loadListing(id);
    find.catch(() => undefined).then(() => { if (current) setLooking(false); });
    return () => { current = false; };
  }, [getPost, id, kind, live, loadListing]);

  const attachment = useMemo<MessageAttachment | null>(() => {
    if (live && (kind === "beat" || kind === "demo")) return post ? postAttachment(post) : null;
    if (kind === "beat") return beatAttachment(id, getListing(id));
    if (kind === "service") {
      const listing = getListing(id);
      const chosen = listing?.packages?.find((p) => p.id === pkg) ?? listing?.packages?.[0];
      return listing && chosen ? serviceRequestAttachment(listing, chosen.id) : null;
    }
    if (kind === "listing") {
      const listing = getListing(id);
      return listing ? listingAttachment(listing) : null;
    }
    const own = demos.find((d) => d.id === id);
    if (own) return demoAttachment({ id: own.id, title: own.notes.split("\n")[0] || `Demo on ${own.beatTitle}`, beatId: own.beatId, beatTitle: own.beatTitle, byline: "You" }, getListing(own.beatId));
    return feedDemoAttachment(id);
  }, [demos, getListing, id, kind, live, pkg, post]);

  // A service request goes to the provider: no picker, straight into that conversation.
  const owner = kind === "service" ? getListing(id)?.producerId : undefined;
  const provider = owner && owner !== user?.id ? owner : undefined;
  const sentService = React.useRef(false);
  const [unsent, setUnsent] = useState(false);
  React.useEffect(() => {
    if (!provider || !attachment || !messagesReady || sentService.current) return;
    sentService.current = true;
    openThreadWith(provider).then((threadId) => {
      sendMessage(threadId, { attachment }).catch((cause) => showToast(sendProblem(cause), "error"));
      router.replace(threadRoute(threadId));
    }, () => setUnsent(true));
  }, [attachment, messagesReady, openThreadWith, provider, router, sendMessage, showToast, unsent]);

  const close = () => (router.canGoBack() ? router.back() : router.replace(MESSAGES_HOME));

  const pick = async (person: ChatProfile) => {
    if (!attachment || busy) return;
    setBusy(true);
    const shared = () => { if (kind === "beat" || kind === "demo") recordShare(id, "chat"); };
    try {
      const threadId = await openThreadWith(person.id);
      const text = note.trim();
      void sendMessage(threadId, { attachment }).then(() => { shared(); return text ? sendMessage(threadId, { text }) : undefined; }).catch((cause) => showToast(sendProblem(cause), "error"));
      router.replace(threadRoute(threadId));
    } catch {
      showToast("Couldn't open that chat. Try again.", "error");
    } finally {
      setBusy(false);
    }
  };

  const shareOutside = () => {
    if (!attachment) return;
    Share.share({ message: `${attachment.title} on BeatHUB` }).catch(() => showToast("Sharing isn't available here.", "info"));
  };

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]} testID="messages-share">
      <Header title="Send in chat" onBack={close} backLabel="Close" />
      {unsent ? (
        <EmptyState
          fill
          icon="alert-circle-outline"
          title="Couldn't send your request"
          message="Check your connection and try again."
          action={{ label: "Try again", onPress: () => { sentService.current = false; setUnsent(false); } }}
        />
      ) : looking && !attachment ? (
        <LoadingState label="Opening…" />
      ) : provider && attachment ? (
        <LoadingState label="Sending your request…" />
      ) : !attachment ? (
        <EmptyState fill icon="alert-circle-outline" title="Nothing to send" message="That item is no longer available." action={{ label: "Go to Messages", onPress: () => router.replace(MESSAGES_HOME) }} />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
          <View style={styles.preview}>
            <AttachmentCard attachment={attachment} own={false} onOpen={() => undefined} testID="share-preview" />
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="Add a message (optional)"
              placeholderTextColor={color.outline}
              style={styles.note}
              maxLength={300}
              accessibilityLabel="Add a message"
              testID="share-note"
            />
          </View>
          <Text style={styles.section}>Send to</Text>
          <PeopleList people={chatPeople} onPick={(p) => void pick(p)} recentIds={listThreads().map((s) => s.peer.id)} testID="share-people" />
          <PressableScale onPress={shareOutside} accessibilityRole="button" accessibilityLabel="Share outside BeatHUB" style={styles.outside} testID="share-outside">
            <Ionicons name="share-outline" size={22} color={color.text} />
            <Text style={styles.outsideText}>Share outside BeatHUB</Text>
          </PressableScale>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  body: { paddingBottom: layout.scrollEnd },
  preview: { marginHorizontal: layout.gutter, marginBottom: spacing.lg, padding: spacing.md, borderRadius: radius.xl, backgroundColor: color.panel, gap: spacing.md },
  note: { ...textStyles.body, color: color.text, minHeight: layout.minTouch, paddingHorizontal: spacing.xs },
  section: { ...textStyles.meta, color: color.textSecondary, paddingHorizontal: layout.gutter, paddingBottom: spacing.sm },
  outside: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56, paddingHorizontal: layout.gutter, marginTop: spacing.sm },
  outsideText: { ...textStyles.row, color: color.text },
});

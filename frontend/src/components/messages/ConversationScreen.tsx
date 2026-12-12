import { Href, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, StyleSheet, Text, TextInput, View } from "react-native";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, { FadeIn, FadeOut, useAnimatedStyle } from "react-native-reanimated";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { AttachSheet } from "@/src/components/messages/AttachSheet";
import { Composer } from "@/src/components/messages/Composer";
import { GroupPosition, MessageBubble, TypingIndicator } from "@/src/components/messages/MessageBubble";
import { Avatar, dayLabel, MESSAGES_HOME, sameDay } from "@/src/components/messages/parts";
import { CartSheet } from "@/src/components/shop/CartSheet";
import { useShopRoutes } from "@/src/components/shop/routes";
import { useToast } from "@/src/components/ToastProvider";
import { EmptyState, IconButton, LoadingState } from "@/src/components/ui";
import { duration, easing, exit, haptic } from "@/src/motion";
import { beatRoute, demoRoute } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { avatar, color, layout, spacing, textStyles, weight } from "@/src/theme";
import type { ChatMessage, MessageAttachment } from "@/src/types/messages";

/** Messages from one sender this close together read as one run. */
const RUN_MS = 5 * 60_000;

type Row = { type: "day"; key: string; label: string } | { type: "msg"; key: string; message: ChatMessage; position: GroupPosition };

export function buildRows(messages: ChatMessage[], now: Date = new Date()): Row[] {
  const rows: Row[] = [];
  messages.forEach((m, i) => {
    const prev = messages[i - 1];
    const next = messages[i + 1];
    if (!prev || !sameDay(prev.createdAt, m.createdAt)) rows.push({ type: "day", key: `day_${m.id}`, label: dayLabel(m.createdAt, now) });
    const joins = (a?: ChatMessage) => !!a && a.senderId === m.senderId && sameDay(a.createdAt, m.createdAt) && Math.abs(Date.parse(a.createdAt) - Date.parse(m.createdAt)) < RUN_MS;
    const before = joins(prev);
    const after = joins(next);
    rows.push({ type: "msg", key: m.id, message: m, position: before && after ? "middle" : before ? "last" : after ? "first" : "single" });
  });
  return rows;
}

const SUB_IN = FadeIn.duration(duration.fast).easing(easing.enter);
const SUB_OUT = FadeOut.duration(exit(duration.fast)).easing(easing.exit);

/** One conversation: bubbles grouped by sender with day labels, rich cards, typing and the composer. */
export function ConversationScreen({ threadId }: { threadId: string }) {
  const router = useRouter();
  const shop = useShopRoutes();
  const insets = useSafeAreaInsets();
  const { user } = useApp();
  const { getThread, messagesReady, sendMessage, retryMessage, markRead, isTyping, respondToOffer, getListing, addToCart } = useData();
  const { showToast } = useToast();
  const summary = getThread(threadId);
  const [draft, setDraft] = useState("");
  const [sentKey, setSentKey] = useState(0);
  const [attach, setAttach] = useState(false);
  const [cart, setCart] = useState(false);
  const input = useRef<TextInput>(null);
  const seen = useRef<Set<string> | null>(null);
  if (seen.current === null && summary) seen.current = new Set(summary.thread.messages.map((m) => m.id));

  const messages = summary?.thread.messages;
  const typing = isTyping(threadId);
  const rows = useMemo(() => (messages ? buildRows(messages).reverse() : []), [messages]);

  // Reading the thread clears its unread marker, including replies that land while it is open.
  useEffect(() => {
    if (summary && summary.unread > 0) markRead(threadId);
  }, [markRead, summary, threadId]);

  // The composer rides the keyboard; the home-indicator inset folds away as it opens.
  const kb = useReanimatedKeyboardAnimation();
  const spacer = useAnimatedStyle(() => ({ height: Math.max(0, Math.abs(kb.height.value) - insets.bottom) }));

  const back = () => (router.canGoBack() ? router.back() : router.replace(MESSAGES_HOME));

  const send = useCallback(async (payload: { text?: string; attachment?: MessageAttachment }) => {
    try {
      await sendMessage(threadId, payload);
      setSentKey((k) => k + 1);
    } catch {
      showToast("Couldn't send that. Tap the message to retry.", "error");
    }
  }, [sendMessage, showToast, threadId]);

  const sendDraft = () => {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    void send({ text });
  };

  const open = (a: MessageAttachment) => {
    switch (a.kind) {
      case "beat":
        return router.push(beatRoute(a.beatId) as Href);
      case "demo":
        return router.push(demoRoute(a.demoId) as Href);
      default:
        return router.push(shop.listing(a.listingId));
    }
  };

  const acceptOffer = async (message: ChatMessage) => {
    const a = message.attachment;
    if (a?.kind !== "offer") return;
    const listing = getListing(a.listingId);
    if (!listing) {
      showToast("That listing is no longer in the Shop.", "error");
      return;
    }
    respondToOffer(threadId, message.id, true);
    haptic("success");
    try {
      await addToCart(listing, a.tierId, a.priceCents);
      setCart(true);
    } catch {
      showToast("Couldn't add it to your cart.", "error");
    }
  };

  const addAccepted = async (a: Extract<MessageAttachment, { kind: "offer" }>) => {
    const listing = getListing(a.listingId);
    if (!listing) return;
    await addToCart(listing, a.tierId, a.priceCents);
    setCart(true);
  };

  if (!summary) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]}>
        <View style={styles.header}><IconButton icon="chevron-back" size={layout.headerIcon} label="Back" onPress={back} style={styles.back} /></View>
        {messagesReady ? (
          <EmptyState fill icon="chatbubbles-outline" title="This conversation is gone" message="It may have been deleted on this device." action={{ label: "Back to Messages", onPress: () => router.replace(MESSAGES_HOME) }} />
        ) : (
          <LoadingState label="Opening…" />
        )}
      </SafeAreaView>
    );
  }

  const { peer } = summary;
  const viewerId = user?.id ?? "";

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="conversation">
      <View style={styles.header}>
        <IconButton icon="chevron-back" size={layout.headerIcon} label="Back to Messages" onPress={back} style={styles.back} testID="conversation-back" />
        <Avatar profile={peer} size={avatar.sm} />
        <View style={styles.title}>
          <Text style={styles.name} numberOfLines={1} accessibilityRole="header">{peer.name}</Text>
          <Animated.Text key={typing ? "typing" : "handle"} entering={SUB_IN} exiting={SUB_OUT} style={[styles.sub, typing && styles.subTyping]} numberOfLines={1}>
            {typing ? "typing…" : peer.handle}
          </Animated.Text>
        </View>
      </View>

      <FlatList
        inverted
        data={rows}
        keyExtractor={(r) => r.key}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.list}
        ListHeaderComponent={typing ? <TypingIndicator name={peer.name} /> : null}
        ListEmptyComponent={
          <View style={styles.start}>
            <Avatar profile={peer} size={avatar.xl} />
            <Text style={styles.startName}>{peer.name}</Text>
            <Text style={styles.startSub}>Say hi, or tap + to send a beat, a listing or an offer.</Text>
          </View>
        }
        renderItem={({ item }) => {
          if (item.type === "day") return <Text style={styles.day} accessibilityRole="header">{item.label}</Text>;
          const m = item.message;
          const own = m.senderId === viewerId;
          const a = m.attachment;
          const offer = a?.kind === "offer" ? a : null;
          const buyer = offer ? getListing(offer.listingId)?.producerId !== viewerId : false;
          return (
            <MessageBubble
              message={m}
              own={own}
              position={item.position}
              animateIn={!seen.current?.has(m.id)}
              onRetry={() => void retryMessage(threadId, m.id)}
              card={a ? {
                onOpen: () => open(a),
                onAccept: offer && !own ? () => void acceptOffer(m) : undefined,
                onDecline: offer && !own ? () => respondToOffer(threadId, m.id, false) : undefined,
                onAddToCart: offer && own && buyer && offer.state === "accepted" ? () => void addAccepted(offer) : undefined,
                testID: `card-${m.id}`,
              } : undefined}
            />
          );
        }}
        testID="conversation-list"
      />

      <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
        <Composer ref={input} value={draft} onChange={setDraft} onSend={sendDraft} onAttach={() => setAttach(true)} sentKey={sentKey} peerName={peer.name.split(" ")[0]} />
      </View>
      <Animated.View style={spacer} />

      <AttachSheet visible={attach} onClose={() => setAttach(false)} peerId={peer.id} viewerId={user?.id ?? null} onSend={(attachment) => void send({ attachment })} />
      <CartSheet visible={cart} onClose={() => setCart(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: layout.headerHeight, paddingHorizontal: layout.gutter },
  back: { marginLeft: -spacing.md, marginRight: -spacing.xs },
  title: { flex: 1 },
  name: { ...textStyles.heading, color: color.text },
  sub: { ...textStyles.meta, color: color.textSecondary },
  subTyping: { color: color.primary },
  list: { paddingTop: spacing.sm, paddingBottom: spacing.md },
  day: { ...textStyles.count, ...weight.medium, color: color.outline, alignSelf: "center", paddingVertical: spacing.md },
  start: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing["3xl"], paddingHorizontal: spacing["2xl"] },
  startName: { ...textStyles.heading, color: color.text },
  startSub: { ...textStyles.caption, color: color.textSecondary, textAlign: "center" },
  composer: { backgroundColor: color.canvas, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.divider },
});

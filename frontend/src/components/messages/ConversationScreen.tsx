import { useIsFocused } from "@react-navigation/native";
import { Href, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, StyleSheet, Text, TextInput, View } from "react-native";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, { FadeIn, FadeOut, useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SafeArea } from "@/src/components/ui/SafeArea";

import { AttachSheet } from "@/src/components/messages/AttachSheet";
import { Composer } from "@/src/components/messages/Composer";
import { GroupPosition, MessageBubble, TypingIndicator } from "@/src/components/messages/MessageBubble";
import { Avatar, dayLabel, MESSAGES_HOME, sameDay } from "@/src/components/messages/parts";
import { CartSheet } from "@/src/components/shop/CartSheet";
import { useShopRoutes } from "@/src/components/shop/routes";
import { sendProblem } from "@/src/components/messages/problems";
import { PersonMenu } from "@/src/components/safety/PersonMenu";
import { ReportSheet } from "@/src/components/safety/ReportSheet";
import { useToast } from "@/src/components/ToastProvider";
import { Button, EmptyState, ErrorState, IconButton, LoadingState } from "@/src/components/ui";
import { duration, easing, exit, haptic } from "@/src/motion";
import { beatRoute, demoRoute } from "@/src/navigation/routes";
import { useAppActive } from "@/src/hooks/useAppActive";
import { showingConversation } from "@/src/notifications/push";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { avatar, color, layout, spacing, textStyles, weight } from "@/src/theme";
import type { ChatMessage, MessageAttachment, OfferAnswer } from "@/src/types/messages";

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
  const {
    getThread, threadStatus, watchThread, reloadThread, hasOlderMessages, loadOlderMessages, noteTyping,
    sendMessage, retryMessage, markRead, isTyping, respondToOffer, getListing, loadListing, addToCart,
  } = useData();
  const { showToast } = useToast();
  const summary = getThread(threadId);
  const status = threadStatus(threadId);
  const [draft, setDraft] = useState("");
  const [sentKey, setSentKey] = useState(0);
  const [attach, setAttach] = useState(false);
  const [cart, setCart] = useState(false);
  const [menu, setMenu] = useState(false);
  const [picking, setPicking] = useState(false);
  const [reported, setReported] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [answering, setAnswering] = useState<string | null>(null);
  const input = useRef<TextInput>(null);
  const seen = useRef<Set<string> | null>(null);
  const opened = useRef(new Date().toISOString());
  // Only messages that arrive while the conversation is open animate in, not the history.
  if (seen.current === null && summary && status === "ready") seen.current = new Set(summary.thread.messages.map((m) => m.id));

  const messages = summary?.thread.messages;
  const typing = isTyping(threadId);
  const rows = useMemo(() => (messages ? buildRows(messages).reverse() : []), [messages]);

  useEffect(() => watchThread(threadId), [threadId, watchThread]);

  // Reading the thread clears its unread marker, including replies that land while it is open. A
  // screen left behind another tab, or an app in the background, has not been read.
  const focused = useIsFocused();
  const active = useAppActive();
  useEffect(() => (focused ? showingConversation(threadId) : undefined), [focused, threadId]);
  const unread = summary?.unread ?? 0;
  useEffect(() => {
    if (focused && active && status === "ready" && unread > 0) markRead(threadId);
  }, [active, focused, markRead, status, threadId, unread]);

  // The composer rides the keyboard; the home-indicator inset folds down to a small gap as it opens.
  const kb = useReanimatedKeyboardAnimation();
  const composerPad = Math.max(insets.bottom, spacing.sm);
  const spacer = useAnimatedStyle(() => ({ height: Math.max(0, Math.abs(kb.height.value) + spacing.sm - composerPad) }));

  const back = () => (router.canGoBack() ? router.back() : router.replace(MESSAGES_HOME));

  const send = useCallback(async (payload: { text?: string; attachment?: MessageAttachment }) => {
    try {
      await sendMessage(threadId, payload);
      setSentKey((k) => k + 1);
    } catch (cause) {
      showToast(sendProblem(cause), "error");
    }
  }, [sendMessage, showToast, threadId]);

  const retry = (messageId: string) => { retryMessage(threadId, messageId).catch((cause) => showToast(sendProblem(cause), "error")); };

  const loadOlder = () => { loadOlderMessages(threadId).catch(() => showToast("Couldn't load older messages.", "error")); };

  const write = (text: string) => {
    setDraft(text);
    if (text.trim()) noteTyping(threadId);
  };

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

  type Deal = Extract<MessageAttachment, { kind: "offer" | "service_request" }>;
  const isBuyer = (a: Deal) => (a.buyerId ? a.buyerId === user?.id : getListing(a.listingId)?.producerId !== user?.id);

  const addAccepted = async (a: Deal) => {
    try {
      const listing = getListing(a.listingId) ?? await loadListing(a.listingId);
      if (!listing) {
        showToast("That listing is no longer in the Shop.", "error");
        return;
      }
      await addToCart(listing, a.kind === "offer" ? a.tierId : a.packageId, { priceCents: a.priceCents, offerId: a.offerId });
      setCart(true);
    } catch {
      showToast("Couldn't add it to your cart.", "error");
    }
  };

  const answer = async (message: ChatMessage, a: Deal, choice: OfferAnswer) => {
    if (answering) return;
    setAnswering(message.id);
    try {
      await respondToOffer(threadId, message.id, choice);
      if (choice === "accepted") haptic("success");
    } catch (cause) {
      showToast(sendProblem(cause), "error");
      return;
    } finally {
      setAnswering(null);
    }
    if (choice === "accepted" && isBuyer(a)) await addAccepted(a);
  };

  if (!summary || status === "missing" || (status !== "ready" && summary.thread.messages.length <= 1)) {
    return (
      <SafeArea style={styles.root} edges={["top"]}>
        <View style={styles.header}><IconButton icon="chevron-back" size={layout.headerIcon} label="Back" onPress={back} style={styles.back} /></View>
        {status === "error" ? (
          <ErrorState title="Couldn't open this conversation" message="Check your connection and try again." action={{ label: "Try again", onPress: () => reloadThread(threadId), testID: "conversation-retry" }} />
        ) : status !== "loading" ? (
          <EmptyState fill icon="chatbubbles-outline" title="This conversation is gone" message="It was deleted or is no longer available." action={{ label: "Back to Messages", onPress: () => router.replace(MESSAGES_HOME) }} />
        ) : (
          <LoadingState label="Opening…" />
        )}
      </SafeArea>
    );
  }

  const { peer } = summary;
  const viewerId = user?.id ?? "";
  const person = { id: peer.id, handle: peer.handle.replace(/^@/, ""), displayName: peer.name };
  const canReport = (m: ChatMessage) => m.senderId !== viewerId && !m.removed;

  return (
    <SafeArea style={styles.root} edges={["top"]} testID="conversation">
      <View style={styles.header}>
        <IconButton icon="chevron-back" size={layout.headerIcon} label="Back to Messages" onPress={back} style={styles.back} testID="conversation-back" />
        <Avatar profile={peer} size={avatar.sm} />
        <View style={styles.title}>
          <Text style={styles.name} numberOfLines={1} accessibilityRole="header">{peer.name}</Text>
          <Animated.Text key={typing ? "typing" : "handle"} entering={SUB_IN} exiting={SUB_OUT} style={[styles.sub, typing && styles.subTyping]} numberOfLines={1}>
            {typing ? "typing…" : peer.handle}
          </Animated.Text>
        </View>
        <IconButton icon="ellipsis-horizontal" size={layout.headerIcon} label={`Options for ${peer.name}`} onPress={() => setMenu(true)} testID="conversation-menu" />
      </View>
      {picking ? (
        <View style={styles.picking} accessibilityLiveRegion="polite">
          <Text style={styles.pickingText}>Tap the message to report.</Text>
          <Button label="Cancel" variant="link" size="sm" onPress={() => setPicking(false)} testID="report-pick-cancel" />
        </View>
      ) : null}

      <FlatList
        inverted
        data={rows}
        keyExtractor={(r) => r.key}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.list}
        onEndReached={hasOlderMessages(threadId) ? loadOlder : undefined}
        onEndReachedThreshold={0.4}
        ListFooterComponent={hasOlderMessages(threadId) ? <LoadingState fill={false} label="Loading older messages…" /> : null}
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
          // A request in the fixture demo has no state and can't be answered.
          const deal = a?.kind === "offer" || (a?.kind === "service_request" && a.state) ? a : null;
          const received = deal && !own;
          return (
            <MessageBubble
              message={m}
              own={own}
              position={item.position}
              animateIn={seen.current !== null && !seen.current.has(m.id) && m.createdAt > opened.current}
              onRetry={() => retry(m.id)}
              onPick={picking && canReport(m) ? () => { setPicking(false); setReported(m.id); setReporting(true); } : undefined}
              card={a ? {
                onOpen: () => open(a),
                onAccept: received ? () => void answer(m, deal, "accepted") : undefined,
                onDecline: received ? () => void answer(m, deal, "declined") : undefined,
                onWithdraw: deal?.offerId && own ? () => void answer(m, deal, "withdrawn") : undefined,
                busy: answering === m.id,
                onAddToCart: deal?.state === "accepted" && (own || deal.offerId) && isBuyer(deal) ? () => void addAccepted(deal) : undefined,
                testID: `card-${m.id}`,
              } : undefined}
            />
          );
        }}
        testID="conversation-list"
      />

      <View style={[styles.composer, { paddingBottom: composerPad }]}>
        <Composer ref={input} value={draft} onChange={write} onSend={sendDraft} onAttach={() => setAttach(true)} sentKey={sentKey} peerName={peer.name.split(" ")[0]} />
      </View>
      <Animated.View style={spacer} />

      <AttachSheet visible={attach} onClose={() => setAttach(false)} peerId={peer.id} peerName={peer.name.split(" ")[0]} viewerId={user?.id ?? null} onSend={(attachment) => void send({ attachment })} />
      <PersonMenu person={person} visible={menu} onClose={() => setMenu(false)} onReportMessage={summary.thread.messages.some(canReport) ? () => setPicking(true) : undefined} />
      <ReportSheet subject={reported ? { type: "message", id: reported, person } : null} visible={reporting} onClose={() => setReporting(false)} />
      <CartSheet visible={cart} onClose={() => setCart(false)} />
    </SafeArea>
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
  picking: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: layout.gutter },
  pickingText: { ...textStyles.caption, color: color.textSecondary },
  list: { paddingTop: spacing.sm, paddingBottom: spacing.md },
  day: { ...textStyles.count, ...weight.medium, color: color.outline, alignSelf: "center", paddingVertical: spacing.md },
  start: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing["3xl"], paddingHorizontal: spacing["2xl"] },
  startName: { ...textStyles.heading, color: color.text },
  startSub: { ...textStyles.caption, color: color.textSecondary, textAlign: "center" },
  composer: { backgroundColor: color.canvas, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.divider },
});

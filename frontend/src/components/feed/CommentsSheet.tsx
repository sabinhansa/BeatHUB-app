import { Ionicons } from "@expo/vector-icons";
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Reanimated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AnimatedIconSwap, AppText, PressableScale, StaggerItem } from "@/src/components/ui";
import type { Post } from "@/src/contracts/m1";
import { formatCount, pluralize } from "@/src/feed/format";
import { initialOf } from "@/src/feed/postText";
import { useReduceMotion } from "@/src/hooks/useAccessibilitySettings";
import { curve, duration, exit, haptic, hit, rubberBand, useChangePulse, usePulse } from "@/src/motion";
import { useData } from "@/src/store/DataContext";
import { cleanCommentText, COMMENT_MAX_LENGTH } from "@/src/store/useCommentsState";
import type { CommentThread, CommentView } from "@/src/types/comments";
import { avatar, color, feedLayout, layout, radius, spacing, textStyles, weight } from "@/src/theme";

// Gesture-driven, so the sheet runs on React Native's Animated with the contract's curves (as ModalSheet).
const ENTER = Easing.bezier(...curve.enter);
const EXIT = Easing.bezier(...curve.exit);
const MOVE = Easing.bezier(...curve.move);
/** Share of the window the sheet covers, like TikTok: the post stays visible above it. */
const SHEET_RATIO = 0.72;
const AVATAR = avatar.sm;
const REPLY_AVATAR = avatar.meta;

/** Muted discs for avatars: one per person, no gradients. */
const AVATAR_TONES = ["#3A2C55", "#2C3D4F", "#4A2E3C", "#2F4434", "#4D3F25", "#33304F"];

function toneFor(id: string): string {
  let seed = 0;
  for (let index = 0; index < id.length; index += 1) seed = (seed + id.charCodeAt(index)) % 997;
  return AVATAR_TONES[seed % AVATAR_TONES.length];
}

/** "now", "5m", "3h", "2d", "4w". */
export function commentAge(iso: string, now: number = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return days < 7 ? `${days}d` : `${Math.floor(days / 7)}w`;
}

function announce(message: string) {
  void AccessibilityInfo.announceForAccessibility(message);
}

interface RowProps {
  comment: CommentView;
  reply?: boolean;
  index: number;
  onLike: (comment: CommentView) => void;
  onReply: (comment: CommentView) => void;
}

/** One comment: avatar, name, text, age and Reply, with the like heart on the right. */
const CommentRow = memo(function CommentRow({ comment, reply, index, onLike, onReply }: RowProps) {
  const heartPulse = useChangePulse(comment.liked);
  const size = reply ? REPLY_AVATAR : AVATAR;
  return (
    <StaggerItem index={index} style={[styles.row, reply && styles.replyRow]} testID={`comment-${comment.id}`}>
      <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: toneFor(comment.authorId) }]}>
        <AppText variant={reply ? "count" : "label"} style={styles.avatarText} accessible={false}>{initialOf(comment.authorName)}</AppText>
      </View>
      <View style={styles.body} accessible accessibilityLabel={`${comment.authorName}${comment.byCreator ? ", creator" : ""}: ${comment.text}`}>
        <AppText variant="meta" tone="secondary" numberOfLines={1} style={styles.name}>
          {comment.authorName}
          {comment.byCreator ? <AppText variant="meta" style={styles.creator}>{"  Creator"}</AppText> : null}
        </AppText>
        <AppText variant="body" style={styles.text}>{comment.text}</AppText>
        <View style={styles.metaRow}>
          <AppText variant="meta" tone="secondary" testID={`comment-age-${comment.id}`}>
            {comment.pending ? "Posting" : commentAge(comment.createdAt)}
          </AppText>
          {!comment.pending ? (
            <Pressable
              onPress={() => onReply(comment)}
              hitSlop={{ top: 14, bottom: 14, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel={`Reply to ${comment.authorName}`}
              testID={`comment-reply-${comment.id}`}
            >
              <AppText variant="meta" tone="secondary" style={styles.replyAction}>Reply</AppText>
            </Pressable>
          ) : null}
        </View>
      </View>
      <PressableScale
        onPress={() => onLike(comment)}
        haptics="selection"
        disabled={comment.pending}
        style={styles.like}
        accessibilityRole="button"
        accessibilityLabel={comment.liked ? `Unlike comment by ${comment.authorName}` : `Like comment by ${comment.authorName}`}
        accessibilityState={{ selected: comment.liked }}
        accessibilityValue={{ text: pluralize(comment.likes, "like") }}
        testID={`comment-like-${comment.id}`}
      >
        <Reanimated.View style={heartPulse}>
          <AnimatedIconSwap
            icon={comment.liked ? "heart" : "heart-outline"}
            color={comment.liked ? color.primary : color.outline}
            size={18}
          />
        </Reanimated.View>
        {comment.likes > 0 ? (
          <AppText variant="count" tone="secondary" style={comment.liked ? styles.likedCount : undefined}>{formatCount(comment.likes)}</AppText>
        ) : null}
      </PressableScale>
    </StaggerItem>
  );
});

interface CommentsSheetProps {
  /** The post whose comments show. Kept while the sheet closes so the content does not vanish mid-exit. */
  post: Post | null;
  visible: boolean;
  onClose: () => void;
  onDismissed?: () => void;
}

/**
 * TikTok-style comments: a sheet over the lower 72% of the post, newest of your own first, then the
 * most liked. It rises with ease-out (220 ms) and leaves 20% faster with ease-in; dragging the header
 * down closes it and dragging up past the top rubber-bands. The composer is pinned to the bottom and
 * rides above the keyboard. Adding is optimistic: the row staggers in at the top and Send pulses
 * once it is stored.
 */
export function CommentsSheet({ post, visible, onClose, onDismissed }: CommentsSheetProps) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const { listComments, commentCountFor, addComment, setCommentLiked, commentsVersion } = useData();
  const [mounted, setMounted] = useState(visible);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<CommentView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const sendPulse = usePulse();
  const input = useRef<TextInput>(null);
  const list = useRef<FlatList<CommentThread>>(null);
  const progress = useRef(new Animated.Value(0)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const sheetHeight = Math.round(windowHeight * SHEET_RATIO);
  const heightRef = useRef(sheetHeight);
  heightRef.current = sheetHeight;
  const latest = useRef({ onClose, onDismissed, visible });
  latest.current = { onClose, onDismissed, visible };

  useEffect(() => {
    if (visible) {
      setMounted(true);
      drag.setValue(0);
      progress.stopAnimation();
      if (reduceMotion) progress.setValue(1);
      else Animated.timing(progress, { toValue: 1, duration: duration.base, easing: ENTER, useNativeDriver: true }).start();
      return;
    }
    if (!mounted) return;
    const finish = () => {
      if (latest.current.visible) return; // reopened while closing
      setMounted(false);
      setDraft("");
      setReplyTo(null);
      setError(null);
      latest.current.onDismissed?.();
    };
    progress.stopAnimation();
    if (reduceMotion) {
      progress.setValue(0);
      finish();
    } else {
      Animated.timing(progress, { toValue: 0, duration: exit(duration.base), easing: EXIT, useNativeDriver: true }).start(finish);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, reduceMotion]);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .failOffsetX([-24, 24])
        .activeOffsetY([-8, 8])
        // Down follows the finger; up past the resting top resists like iOS (rubber band).
        .onUpdate((event) => drag.setValue(event.translationY >= 0 ? event.translationY : rubberBand(event.translationY, heightRef.current)))
        .onEnd((event) => {
          if (event.translationY >= feedLayout.hubDismissDistance || event.velocityY >= feedLayout.hubDismissVelocity) {
            latest.current.onClose();
          } else {
            Animated.timing(drag, { toValue: 0, duration: duration.base, easing: MOVE, useNativeDriver: true }).start();
          }
        })
        .withTestId("comments-sheet-pan"),
    [drag],
  );

  const threads = useMemo(
    () => (post ? listComments(post.id, { creatorId: post.author.id }) : []),
    // commentsVersion: re-read after any add or like.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listComments, post, commentsVersion],
  );
  const total = post ? commentCountFor(post.id) : 0;

  const onLike = useCallback((comment: CommentView) => {
    setCommentLiked(comment.id, !comment.liked);
    announce(comment.liked ? "Like removed" : "Comment liked");
  }, [setCommentLiked]);

  const onReply = useCallback((comment: CommentView) => {
    // Replies attach to the top-level comment, like TikTok.
    setReplyTo(comment);
    setError(null);
    input.current?.focus();
  }, []);

  const clean = cleanCommentText(draft);
  const canSend = !!post && clean.length > 0 && !sending;

  const send = async () => {
    if (!post || !canSend) return;
    const parentId = replyTo ? replyTo.parentId ?? replyTo.id : null;
    const text = replyTo && replyTo.parentId ? `@${replyTo.authorHandle} ${clean}` : clean;
    setSending(true);
    setError(null);
    setDraft("");
    setReplyTo(null);
    if (!parentId) list.current?.scrollToOffset({ offset: 0, animated: !reduceMotion });
    try {
      await addComment(post.id, text, parentId);
      sendPulse.pulse();
      haptic("success");
      announce("Comment posted");
    } catch {
      setDraft(text);
      setError("Couldn't post that. Tap Send to try again.");
    } finally {
      setSending(false);
    }
  };

  if (!mounted || !post) return null;

  const translateY = Animated.add(progress.interpolate({ inputRange: [0, 1], outputRange: [sheetHeight, 0] }), drag);
  const title = total === 0 ? "Comments" : pluralize(total, "comment");
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.root}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: progress }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} importantForAccessibility="no" testID="comments-sheet-scrim" />
        </Animated.View>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.avoid} pointerEvents="box-none">
          <Animated.View
            style={[styles.sheet, { height: sheetHeight, transform: [{ translateY }] }]}
            accessibilityViewIsModal
            accessibilityLabel="Comments"
            onAccessibilityEscape={onClose}
            testID="comments-sheet"
          >
            <GestureDetector gesture={pan}>
              <View style={styles.header}>
                <View style={styles.handle} />
                <View style={styles.titleRow}>
                  <AppText variant="heading" style={styles.title} accessibilityRole="header" testID="comments-title">{title}</AppText>
                  <PressableScale onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Close comments" testID="comments-close">
                    <Ionicons name="close" size={layout.headerIcon} color={color.textSecondary} />
                  </PressableScale>
                </View>
              </View>
            </GestureDetector>
            <FlatList
              ref={list}
              data={threads}
              keyExtractor={(thread) => thread.comment.id}
              extraData={commentsVersion}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={threads.length === 0 ? styles.emptyContainer : styles.listContent}
              initialNumToRender={10}
              testID="comments-list"
              ListEmptyComponent={
                <View style={styles.empty} testID="comments-empty">
                  <Ionicons name="chatbubble-outline" size={28} color={color.outline} />
                  <AppText variant="row" align="center">No comments yet</AppText>
                  <AppText variant="caption" tone="secondary" align="center">Say what you hear in it.</AppText>
                </View>
              }
              // Rows stagger by position as the sheet opens; a new comment lands at 0 and rises in at once.
              renderItem={({ item, index }) => (
                <View>
                  <CommentRow comment={item.comment} index={index} onLike={onLike} onReply={onReply} />
                  {item.replies.map((replyItem, replyIndex) => (
                    <CommentRow key={replyItem.id} comment={replyItem} reply index={index + replyIndex + 1} onLike={onLike} onReply={onReply} />
                  ))}
                </View>
              )}
            />
            <View style={[styles.composerWrap, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
              {error ? (
                <AppText variant="meta" tone="error" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.notice} testID="comments-error">{error}</AppText>
              ) : null}
              {replyTo ? (
                <View style={styles.replyingRow} testID="comments-replying">
                  <AppText variant="meta" tone="secondary" numberOfLines={1} style={styles.flex}>Replying to {replyTo.authorName}</AppText>
                  <Pressable onPress={() => setReplyTo(null)} hitSlop={hit.slop} accessibilityRole="button" accessibilityLabel="Cancel reply" testID="comments-cancel-reply">
                    <Ionicons name="close-circle" size={18} color={color.outline} />
                  </Pressable>
                </View>
              ) : null}
              <View style={styles.composer}>
                <TextInput
                  ref={input}
                  value={draft}
                  onChangeText={(text) => { setDraft(text); if (error) setError(null); }}
                  placeholder={replyTo ? `Reply to ${replyTo.authorName}` : "Add a comment"}
                  placeholderTextColor={color.outline}
                  accessibilityLabel={replyTo ? `Reply to ${replyTo.authorName}` : "Add a comment"}
                  multiline
                  maxLength={COMMENT_MAX_LENGTH + 40}
                  style={styles.input}
                  returnKeyType="send"
                  blurOnSubmit
                  onSubmitEditing={() => void send()}
                  testID="comments-input"
                />
                <PressableScale
                  onPress={() => void send()}
                  disabled={!canSend}
                  style={styles.sendTarget}
                  accessibilityRole="button"
                  accessibilityLabel="Send comment"
                  accessibilityState={{ disabled: !canSend }}
                  testID="comments-send"
                >
                  <Reanimated.View style={[styles.send, canSend ? styles.sendOn : styles.sendOff, sendPulse.style]}>
                    <AnimatedIconSwap icon="arrow-up" size={20} color={canSend ? color.onPrimary : color.outline} />
                  </Reanimated.View>
                </PressableScale>
              </View>
            </View>
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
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
  row: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md, paddingLeft: layout.gutter, paddingRight: spacing.xs, paddingVertical: spacing.sm },
  replyRow: { paddingLeft: layout.gutter + AVATAR + spacing.md, paddingVertical: spacing.xs },
  avatar: { alignItems: "center", justifyContent: "center", marginTop: 2 },
  avatarText: { color: color.text },
  body: { flex: 1, gap: 2 },
  name: { ...weight.medium },
  creator: { color: color.primary, ...weight.semibold },
  text: { color: color.text },
  metaRow: { flexDirection: "row", alignItems: "center", gap: spacing.lg, marginTop: 2 },
  replyAction: { ...weight.semibold },
  like: { width: hit.min, minHeight: hit.min, alignItems: "center", justifyContent: "flex-start", paddingTop: spacing.xs, gap: 2 },
  likedCount: { color: color.primary },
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

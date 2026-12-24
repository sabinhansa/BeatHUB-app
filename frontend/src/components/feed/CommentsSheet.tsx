import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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

import { AnimatedIconSwap, AppText, ErrorState, LoadingState, PressableScale } from "@/src/components/ui";
import { ReportSheet, ReportSubject } from "@/src/components/safety/ReportSheet";
import type { Post } from "@/src/contracts/m1";
import { pluralize } from "@/src/feed/format";
import { useReduceMotion } from "@/src/hooks/useAccessibilitySettings";
import { curve, duration, exit, haptic, hit, rubberBand, usePulse } from "@/src/motion";
import { ContentRejectedError, toRepoError } from "@/src/repositories/sandboxRepository";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { cleanCommentText, COMMENT_MAX_LENGTH } from "@/src/store/useCommentsState";
import type { CommentThread, CommentView } from "@/src/types/comments";
import { color, feedLayout, layout, spacing } from "@/src/theme";
import { styles } from "./commentsStyles";
import { CommentRow } from "./CommentRow";

export { commentAge } from "./CommentRow";

// Gesture-driven, so the sheet runs on React Native's Animated with the contract's curves (as ModalSheet).
const ENTER = Easing.bezier(...curve.enter);
const EXIT = Easing.bezier(...curve.exit);
const MOVE = Easing.bezier(...curve.move);
/** Share of the window the sheet covers, like TikTok: the post stays visible above it. */
const SHEET_RATIO = 0.72;

function announce(message: string) {
  void AccessibilityInfo.announceForAccessibility(message);
}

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
  const { listComments, commentCountFor, addComment, setCommentLiked, commentsVersion, loadComments, loadMoreComments, commentsStatus, deleteComment, isBlocked } = useData();
  const { user } = useApp();
  const [reporting, setReporting] = useState<ReportSubject | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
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
    () => (post ? listComments(post.id, { creatorId: post.author.id }) : [])
      .filter(({ comment }) => !isBlocked(comment.authorId))
      .map((thread) => ({ ...thread, replies: thread.replies.filter((reply) => !isBlocked(reply.authorId)) })),
    // commentsVersion: re-read after any add or like.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listComments, post, commentsVersion, isBlocked],
  );
  const total = post ? commentCountFor(post.id) : 0;

  const onLike = useCallback((comment: CommentView) => {
    setCommentLiked(comment.id, !comment.liked);
    announce(comment.liked ? "Like removed" : "Comment liked");
  }, [setCommentLiked]);

  // Opening the sheet reads the newest comments again; the last ones stay on screen meanwhile.
  const postId = post?.id;
  useEffect(() => { if (visible && postId) loadComments(postId); }, [loadComments, postId, visible]);
  const status = postId ? commentsStatus(postId) : "ready";

  const onDelete = useCallback((comment: CommentView) => {
    setError(null);
    deleteComment(comment.postId, comment.id).then(
      () => announce("Comment deleted"),
      () => setError("Couldn't delete that. Try again."),
    );
  }, [deleteComment]);

  const onReply = useCallback((comment: CommentView) => {
    // Replies attach to the top-level comment, like TikTok.
    setReplyTo(comment);
    setError(null);
    input.current?.focus();
  }, []);

  const onReport = useCallback((comment: CommentView) => {
    setReporting({ type: "comment", id: comment.id, person: { id: comment.authorId, handle: comment.authorHandle, displayName: comment.authorName } });
    setReportOpen(true);
  }, []);
  const reportFor = (comment: CommentView) => (comment.authorId === user?.id ? undefined : onReport);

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
    } catch (cause) {
      setDraft(text);
      setError(cause instanceof ContentRejectedError
        ? "That comment breaks our community rules. Change it and send again."
        : toRepoError(cause).code === "rate_limited" ? "You're commenting very fast. Wait a minute and try again."
        : "Couldn't post that. Tap Send to try again.");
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
              onEndReached={() => { if (postId) loadMoreComments(postId); }}
              onEndReachedThreshold={0.5}
              testID="comments-list"
              ListEmptyComponent={status === "loading" ? (
                <LoadingState label="Loading comments…" fill={false} testID="comments-loading" />
              ) : status === "error" ? (
                <ErrorState title="Couldn't load comments" message="Check your connection and try again." action={{ label: "Try again", icon: "refresh", onPress: () => { if (postId) loadComments(postId); }, testID: "comments-retry" }} fill={false} testID="comments-load-error" />
              ) : (
                <View style={styles.empty} testID="comments-empty">
                  <Ionicons name="chatbubble-outline" size={28} color={color.outline} />
                  <AppText variant="row" align="center">No comments yet</AppText>
                  <AppText variant="caption" tone="secondary" align="center">Say what you hear in it.</AppText>
                </View>
              )}
              // Rows stagger by position as the sheet opens; a new comment lands at 0 and rises in at once.
              renderItem={({ item, index }) => (
                <View>
                  <CommentRow comment={item.comment} index={index} onLike={onLike} onReply={onReply} onDelete={onDelete} onReport={reportFor(item.comment)} />
                  {item.replies.map((replyItem, replyIndex) => (
                    <CommentRow key={replyItem.id} comment={replyItem} reply index={index + replyIndex + 1} onLike={onLike} onReply={onReply} onDelete={onDelete} onReport={reportFor(replyItem)} />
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
                  // Web gives a multiline field two rows; one line keeps the composer slim like native.
                  numberOfLines={Platform.OS === "web" ? 1 : undefined}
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
        {/* Inside this modal, because iOS can't open a second one next to it. */}
        <ReportSheet subject={reporting} visible={reportOpen} onClose={() => setReportOpen(false)} />
      </GestureHandlerRootView>
    </Modal>
  );
}

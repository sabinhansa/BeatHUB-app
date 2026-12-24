import React, { memo, useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Reanimated from "react-native-reanimated";

import { AnimatedIconSwap, AppText, PressableScale, StaggerItem } from "@/src/components/ui";
import { formatCount, pluralize } from "@/src/feed/format";
import { initialOf } from "@/src/feed/postText";
import { hit, useChangePulse } from "@/src/motion";
import type { CommentView } from "@/src/types/comments";
import { avatar, color, layout, spacing, weight } from "@/src/theme";
import { avatarTones } from "@/src/theme/palette";

const AVATAR = avatar.sm;
const REPLY_AVATAR = avatar.meta;

function toneFor(id: string): string {
  let seed = 0;
  for (let index = 0; index < id.length; index += 1) seed = (seed + id.charCodeAt(index)) % 997;
  return avatarTones[seed % avatarTones.length];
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

interface RowProps {
  comment: CommentView;
  reply?: boolean;
  index: number;
  onLike: (comment: CommentView) => void;
  onReply: (comment: CommentView) => void;
  onDelete: (comment: CommentView) => void;
  /** Absent on the viewer's own comments. */
  onReport?: (comment: CommentView) => void;
}

/** One comment: avatar, name, text, age and Reply, with the like heart on the right. */
export const CommentRow = memo(function CommentRow({ comment, reply, index, onLike, onReply, onDelete, onReport }: RowProps) {
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), 3000);
    return () => clearTimeout(timer);
  }, [confirming]);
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
          {onReport && !comment.pending ? (
            <Pressable
              onPress={() => onReport(comment)}
              hitSlop={{ top: 14, bottom: 14, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel={`Report comment by ${comment.authorName}`}
              testID={`comment-report-${comment.id}`}
            >
              <AppText variant="meta" tone="secondary" style={styles.replyAction}>Report</AppText>
            </Pressable>
          ) : null}
          {comment.canDelete && !comment.pending ? (
            <Pressable
              onPress={() => (confirming ? onDelete(comment) : setConfirming(true))}
              hitSlop={{ top: 14, bottom: 14, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel={confirming ? `Tap again to delete the comment by ${comment.authorName}` : `Delete comment by ${comment.authorName}`}
              testID={`comment-delete-${comment.id}`}
            >
              <AppText variant="meta" tone={confirming ? "error" : "secondary"} style={styles.replyAction}>{confirming ? "Tap to delete" : "Delete"}</AppText>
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

const styles = StyleSheet.create({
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
});

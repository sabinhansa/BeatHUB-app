import React from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { AppText, ModalSheet, SheetRow } from "@/src/components/ui";
import type { Beat, Post } from "@/src/contracts/m1";
import { beatIdOf, creatorLine, metadataLine, tagLine } from "@/src/feed/postText";
import { useScreenReader } from "@/src/hooks/useAccessibilitySettings";
import { color, layout, spacing } from "@/src/theme";

export interface PostHubActions {
  onLike: () => void;
  onShare: () => void;
  onSave: () => void;
  /** Absent on the viewer's own post. */
  onReport?: () => void;
  /** Absent on a video without a beat. */
  onMakeVideo?: () => void;
  onOpenDetails: () => void;
}

interface PostHubSheetProps extends PostHubActions {
  /** The post the hub is about (viewer-adjusted), or null while closed. */
  post: Post | null;
  parentBeat: Beat | null;
  visible: boolean;
  /** Whether the beat this post saves (itself, or a demo's source beat) is already saved. */
  saved: boolean;
  reported: boolean;
  /** One-line confirmation of the last action (Saved), announced politely. */
  status: string | null;
  onClose: () => void;
  /** After the sheet has gone: return focus to the post. */
  onDismissed: () => void;
}

/**
 * The post hub (issue 33): one compact sheet from a 450 ms hold or the rail's More button. Rows are
 * Share, Save beat (Save source beat on a demo), Make a video with this beat, Report and Open details; below them the full title,
 * caption, tags and metadata the feed clamps or leaves out. Like stays in the rail; with a screen
 * reader running it is also the first row here. Closes on swipe down, scrim tap or Back.
 */
export function PostHubSheet({ post, parentBeat, visible, saved, reported, status, onClose, onDismissed, ...actions }: PostHubSheetProps) {
  const screenReader = useScreenReader();
  if (!post) return null;
  const isDemo = post.kind === "demo";
  const saveLabel = isDemo ? (saved ? "Source beat saved" : "Save source beat") : saved ? "Saved" : "Save beat";
  const tags = tagLine(post);

  return (
    <ModalSheet visible={visible} onRequestClose={onClose} onDismissed={onDismissed} label={`Actions for ${post.title}`} testID="post-hub">
      {screenReader ? (
        <SheetRow
          icon={post.viewer.liked ? "heart" : "heart-outline"}
          active={post.viewer.liked}
          label={post.viewer.liked ? "Unlike" : "Like"}
          onPress={actions.onLike}
          testID="post-hub-like"
        />
      ) : null}
      <SheetRow icon="share-outline" label="Share" onPress={actions.onShare} accessibilityHint="Opens the system share sheet" testID="post-hub-share" />
      {beatIdOf(post) ? (
        <SheetRow
          icon={saved ? "bookmark" : "bookmark-outline"}
          active={saved}
          label={saveLabel}
          onPress={actions.onSave}
          accessibilityHint={isDemo ? "Saves the beat this post uses to Profile" : "Saves this beat to Profile"}
          testID="post-hub-save"
        />
      ) : null}
      {actions.onMakeVideo ? <SheetRow icon="videocam-outline" label="Make a video with this beat" onPress={actions.onMakeVideo} testID="post-hub-video" /> : null}
      {actions.onReport ? (
        <SheetRow
          icon={reported ? "flag" : "flag-outline"}
          active={reported}
          label={reported ? "Reported" : "Report"}
          onPress={actions.onReport}
          testID="post-hub-report"
        />
      ) : null}
      <SheetRow icon="information-circle-outline" label="Open details" onPress={actions.onOpenDetails} testID="post-hub-details" />
      {status ? (
        <AppText variant="meta" tone="secondary" style={styles.status} accessibilityLiveRegion="polite" testID="post-hub-status">
          {status}
        </AppText>
      ) : null}

      <View style={styles.divider} />
      <ScrollView style={styles.detailsScroll} contentContainerStyle={styles.details} testID="post-hub-details-text">
        <AppText variant="heading" testID="post-hub-title">{post.title}</AppText>
        <AppText variant="caption" tone="secondary">{creatorLine(post, parentBeat)}</AppText>
        {post.caption ? <AppText variant="caption" testID="post-hub-caption">{post.caption}</AppText> : null}
        {tags ? <AppText variant="meta" tone="secondary">{tags}</AppText> : null}
        <AppText variant="meta" tone="muted" testID="post-hub-meta">{metadataLine(post, parentBeat)}</AppText>
      </ScrollView>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  status: { paddingHorizontal: layout.gutter, paddingTop: spacing.xs },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: color.divider, marginHorizontal: layout.gutter, marginVertical: spacing.sm },
  detailsScroll: { flexGrow: 0 },
  details: { paddingHorizontal: layout.gutter, paddingBottom: spacing.sm, gap: spacing.xs },
});

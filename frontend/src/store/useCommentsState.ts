// Comments slice of DataContext (lane E). DataProvider spreads this into `useData()`, so the feed
// reads and writes comments only through the data boundary. Seeded comments come from fixtures;
// comments added here and the viewer's comment likes persist in the mock repository.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { fixtureCommentsFor } from "@/src/data/commentFixtures";
import { mockRepository, MockRepository } from "@/src/repositories/mockRepository";
import type { SessionUser } from "@/src/types";
import type { CommentThread, CommentView, PostComment } from "@/src/types/comments";

/** Longest comment the composer accepts. */
export const COMMENT_MAX_LENGTH = 300;

export interface CommentAuthorHint {
  /** The post's creator, so their comments and replies carry the Creator label. */
  creatorId?: string;
}

export type CommentsStatus = "loading" | "ready" | "error";

export interface CommentsState {
  /** Reads a post's newest comments from the server. Does nothing on fixtures, which hold them all. */
  loadComments: (postId: string) => void;
  loadMoreComments: (postId: string) => void;
  commentsStatus: (postId: string) => CommentsStatus;
  /** Optimistic. Rejects, with the comment back in place, when it could not be deleted. */
  deleteComment: (postId: string, commentId: string) => Promise<void>;
  /** Threads for a post: the viewer's newest comments first, then the most liked. */
  listComments: (postId: string, hint?: CommentAuthorHint) => CommentThread[];
  /** Every comment and reply on a post. The feed rail shows this. */
  commentCountFor: (postId: string) => number;
  /** Optimistic: the comment is in the list before storage confirms it. Rejects (and rolls back) on failure. */
  addComment: (postId: string, text: string, parentId?: string | null) => Promise<PostComment>;
  setCommentLiked: (commentId: string, liked: boolean) => void;
  /** Bumps whenever comments change, for lists that memoise rows (FlatList extraData). */
  commentsVersion: number;
}

/** Forgiving input: trims, collapses runs of spaces and blank lines, caps the length. */
export function cleanCommentText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, COMMENT_MAX_LENGTH);
}

function localId(): string {
  return `cm_local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function useCommentsState(user: SessionUser | null, repository: MockRepository = mockRepository): CommentsState {
  const userId = user?.id ?? null;
  const [added, setAdded] = useState<PostComment[]>([]);
  const [pending, setPending] = useState<Set<string>>(() => new Set());
  const [likedIds, setLikedIds] = useState<Set<string>>(() => new Set());
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((value) => value + 1), []);
  const likedRef = useRef(likedIds);
  likedRef.current = likedIds;

  useEffect(() => {
    let active = true;
    repository.loadComments(userId).then(
      (snapshot) => {
        if (!active) return;
        // Keep any optimistic rows added before storage answered.
        setAdded((current) => {
          const ids = new Set(snapshot.added.map((item) => item.id));
          return [...current.filter((item) => !ids.has(item.id)), ...snapshot.added];
        });
        setLikedIds(new Set(snapshot.likedIds));
        bump();
      },
      (cause) => console.warn("[comments] Failed to load", cause),
    );
    return () => { active = false; };
  }, [bump, repository, userId]);

  const allFor = useCallback(
    (postId: string): PostComment[] => [...added.filter((item) => item.postId === postId), ...fixtureCommentsFor(postId)],
    [added],
  );

  const listComments = useCallback<CommentsState["listComments"]>((postId, hint) => {
    const mine = (item: PostComment) => (userId !== null && item.authorId === userId) || item.id.startsWith("cm_local_");
    const view = (item: PostComment): CommentView => {
      const liked = likedIds.has(item.id);
      return {
        ...item,
        likes: item.likes + (liked ? 1 : 0),
        liked,
        byCreator: !!hint?.creatorId && item.authorId === hint.creatorId,
        pending: pending.has(item.id) || undefined,
        canDelete: mine(item) && added.includes(item),
      };
    };
    const all = allFor(postId);
    const tops = all
      .filter((item) => item.parentId === null)
      .sort((a, b) => {
        // The viewer's own comments sit on top, newest first; then the most liked.
        const am = mine(a), bm = mine(b);
        if (am !== bm) return am ? -1 : 1;
        if (am && bm) return a.createdAt < b.createdAt ? 1 : -1;
        return b.likes - a.likes || (a.createdAt < b.createdAt ? 1 : -1);
      });
    return tops.map((comment) => ({
      comment: view(comment),
      replies: all
        .filter((item) => item.parentId === comment.id)
        .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
        .map(view),
    }));
  }, [added, allFor, likedIds, pending, userId]);

  const commentCountFor = useCallback((postId: string) => allFor(postId).length, [allFor]);

  const addComment = useCallback<CommentsState["addComment"]>(async (postId, text, parentId = null) => {
    const clean = cleanCommentText(text);
    if (!clean) throw new Error("Write something first.");
    const comment: PostComment = {
      id: localId(),
      postId,
      parentId,
      authorId: user?.id ?? "guest",
      authorName: user?.name ?? "You",
      authorHandle: user?.handle ?? "you",
      text: clean,
      createdAt: new Date().toISOString(),
      likes: 0,
    };
    setAdded((current) => [comment, ...current]);
    setPending((current) => new Set(current).add(comment.id));
    bump();
    try {
      await repository.addComment(comment);
      return comment;
    } catch (cause) {
      setAdded((current) => current.filter((item) => item.id !== comment.id));
      throw cause;
    } finally {
      setPending((current) => {
        const next = new Set(current);
        next.delete(comment.id);
        return next;
      });
      bump();
    }
  }, [bump, repository, user]);

  const setCommentLiked = useCallback((commentId: string, liked: boolean) => {
    const previous = likedRef.current;
    const next = new Set(previous);
    if (liked) next.add(commentId);
    else next.delete(commentId);
    setLikedIds(next);
    bump();
    repository.setCommentLiked(userId, commentId, liked).catch(() => {
      setLikedIds(previous);
      bump();
    });
  }, [bump, repository, userId]);

  const deleteComment = useCallback<CommentsState["deleteComment"]>(async (_postId, commentId) => {
    // Seeded comments are part of the demo. Only comments added on this device can go.
    const remaining = await repository.deleteComment(commentId);
    setAdded(remaining);
    bump();
  }, [bump, repository]);

  return useMemo(
    () => ({
      listComments, commentCountFor, addComment, setCommentLiked, deleteComment, commentsVersion: version,
      loadComments: () => undefined, loadMoreComments: () => undefined, commentsStatus: () => "ready" as const,
    }),
    [addComment, commentCountFor, deleteComment, listComments, setCommentLiked, version],
  );
}

// The live side of the comments slice: the same `CommentsState` as the fixtures, read from and
// written to the server a page at a time (docs/feed.md). Newest threads first, as the server sends them.
import * as Crypto from "expo-crypto";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { CommentRecord, CommentThreadRecord } from "@/src/contracts/social";
import { SandboxRepositoryError } from "@/src/repositories/sandboxRepository";
import { cleanCommentText, CommentsState, CommentsStatus } from "@/src/store/useCommentsState";
import type { LiveSocialSession } from "@/src/store/useFollowsState";
import type { SessionUser } from "@/src/types";
import type { CommentView, PostComment } from "@/src/types/comments";

const PAGE = 20;

interface PostThreads {
  status: CommentsStatus;
  threads: CommentThreadRecord[];
  cursor: string | null;
  /** Every comment and reply on the post, as far as this device knows. */
  total: number;
}

const sizeOf = (threads: CommentThreadRecord[]) => threads.reduce((sum, thread) => sum + 1 + thread.replies.length, 0);

const toComment = (record: CommentRecord): PostComment => ({
  id: record.id,
  postId: record.postId,
  parentId: record.parentId,
  authorId: record.author.id,
  authorName: record.author.displayName,
  authorHandle: record.author.handle,
  text: record.text,
  createdAt: record.createdAt,
  likes: record.likes,
});

/** Applies `change` to one comment or reply. Returning null removes it (a thread takes its replies along). */
function patch(threads: CommentThreadRecord[], id: string, change: (record: CommentRecord) => CommentRecord | null): CommentThreadRecord[] {
  return threads.flatMap((thread) => {
    if (thread.id === id) {
      const next = change(thread);
      return next ? [{ ...next, replies: thread.replies }] : [];
    }
    if (!thread.replies.some((reply) => reply.id === id)) return [thread];
    return [{ ...thread, replies: thread.replies.flatMap((reply) => (reply.id === id ? change(reply) ?? [] : [reply])) }];
  });
}

function insert(threads: CommentThreadRecord[], record: CommentRecord): CommentThreadRecord[] {
  if (!record.parentId) return [{ ...record, replies: [] }, ...threads];
  return threads.map((thread) => (thread.id === record.parentId ? { ...thread, replies: [...thread.replies, record] } : thread));
}

export function useLiveComments(live: LiveSocialSession | null, user: SessionUser | null, serverCount: (postId: string) => number): CommentsState {
  const [posts, setPosts] = useState<Record<string, PostThreads>>({});
  const postsRef = useRef(posts);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [version, setVersion] = useState(0);
  const session = useRef(0);
  const reads = useRef<Record<string, number>>({});
  const likeTail = useRef(new Map<string, Promise<unknown>>());

  const write = useCallback((postId: string, change: (current: PostThreads) => PostThreads) => {
    const current = postsRef.current[postId] ?? { status: "loading", threads: [], cursor: null, total: serverCount(postId) };
    postsRef.current = { ...postsRef.current, [postId]: change(current) };
    setPosts(postsRef.current);
    setVersion((value) => value + 1);
  }, [serverCount]);

  // Nothing from one account stays readable for the next.
  useEffect(() => {
    session.current += 1;
    postsRef.current = {};
    likeTail.current = new Map();
    setPosts({});
    setPending(new Set());
  }, [live?.profileId, live?.social]);

  const read = useCallback((postId: string, cursor: string | null) => {
    if (!live) return;
    const mine = session.current;
    const turn = (reads.current[postId] ?? 0) + 1;
    reads.current[postId] = turn;
    const stale = () => mine !== session.current || reads.current[postId] !== turn;
    live.run(() => live.social.listComments(postId, { cursor, limit: PAGE })).then(
      (page) => {
        if (stale()) return;
        write(postId, (current) => {
          const kept = cursor ? current.threads : [];
          const seen = new Set(kept.map((thread) => thread.id));
          const threads = [...kept, ...page.items.filter((thread) => !seen.has(thread.id))];
          const total = page.nextCursor ? Math.max(serverCount(postId), sizeOf(threads)) : sizeOf(threads);
          return { status: "ready", threads, cursor: page.nextCursor, total };
        });
      },
      () => { if (!stale()) write(postId, (current) => ({ ...current, status: current.threads.length ? "ready" : "error" })); },
    );
  }, [live, serverCount, write]);

  const loadComments = useCallback((postId: string) => {
    if (postsRef.current[postId]?.status !== "ready") write(postId, (current) => ({ ...current, status: "loading" }));
    read(postId, null);
  }, [read, write]);
  const loadMoreComments = useCallback((postId: string) => {
    const cursor = postsRef.current[postId]?.cursor;
    if (cursor) read(postId, cursor);
  }, [read]);

  const listComments = useCallback<CommentsState["listComments"]>((postId, hint) => {
    const view = (record: CommentRecord): CommentView => ({
      ...toComment(record),
      liked: record.viewer.liked,
      byCreator: !!hint?.creatorId && record.author.id === hint.creatorId,
      pending: pending.has(record.id) || undefined,
      canDelete: record.viewer.canDelete,
    });
    return (posts[postId]?.threads ?? []).map((thread) => ({ comment: view(thread), replies: thread.replies.map(view) }));
  }, [pending, posts]);

  const addComment = useCallback<CommentsState["addComment"]>(async (postId, text, parentId = null) => {
    const clean = cleanCommentText(text);
    if (!clean) throw new Error("Write something first.");
    if (!live || !user) throw new SandboxRepositoryError("forbidden");
    const mine = session.current;
    const id = Crypto.randomUUID();
    const draft: CommentRecord = {
      id, postId, parentId, text: clean, createdAt: new Date().toISOString(), likes: 0,
      author: { id: live.profileId ?? user.id, handle: user.handle.replace(/^@/, ""), displayName: user.name, avatar: null },
      viewer: { liked: false, canDelete: true },
    };
    setPending((current) => new Set(current).add(id));
    write(postId, (current) => ({ ...current, threads: insert(current.threads, draft), total: current.total + 1 }));
    try {
      const saved = await live.run(() => live.social.addComment({ id, postId, text: clean, parentId }));
      if (mine === session.current) {
        // A reload that finished meanwhile may have dropped the draft or already hold the real one.
        write(postId, (current) => {
          const present = current.threads.some((thread) => thread.id === id || thread.replies.some((reply) => reply.id === id));
          return present
            ? { ...current, threads: patch(current.threads, id, () => saved) }
            : { ...current, threads: insert(current.threads, saved), total: current.total + 1 };
        });
      }
      return toComment(saved);
    } catch (cause) {
      if (mine === session.current) {
        write(postId, (current) => {
          const threads = patch(current.threads, id, () => null);
          return { ...current, threads, total: current.total - (sizeOf(current.threads) - sizeOf(threads)) };
        });
      }
      throw cause;
    } finally {
      setPending((current) => new Set([...current].filter((item) => item !== id)));
    }
  }, [live, user, write]);

  const setCommentLiked = useCallback((commentId: string, liked: boolean) => {
    if (!live) return;
    const postId = Object.keys(postsRef.current).find((key) =>
      postsRef.current[key].threads.some((thread) => thread.id === commentId || thread.replies.some((reply) => reply.id === commentId)));
    if (!postId) return;
    const mine = session.current;
    const put = (value: boolean) => write(postId, (current) => ({
      ...current,
      threads: patch(current.threads, commentId, (record) => (record.viewer.liked === value ? record : {
        ...record, likes: Math.max(0, record.likes + (value ? 1 : -1)), viewer: { ...record.viewer, liked: value },
      })),
    }));
    put(liked);
    // One request at a time per comment, so quick taps reach the server in order.
    const send = () => live.run(() => live.social.setCommentLiked(commentId, liked));
    const next = (likeTail.current.get(commentId) ?? Promise.resolve()).then(send, send);
    likeTail.current.set(commentId, next);
    next.catch(() => { if (mine === session.current && likeTail.current.get(commentId) === next) put(!liked); });
  }, [live, write]);

  const deleteComment = useCallback<CommentsState["deleteComment"]>(async (postId, commentId) => {
    if (!live) return;
    const mine = session.current;
    const before = postsRef.current[postId];
    write(postId, (current) => {
      const threads = patch(current.threads, commentId, () => null);
      return { ...current, threads, total: current.total - (sizeOf(current.threads) - sizeOf(threads)) };
    });
    try {
      await live.run(() => live.social.deleteComment(commentId));
    } catch (cause) {
      // Already gone on the server is what was asked for.
      if (cause instanceof SandboxRepositoryError && cause.code === "not_found") return;
      if (mine === session.current && before) write(postId, () => before);
      throw cause;
    }
  }, [live, write]);

  const commentCountFor = useCallback((postId: string) => posts[postId]?.total ?? serverCount(postId), [posts, serverCount]);
  const commentsStatus = useCallback((postId: string): CommentsStatus => posts[postId]?.status ?? "loading", [posts]);

  return useMemo(
    () => ({ loadComments, loadMoreComments, commentsStatus, listComments, commentCountFor, addComment, setCommentLiked, deleteComment, commentsVersion: version }),
    [addComment, commentCountFor, commentsStatus, deleteComment, listComments, loadComments, loadMoreComments, setCommentLiked, version],
  );
}

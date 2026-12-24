// Comments on feed posts (lane E). Served by the mock repository behind DataContext.

export interface PostComment {
  id: string;
  postId: string;
  /** Top-level comments have no parent; replies point at the comment they answer. */
  parentId: string | null;
  authorId: string;
  authorName: string;
  authorHandle: string;
  text: string;
  /** ISO timestamp. */
  createdAt: string;
  /** Likes from everyone else. The viewer's own like is applied on read. */
  likes: number;
}

/** A comment as the viewer sees it: their like applied, and whether the post's creator wrote it. */
export interface CommentView extends PostComment {
  liked: boolean;
  byCreator: boolean;
  /** True while an optimistic add is still being stored. */
  pending?: boolean;
  /** The viewer wrote it, or it is on the viewer's own post. */
  canDelete?: boolean;
}

/** A top-level comment with its replies (oldest first), ready to render. */
export interface CommentThread {
  comment: CommentView;
  replies: CommentView[];
}

// Reports, moderation decisions and rights declarations. Server contract: docs/safety.md.

export type ReportTargetType = "post" | "profile" | "comment" | "message" | "listing";

export interface ReportTarget {
  type: ReportTargetType;
  id: string;
}

export type ReportReason =
  | "spam"
  | "harassment"
  | "hate"
  | "sexual_content"
  | "child_safety"
  | "violence"
  | "self_harm"
  | "impersonation"
  | "copyright"
  | "illegal"
  | "other";

export interface BlockedPerson {
  id: string;
  handle: string;
  displayName: string;
}

/** A moderator's decision about the viewer's own content or account, with its reason. */
export interface ModerationDecision {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  action: "remove" | "suspend" | "warn";
  ground: "copyright" | "illegal" | "terms";
  /** Why, in the moderator's words. */
  statement: string;
  /** The text of the content as it was, or null. */
  excerpt: string | null;
  strike: boolean;
  createdAt: string;
  appeal: string | null;
  appealedAt: string | null;
  /** The answer to the appeal, or the reason the decision was taken back. */
  review: string | null;
  reviewedAt: string | null;
  reversedAt: string | null;
  /** Until when the viewer can appeal, or null once they have or the case is closed. */
  appealUntil: string | null;
}

export interface MyDecisions {
  /** Confirmed copyright claims in the last twelve months. */
  strikes: number;
  items: ModerationDecision[];
}

export type SampleUse = "none" | "royalty_free" | "cleared";

/** What an uploader states about the rights to a post or listing. */
export interface RightsDeclaration {
  samples: SampleUse;
  /** Which samples and where they come from. Required unless `samples` is `none`. */
  details: string | null;
}

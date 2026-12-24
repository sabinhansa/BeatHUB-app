// The moderation and takedown functions of docs/safety.md, as the dashboard uses them.
import { supabase } from "@/integrations/supabase/client";

export type TargetType = "post" | "profile" | "comment" | "message" | "listing";
export type Ground = "copyright" | "illegal" | "terms";
export type Action = "remove" | "suspend" | "warn";
export type QueueName = "reports" | "notices" | "decisions";

export interface Person {
  id: string;
  handle: string;
  displayName: string;
  /** Confirmed copyright claims in the last twelve months. */
  strikes: number;
  suspended: boolean;
  decisions: number;
}
export interface ContentCase {
  targetType: TargetType;
  targetId: string;
  /** False once it was deleted by its author. */
  exists: boolean;
  text: string | null;
  author: Person | null;
  openReports: number;
  removed: boolean;
  rights: { samples: string; details: string | null } | null;
}
export interface Report {
  id: string;
  reasonCode: string;
  note: string | null;
  status: "open" | "reviewed" | "dismissed";
  createdAt: string;
  /** The words as they were when it was reported. */
  excerpt: string | null;
  reporter: Person | null;
  content: ContentCase;
}
export interface Notice {
  id: string;
  kind: "copyright" | "illegal" | "child_safety";
  name: string | null;
  email: string | null;
  organisation: string | null;
  capacity: "owner" | "agent" | null;
  work: string | null;
  location: string;
  explanation: string;
  signature: string | null;
  status: "open" | "accepted" | "rejected";
  resolution: string | null;
  createdAt: string;
}
export interface Decision {
  id: string;
  targetType: TargetType;
  targetId: string;
  action: Action;
  ground: Ground;
  statement: string;
  excerpt: string | null;
  strike: boolean;
  createdAt: string;
  appeal: string | null;
  review: string | null;
  reviewedAt: string | null;
  reversedAt: string | null;
  subject: Person;
}
export interface Queue<Item> {
  items: Item[];
  nextCursor: string | null;
  open: Record<QueueName, number>;
}
export interface TakedownInput {
  kind: Notice["kind"];
  name: string;
  email: string;
  organisation: string;
  capacity: string;
  work: string;
  location: string;
  explanation: string;
  signature: string;
  goodFaith: boolean;
  accurate: boolean;
}
export interface NoticeStatus {
  reference: string;
  status: Notice["status"];
  receivedAt: string;
  resolution: string | null;
}

/** `message` is the server's code, such as `forbidden` or `already_decided`. */
export class SafetyError extends Error {}

async function call<Result>(
  fn: string,
  args: Record<string, unknown> = {},
): Promise<Result> {
  // The generated types of this app describe the older tables only.
  const rpc = supabase.rpc.bind(supabase) as unknown as (
    name: string,
    values: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  const { data, error } = await rpc(fn, args);
  if (error) throw new SafetyError(error.message);
  return data as Result;
}

export const readQueue = <Item>(
  queue: QueueName,
  open_only: boolean,
  cursor: string | null,
) => call<Queue<Item>>("moderation_queue_v1", { queue, open_only, cursor });
export const findContent = (query: string) =>
  call<ContentCase[]>("find_content_v1", { query });
export const moderate = (
  { targetType, targetId }: Pick<ContentCase, "targetType" | "targetId">,
  action: Action,
  ground: Ground,
  statement: string,
  notice_id: string | null,
) =>
  call<Decision>("moderate_v1", {
    target_type: targetType,
    target_id: targetId,
    action,
    ground,
    statement,
    notice_id,
  });
export const dismissReport = (report_id: string, reason: string) =>
  call("resolve_report_v1", { report_id, status: "dismissed", reason });
export const rejectNotice = (notice_id: string, reason: string) =>
  call("reject_takedown_notice_v1", { notice_id, reason });
export const reviewDecision = (
  decision_id: string,
  reversed: boolean,
  reason: string,
) => call("review_decision_v1", { decision_id, reversed, reason });
export const listBlockedTerms = () =>
  call<{ term: string; anywhere: boolean }[]>("list_blocked_terms_v1");
export const setBlockedTerm = (
  term: string,
  anywhere: boolean,
  enabled: boolean,
) => call("set_blocked_term_v1", { term, anywhere, enabled });

export interface Feedback {
  id: string;
  message: string;
  platform: "ios" | "android" | "web";
  appVersion: string | null;
  createdAt: string;
  handledAt: string | null;
  sender: { id: string; handle: string; displayName: string };
}
/** What people sent through the app's Feedback sheet (docs/feedback.md). */
export const readFeedback = (open_only: boolean, cursor: string | null) =>
  call<{ items: Feedback[]; nextCursor: string | null; open: number }>(
    "list_feedback_v1",
    { open_only, cursor },
  );
export const setFeedbackHandled = (feedback_id: string, handled: boolean) =>
  call("set_feedback_handled_v1", { feedback_id, handled });

/** Open to visitors. A second try with the same address changes nothing. */
export const submitDemoSignup = (name: string, email: string, link: string) =>
  call("submit_demo_signup_v1", { name, email, link });

export type SignupStatus = "new" | "accepted" | "denied";
export interface DemoSignup {
  id: string;
  name: string;
  email: string;
  /** Whatever the person typed, so not always a link. */
  link: string | null;
  status: SignupStatus;
  createdAt: string;
  decidedAt: string | null;
}
/** Who asked to join the demo on the landing page (docs/demo-signups.md). */
export const readDemoSignups = (status: SignupStatus, cursor: string | null) =>
  call<{
    items: DemoSignup[];
    nextCursor: string | null;
    counts: Record<SignupStatus, number>;
  }>("list_demo_signups_v1", { status, cursor });
export const decideDemoSignup = (signup_id: string, status: SignupStatus) =>
  call("decide_demo_signup_v1", { signup_id, status });
export const deleteDemoSignup = (signup_id: string) =>
  call("delete_demo_signup_v1", { signup_id });

export const submitTakedown = (notice: TakedownInput) =>
  call<{ reference: string }>("submit_takedown_notice_v1", { notice });
export const takedownStatus = (reference: string, email: string) =>
  call<NoticeStatus>("takedown_notice_status_v1", {
    reference,
    email: email || null,
  });

/** The sound of a post or listing as a local URL, or null when there is none to play. */
export async function loadSound({
  targetType,
  targetId,
}: Pick<ContentCase, "targetType" | "targetId">): Promise<string | null> {
  const item =
    targetType === "post"
      ? await call<{ audio: { url: string | null } }>("get_post_v1", {
          post_id: targetId,
        })
      : await call<{ preview: { url: string | null } | null }>(
          "get_listing_v1",
          { listing_id: targetId },
        );
  const path = "audio" in item ? item.audio.url : item.preview?.url;
  if (!path) return null;
  const { data } = await supabase.auth.getSession();
  const response = await fetch(
    new URL(path, import.meta.env.VITE_SUPABASE_URL),
    { headers: { Authorization: `Bearer ${data.session?.access_token}` } },
  );
  if (!response.ok) throw new SafetyError("not_found");
  return URL.createObjectURL(await response.blob());
}

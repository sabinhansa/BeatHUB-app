import type { ReportReason } from "@/src/contracts/safety";

/** What people can pick when they report something, most common first. */
export const REPORT_REASONS: readonly { reason: ReportReason; label: string }[] = [
  { reason: "spam", label: "Spam or scam" },
  { reason: "harassment", label: "Harassment or threats" },
  { reason: "hate", label: "Hate" },
  { reason: "copyright", label: "Uses music without permission" },
  { reason: "sexual_content", label: "Nudity or sex" },
  { reason: "child_safety", label: "Harms someone under 18" },
  { reason: "violence", label: "Violence" },
  { reason: "self_harm", label: "Suicide or self-harm" },
  { reason: "impersonation", label: "Pretends to be someone else" },
  { reason: "illegal", label: "Something else illegal" },
  { reason: "other", label: "Something else" },
];

/** Reports where a person may be in danger right now. */
export const URGENT_REASONS: ReadonlySet<ReportReason> = new Set(["child_safety", "violence", "self_harm"]);

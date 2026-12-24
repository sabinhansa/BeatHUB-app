import type { RightsDeclaration, SampleUse } from "@/src/contracts/safety";

/** The rights part of an upload form. `samples` is null until the uploader has picked an answer. */
export interface RightsForm {
  confirmed: boolean;
  samples: SampleUse | null;
  details: string;
}

export const EMPTY_RIGHTS: RightsForm = { confirmed: false, samples: null, details: "" };

export const SAMPLE_CHOICES: readonly { value: SampleUse; label: string }[] = [
  { value: "none", label: "No samples" },
  { value: "royalty_free", label: "Royalty-free" },
  { value: "cleared", label: "Cleared" },
];

/** What is still missing before the upload may be posted, or null. */
export function rightsIssue(form: RightsForm): string | null {
  if (!form.confirmed) return "Confirm that you have the rights.";
  if (form.samples === null) return "Say whether you used samples.";
  if (form.samples !== "none" && !form.details.trim()) return "Name the samples and where they come from.";
  return null;
}

/** The declaration to store. Call it only when `rightsIssue` found nothing. */
export function toDeclaration(form: RightsForm): RightsDeclaration {
  const samples = form.samples ?? "none";
  return { samples, details: samples === "none" ? null : form.details.trim() };
}
